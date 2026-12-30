export interface HookResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

/**
 * How Claude Code reads the result of a Stop, TaskCompleted or TeammateIdle hook, from
 * https://code.claude.com/docs/en/hooks (exit code output). Test helper only:
 * `pnpm test:hooks:live` checks this model against the real program.
 */
export function claudeCodeBlocks({ status, stdout, stderr }: HookResult): boolean {
  if (status === 2) {
    const looksLikeMissingScript = /no such file|can't open/i.test(stderr);
    return !(stdout.trim() === "" && looksLikeMissingScript);
  }
  if (status !== 0) return false;
  try {
    const output: unknown = JSON.parse(stdout);
    return typeof output === "object" && output !== null && "decision" in output
      ? output.decision === "block"
      : false;
  } catch {
    return false;
  }
}
