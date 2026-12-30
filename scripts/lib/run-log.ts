// Turns telemetry and gate records from one run into a run log.

interface Attribute {
  key: string;
  value: { stringValue?: string };
}
interface Point {
  attributes?: Attribute[];
  asDouble?: number;
  asInt?: string | number;
}
interface MetricsLine {
  resourceMetrics?: {
    resource?: { attributes?: Attribute[] };
    scopeMetrics?: { metrics?: { name: string; sum?: { dataPoints?: Point[] } }[] }[];
  }[];
}

export interface Usage {
  /** Token totals by type: input, output, cacheRead and cacheCreation. */
  tokens: Record<string, number>;
  /** Token totals by the part of Claude Code that used them, such as main or subagent. */
  sources: Record<string, number>;
  costUsd: number;
  /** Each "model (effort)" that did the work, leaving out small background requests. */
  observed: string[];
}
export interface GateRecord {
  event: string;
  actor: string;
  scope: string;
  outcome: string;
  reason: string;
}

const attributesOf = (list: Attribute[] = []) =>
  Object.fromEntries(list.map(({ key, value }) => [key, value.stringValue ?? ""]));

/** Parses JSON lines, skipping a last line that is still being written. */
export function parseLines<T>(text: string): T[] {
  return text.split("\n").flatMap((line) => {
    try {
      return line.trim() ? [JSON.parse(line) as T] : [];
    } catch {
      return [];
    }
  });
}

/** Adds up one run's usage. Returns undefined when no telemetry arrived, which is not zero use. */
export function readUsage(metrics: string, runId: string): Usage | undefined {
  const usage: Usage = { tokens: {}, sources: {}, costUsd: 0, observed: [] };
  const observed = new Set<string>();
  let found = false;
  for (const line of parseLines<MetricsLine>(metrics)) {
    for (const { resource, scopeMetrics = [] } of line.resourceMetrics ?? []) {
      if (attributesOf(resource?.attributes)["run.id"] !== runId) continue;
      for (const { name, sum } of scopeMetrics.flatMap((scope) => scope.metrics ?? [])) {
        for (const point of sum?.dataPoints ?? []) {
          const value = point.asDouble ?? Number(point.asInt ?? 0);
          const {
            type = "",
            model = "",
            effort,
            query_source: source = "unknown",
          } = attributesOf(point.attributes);
          if (name === "claude_code.cost.usage") usage.costUsd += value;
          if (name !== "claude_code.token.usage") continue;
          found = true;
          usage.tokens[type] = (usage.tokens[type] ?? 0) + value;
          usage.sources[source] = (usage.sources[source] ?? 0) + value;
          if (source !== "auxiliary") {
            observed.add(`${model.replace(/\[.*\]$/, "")} (${effort ?? "no effort level"})`);
          }
        }
      }
    }
  }
  usage.observed = [...observed].sort();
  return found ? usage : undefined;
}

/** Explains why a run cannot be compared with earlier runs of the same experiment, if it can't. */
export function findMismatch(
  earlierLogs: string[],
  run: { feature: string; model: string; effort: string },
): string | undefined {
  for (const log of earlierLogs) {
    const field = (name: string) => new RegExp(`^${name}: (.*)$`, "m").exec(log)?.[1];
    if (field("feature") !== run.feature) continue;
    for (const name of ["model", "effort"] as const) {
      if (field(name) !== run[name]) {
        return `An earlier ${String(field("arm"))} run of "${run.feature}" used ${name} ${String(field(name))}, but experiments/config.json now says ${run[name]}.`;
      }
    }
  }
  return undefined;
}

export interface Run {
  feature: string;
  arm: string;
  model: string;
  effort: string;
  baseCommit: string;
  started: string;
  ended: string;
}

export function renderLog(
  template: string,
  run: Run,
  usage: Usage | undefined,
  gate: GateRecord[],
): string {
  const tokens = (type: string) => (usage ? String(usage.tokens[type] ?? 0) : "unknown");
  const expected = `${run.model} (${run.effort})`;
  const unexpected = usage?.observed.filter((seen) => seen !== expected) ?? [];
  const list = (items: string[], empty: string) =>
    items.length > 0 ? items.map((item) => `- ${item}`).join("\n") : empty;
  const counts = Map.groupBy(gate, ({ outcome }) => outcome);
  const bypasses = counts.get("bypassed") ?? [];
  const values: Record<string, string> = {
    feature: run.feature,
    arm: run.arm,
    model: run.model,
    effort: run.effort,
    base_commit: run.baseCommit,
    started: run.started,
    ended: run.ended,
    tokens_input: tokens("input"),
    tokens_output: tokens("output"),
    tokens_cache_read: tokens("cacheRead"),
    tokens_cache_write: tokens("cacheCreation"),
    cost_usd_estimate: usage ? usage.costUsd.toFixed(4) : "unknown",
    gate_bypasses: String(bypasses.length),
    observed:
      list(usage?.observed ?? [], "No telemetry was recorded for this run.") +
      (unexpected.length > 0
        ? `\n\n**Not comparable as is:** this run was meant to use only ${expected}.`
        : ""),
    sources: list(
      Object.entries(usage?.sources ?? {}).map(([source, total]) => `${source}: ${String(total)}`),
      "No telemetry was recorded for this run.",
    ),
    gate: list(
      [
        ...[...counts].map(([outcome, records]) => `${outcome}: ${String(records.length)}`),
        ...bypasses.map(
          ({ event, actor, scope, reason }) =>
            `**Bypass** at ${event} by ${actor}, checking ${scope}: ${reason}`,
        ),
      ],
      "The gate did not run.",
    ),
  };
  return template.replace(/<(\w+)>/g, (placeholder, name: string) => {
    return values[name] ?? placeholder;
  });
}
