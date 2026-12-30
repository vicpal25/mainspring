import { expect, it } from "vitest";
import { draftScript } from "./index.ts";

it("is a stub that fails loudly", async () => {
  await expect(
    draftScript({ id: "story-1", title: "Example", articleIds: ["article-1"] }, []),
  ).rejects.toThrow("Not implemented: draftScript");
});
