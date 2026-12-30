// Quality gate for Claude Code hooks. See "Quality gates" in CLAUDE.md.
import { execFileSync, spawnSync } from "node:child_process";
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { redact } from "../../scripts/lib/redact.ts";

const MAX_BLOCKS = 3;
const CHECK_TIMEOUT_MS = 280_000; // Below the hook timeout in settings.json, so we can report it.

interface HookInput {
  hook_event_name: string;
  session_id?: string;
  cwd?: string;
  agent_id?: string;
  agent_type?: string;
  teammate_name?: string;
  task_id?: string;
  background_tasks?: { type: string; status: string }[];
}
type Outcome = "passed" | "blocked" | "bypassed" | "deferred" | "unchanged" | "not-applicable";

const input = JSON.parse(readFileSync(0, "utf8")) as HookInput;
const event = input.hook_event_name;
const project = process.env["CLAUDE_PROJECT_DIR"] ?? path.join(import.meta.dirname, "../..");
const root = findRoot();
const stateDir = path.join(project, ".claude/state");
const session = safeName(process.env["MAINSPRING_RUN_ID"] ?? input.session_id ?? "unknown");
const agentsDir = path.join(stateDir, "agents", session);
const passFile = path.join(stateDir, "last-pass");
const agentKey = input.agent_id ?? input.teammate_name;
const actor = input.teammate_name ?? input.agent_type ?? input.agent_id ?? "lead";

try {
  main();
} catch (error) {
  record("none", "bypassed", `Gate crashed: ${String(error)}`);
  console.error(`Quality gate crashed and did not run: ${String(error)}`);
  process.exitCode = 1;
}

function main() {
  switch (event) {
    case "PreToolUse": // Only tools that can change files, see settings.json.
      if (agentKey) markAgent("active");
      return;
    case "SubagentStop":
      if (agentKey) markAgent("idle");
      return;
    case "TaskCompleted":
    case "TeammateIdle":
      if (agentKey) checkTeammate();
      else if (countAgents("active") > 0) deferToStop();
      else checkEverything();
      return;
    case "Stop":
      if (!agentKey) checkLeadStop();
  }
}

function checkLeadStop() {
  const finished = new Set(["completed", "failed", "killed", "stopped"]);
  const listed = (input.background_tasks ?? []).filter(
    ({ type, status }) => (type === "teammate" || type === "subagent") && !finished.has(status),
  ).length;
  // Idle teammates may still be listed as running, so compare with what they told us.
  if (listed === 0) rmSync(agentsDir, { recursive: true, force: true });
  else if (countAgents("active") > 0 || countAgents("idle") < listed) {
    deferToStop();
    return;
  }
  checkEverything(listed > 0);
}

function deferToStop() {
  record("full", "deferred", "Other agents are still working; the lead's next Stop will check");
}

function checkEverything(othersMayResume = false) {
  const before = fingerprint();
  if (readText(passFile) === before) {
    record("full", "unchanged");
    return;
  }
  const failure = run(["check"]);
  const changed = fingerprint() !== before;
  if (failure === undefined) {
    if (!changed) {
      mkdirSync(stateDir, { recursive: true });
      writeFileSync(passFile, before);
    }
    pass("full");
  } else if (changed && othersMayResume) deferToStop();
  else block("full", "pnpm check", failure);
}

function checkTeammate() {
  if (input.agent_type === "reviewer") {
    record("none", "not-applicable", "The reviewer is read-only");
    return;
  }
  const scope = ownedFolder();
  if (!scope) {
    if (event === "TeammateIdle") markAgent("idle");
    record("none", "bypassed", "No owned folder is known for this agent, so nothing was checked");
    return;
  }
  const failure = run(["check:scope", scope]);
  if (failure !== undefined && block(scope, `pnpm check:scope ${scope}`, failure)) {
    markAgent("active");
    return;
  }
  if (failure === undefined) pass(scope);
  if (event === "TeammateIdle") markAgent("idle");
}

/** Agent type decides ownership. A test-writer's package comes from its name. */
function ownedFolder(): string | undefined {
  const owned: Record<string, string> = {
    cluster: "apps/cluster",
    writer: "apps/writer",
    "integration-tester": "tests/integration",
  };
  const name = input.teammate_name ?? "";
  const target = /^test-writer-([a-z0-9-]+)$/.exec(name)?.[1];
  if (target === "contracts" || target === "fixtures") return `packages/${target}`;
  if (target) return `apps/${target}`;
  return owned[input.agent_type ?? ""] ?? owned[name];
}

