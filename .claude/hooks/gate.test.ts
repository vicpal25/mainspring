import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { claudeCodeBlocks } from "./exit-rules.ts";

const source = path.join(import.meta.dirname, "../..");
let repo: string;

/** Builds a throwaway repo with the real hook files and fake checks that we can break. */
beforeEach(() => {
  repo = mkdtempSync(path.join(tmpdir(), "mainspring-gate-"));
  for (const file of [
    ".nvmrc",
    ".claude/hooks/gate.sh",
    ".claude/hooks/gate.ts",
    ".claude/hooks/session-start.sh",
    "scripts/lib/node.sh",
    "scripts/lib/redact.ts",
  ]) {
    mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    cpSync(path.join(source, file), path.join(repo, file));
  }
  // `<target>.fail` holds the failure output; each run is appended to runs.log.
  const fake = (target: string) =>
    `echo ${target} >> .claude/state/runs.log; ! test -f ${target}.fail || { cat ${target}.fail >&2; exit 1; }`;
  write("fake-scope.sh", `t=$(basename "$1")\n${fake("$t")}\n`);
  write(
    "package.json",
    JSON.stringify({
      name: "mainspring",
      type: "module",
      scripts: { check: fake("full"), "check:scope": "sh fake-scope.sh" },
    }),
  );
  write(".gitignore", ".claude/state/\n*.fail\n");
  mkdirSync(path.join(repo, ".claude/state"));
  git("init", "-q");
  commit("start");
});

afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

