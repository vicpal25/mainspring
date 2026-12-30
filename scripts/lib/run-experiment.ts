// Starts one interactive experiment run and writes its log. Use run-solo.sh or run-team.sh.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { redact } from "./redact.ts";
import { findMismatch, parseLines, readUsage, renderLog, type GateRecord } from "./run-log.ts";

const root = path.join(import.meta.dirname, "../..");
const runsDir = path.join(root, "experiments/runs");
const collector = "http://127.0.0.1:4318";
const [arm = "", feature = "", option] = process.argv.slice(2);

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}
const read = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : "");
const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

if (
  !["solo", "team"].includes(arm) ||
  !/^[a-z0-9][a-z0-9-]{0,60}$/.test(feature) ||
  ![undefined, "--check"].includes(option)
) {
  stop(
    `Usage: scripts/run-${arm}.sh <experiment> [--check]\nUse lowercase letters, numbers and hyphens, for example story-grouping.`,
  );
}

const { model, effort } = JSON.parse(read(path.join(root, "experiments/config.json"))) as {
  model: string;
  effort: string;
};
const earlier = readdirSync(runsDir)
  .filter((name) => name.endsWith(".md"))
  .map((name) => read(path.join(runsDir, name)));
const mismatch = findMismatch(earlier, { feature, model, effort });
if (mismatch) stop(`${mismatch}\nBoth arms must match. Restore it or use a new experiment name.`);

const claude = process.env["CLAUDE_BIN"] ?? "claude";
const version = spawnSync(claude, ["--version"], { encoding: "utf8" });
if (version.status !== 0) {
  stop(
    "Claude Code does not run under the pinned Node version. Install it there, or set CLAUDE_BIN to a working copy.",
  );
}
// Run logs from earlier arms may be waiting to be committed. Anything else would skew the start.
if (git("status", "--porcelain", "--", ".", ":!experiments/runs")) {
  stop("Commit or stash your changes first, so the run starts from a known commit.");
}
try {
  const response = await fetch(`${collector}/v1/metrics`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) throw new Error(`status ${String(response.status)}`);
} catch {
  stop("The telemetry collector is not running. Start it with: docker compose up -d --wait");
}

const started = new Date().toISOString();
const runId = `${started.slice(0, 19).replace(/[:T]/g, "-")}-${feature}-${arm}`;
const gateLog = path.join(root, ".claude/state/runs", `${runId}.jsonl`);
// Sent through --settings too, because env values in user settings override the shell.
const env = {
  CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: arm === "team" ? "1" : "0",
  // Holds model and effort level steady for the session, subagents and teammates.
  CLAUDE_CODE_EFFORT_LEVEL: effort,
  CLAUDE_CODE_SUBAGENT_MODEL: model,
  CLAUDE_CODE_SUBAGENT_MODEL_FORCE: "1",
  CLAUDE_CODE_DISABLE_FAST_MODE: "1",
  CLAUDE_CODE_ENABLE_TELEMETRY: "1",
  OTEL_METRICS_EXPORTER: "otlp",
  OTEL_LOGS_EXPORTER: "otlp",
  OTEL_TRACES_EXPORTER: "none",
  OTEL_EXPORTER_OTLP_PROTOCOL: "http/json",
  OTEL_EXPORTER_OTLP_ENDPOINT: collector,
  OTEL_METRIC_EXPORT_INTERVAL: "10000",
  OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE: "delta",
  OTEL_RESOURCE_ATTRIBUTES: `experiment=${feature},arm=${arm},run.id=${runId}`,
  OTEL_METRICS_INCLUDE_ACCOUNT_UUID: "false",
  OTEL_LOG_USER_PROMPTS: "0",
  OTEL_LOG_ASSISTANT_RESPONSES: "0",
  OTEL_LOG_TOOL_DETAILS: "0",
  OTEL_LOG_TOOL_CONTENT: "0",
  OTEL_LOG_RAW_API_BODIES: "0",
};
// The gate tracks teammates that share one process, so split panes stay off.
const settings = JSON.stringify({ env, teammateMode: "in-process" });

console.log(`${arm} run of "${feature}": ${model}, ${effort} effort, ${version.stdout.trim()}`);
if (option === "--check") {
  console.log(
    `Ready to start. Session settings:\n${JSON.stringify(JSON.parse(settings), null, 2)}`,
  );
  process.exit(0);
}

const baseCommit = git("rev-parse", "--short", "HEAD");
// Ctrl+C belongs to Claude Code. Ignoring it here keeps the run log from being lost.
process.on("SIGINT", () => undefined);
const session = spawnSync(claude, ["--model", model, "--effort", effort, "--settings", settings], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, ...env, MAINSPRING_RUN_ID: runId, MAINSPRING_GATE_LOG: gateLog },
});
if (session.error) stop(`Claude Code did not start: ${session.error.message}`);
const ended = new Date().toISOString();
await sleep(3000); // Lets the collector write the last batch.

const usage = readUsage(read(path.join(root, "telemetry/metrics.jsonl")), runId);
if (session.status !== 0 && !usage) {
  stop("Claude Code closed with an error before doing any work, so no run log was written.");
}
const log = renderLog(
  read(path.join(root, "experiments/run-log.template.md")),
  { feature, arm, model, effort, baseCommit, started, ended },
  usage,
  parseLines<GateRecord>(read(gateLog)),
);
mkdirSync(runsDir, { recursive: true });
const file = path.join(runsDir, `${runId}.md`);
writeFileSync(file, redact(log, root));
console.log(`\nRun log: ${path.relative(root, file)}`);
console.log("Fill in merge conflicts, review bugs and notes, then check it before committing.");
