import { readdir, readFile } from "node:fs/promises";
import { ArticleSchema } from "@mainspring/contracts";
import { z } from "zod";

export const StorySetSchema = z
  .strictObject({
    id: z.string().min(1),
    description: z.string().min(1),
    articles: z.array(ArticleSchema).min(1),
    expectedGroups: z.array(z.array(z.string()).min(1)).min(1),
  })
  .refine(({ articles, expectedGroups }) => {
    const expected = articles.map(({ id }) => id).sort();
    const grouped = expectedGroups.flat().sort();
    return JSON.stringify(expected) === JSON.stringify(grouped);
  }, "Every article must appear in exactly one expected group");
export type StorySet = z.infer<typeof StorySetSchema>;

const setsDirectory = new URL("../sets/", import.meta.url);

export async function loadStorySets(): Promise<StorySet[]> {
  const files = (await readdir(setsDirectory)).filter((name) => name.endsWith(".json")).sort();
  return Promise.all(
    files.map(async (name) => {
      const json: unknown = JSON.parse(await readFile(new URL(name, setsDirectory), "utf8"));
      return StorySetSchema.parse(json);
    }),
  );
}
