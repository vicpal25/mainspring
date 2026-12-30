import { expect, it } from "vitest";
import { loadStorySets, StorySetSchema } from "./story-sets.ts";

const sets = await loadStorySets();

it("loads five starter sets with unique IDs", () => {
  expect(sets).toHaveLength(5);
  expect(new Set(sets.map(({ id }) => id)).size).toBe(5);
});

it.each([
  ["leaves out an article", (groups: string[][]) => groups.slice(1)],
  ["repeats an article", (groups: string[][]) => [...groups, groups[0] ?? []]],
  ["names an unknown article", (groups: string[][]) => [...groups, ["missing"]]],
])("rejects a grouping that %s", (_name, change) => {
  const [set] = sets;
  expect(set).toBeDefined();
  if (!set) return;
  const expectedGroups = change(set.expectedGroups);
  expect(StorySetSchema.safeParse({ ...set, expectedGroups }).success).toBe(false);
});
