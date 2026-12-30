import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { findMismatch, readUsage, renderLog, type GateRecord } from "./run-log.ts";

const template = readFileSync(
  new URL("../../experiments/run-log.template.md", import.meta.url),
  "utf8",
);
const run = {
  feature: "demo",
  arm: "solo",
  model: "claude-opus-5-6",
  effort: "high",
  baseCommit: "abc1234",
  started: "2026-01-01T00:00:00Z",
  ended: "2026-01-01T01:00:00Z",
};
const attributes = (values: Record<string, string>) =>
  Object.entries(values).map(([key, stringValue]) => ({ key, value: { stringValue } }));

function line(runId: string, name: string, value: number, values: Record<string, string>) {
  const point = { attributes: attributes(values), asDouble: value };
  return JSON.stringify({
    resourceMetrics: [
      {
        resource: { attributes: attributes({ "run.id": runId }) },
        scopeMetrics: [{ metrics: [{ name, sum: { dataPoints: [point] } }] }],
      },
    ],
  });
}
const main = { model: "claude-opus-5-6", effort: "high", query_source: "main" };
const tokens = "claude_code.token.usage";

it("adds up tokens and cost for one run only", () => {
  const usage = readUsage(
    [
      line("a", tokens, 10, { ...main, type: "input" }),
      line("a", tokens, 5, { ...main, type: "input", query_source: "subagent" }),
      line("a", tokens, 7, { ...main, type: "output" }),
      line("b", tokens, 1000, { ...main, type: "input" }),
      line("a", "claude_code.cost.usage", 0.25, main),
      line("a", "claude_code.cost.usage", 0.5, main),
      '{"resourceMetrics": [',
    ].join("\n"),
    "a",
  );
  expect(usage).toEqual({
    tokens: { input: 15, output: 7 },
    sources: { main: 17, subagent: 5 },
    costUsd: 0.75,
    observed: ["claude-opus-5-6 (high)"],
  });
});

it("reports missing telemetry as unknown, not zero", () => {
  expect(readUsage("", "a")).toBeUndefined();
  const log = renderLog(template, run, undefined, []);
  expect(log).toContain("tokens_input: unknown");
  expect(log).toContain("cost_usd_estimate: unknown");
});

it("flags a model or effort level that was not planned", () => {
  const text = (values: object) =>
    renderLog(template, run, readUsage(line("a", tokens, 1, { ...main, ...values }), "a"), []);
  expect(text({})).not.toContain("Not comparable");
  expect(text({ effort: "low" })).toContain("Not comparable");
  expect(text({ model: "claude-haiku-5-5" })).toContain("Not comparable");
  expect(text({ model: "claude-haiku-5-5", query_source: "auxiliary" })).not.toContain(
    "Not comparable",
  );
});

it("records every bypass with its reason and fills the whole template", () => {
  const record = { event: "Stop", actor: "lead", scope: "full", reason: "" };
  const gate: GateRecord[] = [
    { ...record, outcome: "passed" },
    { ...record, outcome: "bypassed", reason: "still failing: $& one" },
    { ...record, outcome: "bypassed", reason: "still failing: two" },
  ];
  const log = renderLog(template, run, undefined, gate);
  expect(log).toContain("gate_bypasses: 2");
  expect(log).toContain("still failing: $& one");
  expect(log).toContain("still failing: two");
  expect(log).not.toMatch(/<\w+>/);
});

it("refuses a different model or effort level within one experiment", () => {
  const earlier = [renderLog(template, run, undefined, [])];
  expect(findMismatch(earlier, run)).toBeUndefined();
  expect(findMismatch(earlier, { ...run, effort: "low" })).toContain("effort high");
  expect(findMismatch(earlier, { ...run, model: "other" })).toContain("model claude-opus-5-6");
  expect(findMismatch(earlier, { ...run, feature: "new", effort: "low" })).toBeUndefined();
});
