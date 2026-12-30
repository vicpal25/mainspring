import type { Article, Script, Story } from "@mainspring/contracts";
import { clusterArticles } from "@mainspring/cluster";
import { articles, reviewDecisions, scripts, stories } from "@mainspring/fixtures";
import { ingestFeed } from "@mainspring/ingest";
import { draftScript } from "@mainspring/writer";
import { describe, expect, expectTypeOf, it } from "vitest";

const articleById = new Map(articles.map((article) => [article.id, article]));
const storyById = new Map(stories.map((story) => [story.id, story]));

describe("fixture references", () => {
  it("stories point to known articles", () => {
    for (const id of stories.flatMap(({ articleIds }) => articleIds)) {
      expect(articleById.has(id), id).toBe(true);
    }
  });

  it("claims cite an article in their own story, with its URL and date", () => {
    for (const script of scripts) {
      const story = storyById.get(script.storyId);
      expect(story, script.id).toBeDefined();
      for (const source of script.claims.flatMap(({ sources }) => sources)) {
        expect(story?.articleIds).toContain(source.articleId);
        expect(articleById.get(source.articleId)).toMatchObject({
          url: source.url,
          publishedAt: source.publishedAt,
        });
      }
    }
  });

  it("only reviewed scripts leave draft, and their status matches the decision", () => {
    const decisions = new Map(reviewDecisions.map((item) => [item.scriptId, item.decision]));
    for (const { id, status } of scripts) {
      expect(decisions.get(id) ?? "draft", id).toBe(status);
    }
    const scriptIds = scripts.map(({ id }) => id);
    for (const id of decisions.keys()) expect(scriptIds).toContain(id);
  });
});

describe("pipeline types", () => {
  it("each stage accepts what the previous stage returns", () => {
    expectTypeOf(ingestFeed).returns.resolves.toEqualTypeOf<Article[]>();
    expectTypeOf(clusterArticles).parameter(0).toEqualTypeOf<readonly Article[]>();
    expectTypeOf(clusterArticles).returns.resolves.toEqualTypeOf<Story[]>();
    expectTypeOf(draftScript).parameters.toEqualTypeOf<[Story, readonly Article[]]>();
    expectTypeOf(draftScript).returns.resolves.toEqualTypeOf<Script>();
  });
});