/** Returns undefined on success, otherwise the end of the output. */
function run(args: string[]): string | undefined {
  const { FORCE_COLOR: _color, ...env } = process.env;
  const result = spawnSync("pnpm", args, {
    cwd: root,
    encoding: "utf8",
    timeout: CHECK_TIMEOUT_MS,
    maxBuffer: 50 * 1024 * 1024,
    env: { ...env, NO_COLOR: "1", CI: "true" },
  });
  if (result.status === 0) return undefined;
  const problem = result.error ? `\n${result.error.message}` : "";
  return `${result.stdout}\n${result.stderr}${problem}`.trim().slice(-6000);
}

function pass(scope: string) {
  rmSync(failureFile(), { force: true });
  record(scope, "passed");
}

/** Blocks up to MAX_BLOCKS times in a row, then lets the agent through. Returns whether it blocked. */
function block(scope: string, command: string, output: string): boolean {
  const file = failureFile();
  const attempt = Number(readText(file) ?? "0") + 1;
  if (attempt > MAX_BLOCKS) {
    rmSync(file, { force: true });
    record(
      scope,
      "bypassed",
      `${command} still failing after ${String(MAX_BLOCKS)} blocks: ${summarize(output)}`,
    );
    const systemMessage = `QUALITY GATE BYPASSED: ${command} is still failing. This work is not done.`;
    console.log(JSON.stringify({ systemMessage }));
    return false;
  }
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, String(attempt));
  record(scope, "blocked", summarize(output));
  const reason = `${command} failed (attempt ${String(attempt)} of ${String(MAX_BLOCKS)}). Fix this before finishing:\n\n${output}`;
  // Claude Code ignores exit code 2 when stdout is blank and stderr mentions a missing file,
  // which a real test failure can do. The JSON decision makes the block unconditional.
  console.log(JSON.stringify({ decision: "block", reason }));
  console.error(reason);
  process.exitCode = 2;
  return true;
}

function failureFile() {
  const subject = event === "TaskCompleted" ? `task-${input.task_id ?? "unknown"}` : actor;
  return path.join(stateDir, "failures", session, safeName(`${event}-${subject}`));
}

function summarize(output: string): string {
  // pnpm appends its own notice to the last line when the output has no trailing newline.
  const lines = output
    .replace(/\[?\s*ELIFECYCLE.*$/gm, "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("$ "));
  const errors = lines.filter((line) => /error|fail|✖|×/i.test(line));
  return (errors.length > 0 ? errors.slice(0, 3) : lines.slice(-3)).join(" | ").slice(0, 400);
}

function record(scope: string, outcome: Outcome, reason = "") {
  const file = process.env["MAINSPRING_GATE_LOG"] ?? path.join(stateDir, "gate-outcomes.jsonl");
  const entry = { at: new Date().toISOString(), event, actor, scope, outcome, reason };
  mkdirSync(path.dirname(file), { recursive: true });
  appendFileSync(file, `${redact(JSON.stringify(entry), root)}\n`);
}

function markAgent(state: "active" | "idle") {
  mkdirSync(agentsDir, { recursive: true });
  writeFileSync(path.join(agentsDir, safeName(agentKey ?? "unknown")), state);
}

function countAgents(state: "active" | "idle"): number {
  try {
    return readdirSync(agentsDir).filter((name) => readText(path.join(agentsDir, name)) === state)
      .length;
  } catch {
    return 0;
  }
}

/** Hash of every file git would track, committed or not, plus the Node version. */
function fingerprint(): string {
  const temp = mkdtempSync(path.join(tmpdir(), "mainspring-index-"));
  try {
    const objects = path.resolve(root, git(["rev-parse", "--git-path", "objects"]));
    // A temporary index and object store leave the real repository untouched.
    const env = {
      ...process.env,
      GIT_INDEX_FILE: path.join(temp, "index"),
      GIT_OBJECT_DIRECTORY: temp,
      GIT_ALTERNATE_OBJECT_DIRECTORIES: objects,
    };
    git(["read-tree", "HEAD"], env);
    git(["add", "--all", "."], env);
    return `${git(["write-tree"], env)} ${process.version}`;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

function git(args: string[], env: NodeJS.ProcessEnv = process.env): string {
  return execFileSync("git", args, {
    cwd: root,
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

/** The checkout the agent is working in, which may be a worktree of this project. */
function findRoot(): string {
  try {
    const top = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: input.cwd ?? project,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const manifest = JSON.parse(readFileSync(path.join(top, "package.json"), "utf8")) as {
      name?: string;
    };
    if (manifest.name === "mainspring") return top;
  } catch {
    // Not inside a mainspring checkout.
  }
  return project;
}

function readText(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
}

function safeName(text: string): string {
  return text
    .replace(/[^\w.-]/g, "_")
    .replace(/^\.+/, "_")
    .slice(0, 120);
}
