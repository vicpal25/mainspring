// Runs typecheck, lint and tests for one folder: `pnpm check:scope apps/cluster`.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const scope = process.argv[2]?.replace(/\/+$/, "") ?? "";
if (!/^(?:(?:apps|packages|tests)\/[a-z0-9-]+|evals)$/.test(scope) || !existsSync(scope)) {
  console.error("Usage: pnpm check:scope <workspace folder>, for example apps/cluster");
  process.exit(1);
}

const steps: [string, ...string[]][] = [
  ["pnpm", "--dir", scope, "run", "typecheck"],
  ["pnpm", "exec", "eslint", scope],
  ["pnpm", "exec", "prettier", "--check", scope],
  ["pnpm", "exec", "vitest", "run", `${scope}/`, "--passWithNoTests"],
];
for (const [command, ...args] of steps) {
  const { status } = spawnSync(command, args, { stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
}
