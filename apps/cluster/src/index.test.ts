import { expect, it } from "vitest";
import { clusterArticles } from "./index.ts";

it("is a stub that fails loudly", async () => {
  await expect(clusterArticles([])).rejects.toThrow("Not implemented: clusterArticles");
});
