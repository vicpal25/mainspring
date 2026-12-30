import { expect, it } from "vitest";
import { articles, reviewDecisions, scripts, stories } from "./index.ts";

it.each([
  ["articles", articles],
  ["stories", stories],
  ["scripts", scripts],
  ["review decisions", reviewDecisions],
])("has %s with unique IDs", (_name, items) => {
  expect(items.length).toBeGreaterThan(0);
  expect(new Set(items.map(({ id }) => id)).size).toBe(items.length);
});

it("covers every script status", () => {
  expect(new Set(scripts.map(({ status }) => status))).toEqual(
    new Set(["draft", "approved", "rejected"]),
  );
});
