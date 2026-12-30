import { expect, it } from "vitest";
import { ingestFeed } from "./index.ts";

it("is a stub that fails loudly", async () => {
  await expect(ingestFeed("https://news.example.com/feed.xml")).rejects.toThrow(
    "Not implemented: ingestFeed",
  );
});
