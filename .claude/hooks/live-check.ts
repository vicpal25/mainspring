// Checks exit-rules.ts against the real Claude Code. Makes a few short, billed Haiku calls, so
// it is separate from `pnpm check`. Run it after upgrading Claude Code: pnpm test:hooks:live
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { claudeCodeBlocks } from "./exit-rules.ts";

const missing = "Error: ENOENT: no such file or directory, open 'fixture.json'";
const decision = JSON.stringify({ decision: "block", reason: "Reply with the word done." });
const cases = [
  { name: "exit 2, ordinary error", stdout: "", stderr: "Reply with the word done." },
  { name: "exit 2, missing-file error", stdout: "", stderr: missing },
  { name: "exit 2, missing-file error, JSON decision", stdout: decision, stderr: missing },
];

/** A blocked Stop hook runs a second time, so counting its runs shows whether it blocked. */
async function blocks({ stdout, stderr }: { stdout: string; stderr: string }): Promise<boolean> {
  const dir = mkdtempSync(path.join(tmpdir(), "mainspring-live-"));
  try {
    writeFileSync(path.join(dir, "out"), stdout);
    writeFileSync(path.join(dir, "err"), stderr);
    writeFileSync(
      path.join(dir, "hook.sh"),
      `cd "${dir}"; echo run >> runs; [ "$(wc -l < runs)" -gt 1 ] && exit 0; cat out; cat err >&2; exit 2\n`,
    );
    mkdirSync(path.join(dir, ".claude"));
    const hooks = {
      Stop: [{ hooks: [{ type: "command", command: `sh "${path.join(dir, "hook.sh")}"` }] }],
    };
    const settings = path.join(dir, "settings.json");
    writeFileSync(settings, JSON.stringify({ hooks }));
    const args = ["-p", "Reply with the word hello.", "--model", "haiku", "--settings", settings];
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([key]) => !/^(CLAUDE|OTEL_)/.test(key)),
    );
    const claude = process.env["CLAUDE_BIN"] ?? "claude";
    const child = spawn(claude, [...args, "--setting-sources", "project"], {
      cwd: dir,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 90_000,
    });
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()));
    const code = await new Promise((resolve, reject) => {
      child.on("close", resolve).on("error", reject);
    });
    if (code !== 0) throw new Error(`claude exited with ${String(code)}: ${output.slice(-500)}`);
    return readFileSync(path.join(dir, "runs"), "utf8").trim().split("\n").length > 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const results = await Promise.all(cases.map(blocks));
cases.forEach((item, index) => {
  const expected = claudeCodeBlocks({ status: 2, ...item });
  const actual = results[index];
  console.log(`${actual === expected ? "ok  " : "FAIL"} ${item.name}: blocked=${String(actual)}`);
  if (actual !== expected) process.exitCode = 1;
});