function write(file: string, text: string) {
  writeFileSync(path.join(repo, file), text);
}
function git(...args: string[]) {
  const identity = ["-c", "user.name=t", "-c", "user.email=t@example.com"];
  execFileSync("git", [...identity, "-c", "commit.gpgsign=false", ...args], { cwd: repo });
}
function commit(message: string) {
  git("add", "-A");
  git("commit", "-qm", message);
}
function hook(hook_event_name: string, fields: object = {}, env: NodeJS.ProcessEnv = {}) {
  const input = JSON.stringify({ session_id: "s1", cwd: repo, hook_event_name, ...fields });
  const { MAINSPRING_GATE_LOG: _log, MAINSPRING_RUN_ID: _run, ...clean } = process.env;
  const result = spawnSync(path.join(repo, ".claude/hooks/gate.sh"), {
    input,
    encoding: "utf8",
    env: { ...clean, CLAUDE_PROJECT_DIR: repo, ...env },
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}
const lines = (file: string) => {
  try {
    return readFileSync(path.join(repo, ".claude/state", file), "utf8")
      .trim()
      .split("\n");
  } catch {
    return [];
  }
};
const runs = () => lines("runs.log");
const outcomes = () =>
  lines("gate-outcomes.jsonl").map((line) => JSON.parse(line) as Record<string, string>);
const cluster = { agent_id: "a1", agent_type: "cluster", teammate_name: "cluster" };
const writer = { agent_id: "a2", agent_type: "writer", teammate_name: "writer" };
const teammates = (count: number) => ({
  background_tasks: Array.from({ length: count }, (_, id) => ({
    id: String(id),
    type: "teammate",
    status: "running",
  })),
});

describe("exit code 2 and missing-file messages", () => {
  const message = "Error: ENOENT: no such file or directory, open 'fixture.json'";

  it("reproduces the problem: stderr alone does not block", () => {
    expect(claudeCodeBlocks({ status: 2, stdout: "", stderr: message })).toBe(false);
    expect(claudeCodeBlocks({ status: 2, stdout: "", stderr: "1 test failed" })).toBe(true);
  });

  it.each(["Stop", "TaskCompleted", "TeammateIdle"])("%s blocks with a JSON decision", (event) => {
    write("full.fail", message);
    write("cluster.fail", message);
    const result = hook(event, event === "Stop" ? {} : cluster);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/no such file/i);
    expect(JSON.parse(result.stdout)).toMatchObject({ decision: "block" });
    expect(claudeCodeBlocks({ ...result, stdout: "" })).toBe(false);
    expect(claudeCodeBlocks(result)).toBe(true);
  });
});

describe("scope", () => {
  it.each(["TaskCompleted", "TeammateIdle"])("%s checks only the teammate's folder", (event) => {
    write("full.fail", "another teammate is mid-edit");
    write("writer.fail", "another teammate is mid-edit");
    expect(hook(event, cluster).status).toBe(0);
    expect(runs()).toEqual(["cluster"]);
  });

  it("finds a test-writer's package from its name", () => {
    hook("TeammateIdle", { agent_type: "test-writer", teammate_name: "test-writer-ingest" });
    expect(runs()).toEqual(["ingest"]);
  });

  it("does not check the read-only reviewer", () => {
    expect(hook("TeammateIdle", { agent_type: "reviewer", teammate_name: "r" }).status).toBe(0);
    expect(runs()).toEqual([]);
    expect(outcomes()[0]).toMatchObject({ outcome: "not-applicable" });
  });

  it("records a bypass when a teammate has no known folder", () => {
    expect(hook("TeammateIdle", { teammate_name: "helper" }).status).toBe(0);
    expect(outcomes()[0]).toMatchObject({ outcome: "bypassed", actor: "helper" });
  });

  it("runs the full check when the only session completes a task", () => {
    hook("TaskCompleted", { task_id: "1" });
    expect(runs()).toEqual(["full"]);
  });
});

describe("lead Stop hook", () => {
  it("waits while teammates are working, then runs the full check", () => {
    write("full.fail", "mid-edit");
    hook("PreToolUse", cluster);
    hook("PreToolUse", writer);
    expect(hook("Stop", teammates(2)).status).toBe(0);
    hook("TeammateIdle", cluster);
    expect(hook("Stop", teammates(2)).status).toBe(0);
    expect(runs()).toEqual(["cluster"]);

    hook("TeammateIdle", writer);
    expect(hook("Stop", teammates(2)).status).toBe(2);
    expect(runs()).toEqual(["cluster", "writer", "full"]);
  });

  it("waits again when an idle teammate resumes editing", () => {
    hook("TeammateIdle", cluster);
    hook("PreToolUse", cluster);
    write("full.fail", "mid-edit");
    expect(hook("Stop", teammates(1)).status).toBe(0);
    expect(outcomes().at(-1)).toMatchObject({ outcome: "deferred" });
  });

  it("waits for a listed teammate that has not reported yet", () => {
    write("full.fail", "mid-edit");
    expect(hook("Stop", teammates(1)).status).toBe(0);
  });

  it("does not run the full check on a lead task while a teammate is editing", () => {
    hook("PreToolUse", cluster);
    expect(hook("TaskCompleted", { task_id: "1" }).status).toBe(0);
    expect(runs()).toEqual([]);
  });

  it("runs once no teammates are left, even if one stopped without reporting", () => {
    hook("PreToolUse", cluster);
    hook("Stop", teammates(0));
    expect(runs()).toEqual(["full"]);
  });

  it("clears a finished subagent", () => {
    hook("PreToolUse", { agent_id: "x", agent_type: "Explore" });
    hook("SubagentStop", { agent_id: "x", agent_type: "Explore" });
    hook("TaskCompleted", { task_id: "1" });
    expect(runs()).toEqual(["full"]);
  });
});

describe("skipping unchanged state", () => {
  it("skips when nothing changed since the last pass", () => {
    hook("Stop");
    hook("Stop");
    expect(runs()).toEqual(["full"]);
    expect(outcomes().map(({ outcome }) => outcome)).toEqual(["passed", "unchanged"]);
  });

  it("runs again after a commit, although git status is clean", () => {
    hook("Stop");
    write("new.txt", "committed");
    commit("change");
    hook("Stop");
    expect(runs()).toHaveLength(2);
  });

  it("runs again after an untracked file appears", () => {
    hook("Stop");
    write("new.txt", "untracked");
    hook("Stop");
    expect(runs()).toHaveLength(2);
  });

  it("never treats a failure as a pass", () => {
    write("full.fail", "broken");
    hook("Stop");
    expect(hook("Stop").status).toBe(2);
    expect(runs()).toHaveLength(2);
  });

  it("does not touch the git index", () => {
    write("new.txt", "untracked");
    hook("Stop");
    const status = execFileSync("git", ["status", "--short"], { cwd: repo, encoding: "utf8" });
    expect(status).toBe("?? new.txt\n");
  });
});

describe("retry limit", () => {
  it("blocks three times, then records a bypass with a redacted reason and starts over", () => {
    write("cluster.fail", "Failed in /Users/someone/project for person@example.com");
    const statuses = Array.from({ length: 5 }, () => hook("TeammateIdle", cluster).status);
    expect(statuses).toEqual([2, 2, 2, 0, 2]);
    const bypass = outcomes()[3];
    expect(bypass).toMatchObject({ outcome: "bypassed", actor: "cluster", scope: "apps/cluster" });
    expect(bypass?.["reason"]).toContain("Failed in ~/project for <email>");
  });

  it("counts each task separately and resets after a pass", () => {
    write("full.fail", "broken");
    hook("TaskCompleted", { task_id: "1" });
    hook("TaskCompleted", { task_id: "1" });
    expect(hook("TaskCompleted", { task_id: "2" }).status).toBe(2);
    rmSync(path.join(repo, "full.fail"));
    hook("TaskCompleted", { task_id: "1" });
    write("full.fail", "broken");
    write("changed.txt", "x");
    const statuses = [1, 2, 3].map(() => hook("TaskCompleted", { task_id: "1" }).status);
    expect(statuses).toEqual([2, 2, 2]);
  });
});

describe("pinned Node", () => {
  /** A PATH whose `node` claims to be version 18, as in an editor with an old default. */
  function oldNodePath() {
    const bin = path.join(repo, ".claude/state/old-node");
    mkdirSync(bin);
    writeFileSync(path.join(bin, "node"), "#!/bin/sh\necho v18.19.0\n");
    chmodSync(path.join(bin, "node"), 0o755);
    // pnpm may be installed apart from Node, as it is in CI.
    const pnpm = execFileSync("sh", ["-c", "command -v pnpm"], { encoding: "utf8" }).trim();
    return `${bin}:${path.dirname(pnpm)}:/usr/bin:/bin`;
  }

  it("is used even when Node 18 is first on PATH", () => {
    const env = { PATH: oldNodePath(), MAINSPRING_NODE_BIN: path.dirname(process.execPath) };
    expect(hook("Stop", {}, env).status).toBe(0);
    expect(runs()).toEqual(["full"]);

    const envFile = path.join(repo, ".claude/state/env.sh");
    execFileSync(path.join(repo, ".claude/hooks/session-start.sh"), {
      env: { ...process.env, ...env, CLAUDE_ENV_FILE: envFile },
    });
    const version = execFileSync("sh", ["-c", `. "${envFile}"; node --version`], {
      env: { PATH: env.PATH },
      encoding: "utf8",
    });
    expect(version.trim()).toBe(process.version);
  });

  it("records a bypass when it is not installed", () => {
    const env = { PATH: oldNodePath(), NVM_DIR: "/none", MAINSPRING_NODE_BIN: "" };
    const result = hook("Stop", {}, env);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("nvm install");
    expect(outcomes()[0]).toMatchObject({ outcome: "bypassed" });
  });
});

describe("settings.json", () => {
  interface Settings {
    env: Record<string, string>;
    hooks: Record<string, { hooks: { command: string; timeout: number }[] }[]>;
  }
  const text = readFileSync(path.join(source, ".claude/settings.json"), "utf8");
  const settings = JSON.parse(text) as Settings;

  it("keeps agent teams off by default", () => {
    expect(settings.env["CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS"]).toBe("0");
  });

  it.each(["Stop", "TaskCompleted", "TeammateIdle"])("gives %s longer than the check", (event) => {
    const handler = settings.hooks[event]?.[0]?.hooks[0];
    expect(handler?.command).toContain("gate.sh");
    expect(handler?.timeout).toBeGreaterThan(280);
  });
});
