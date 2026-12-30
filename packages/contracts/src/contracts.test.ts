import { describe, expect, it } from "vitest";
import {
  ArticleSchema,
  ClaimSchema,
  EXCERPT_MAX_LENGTH,
  ReviewDecisionSchema,
  ScriptSchema,
  StorySchema,
} from "./index.ts";

const article = {
  id: "article-1",
  url: "https://news.example.com/bridge-sensors",
  headline: "City fits sensors to ageing bridge",
  excerpt: "Strain gauges will report load every minute.",
  publishedAt: "2026-01-05T09:00:00Z",
};
const source = {
  articleId: article.id,
  url: article.url,
  publishedAt: article.publishedAt,
};
const claim = { id: "claim-1", text: "Strain gauges measure stretch.", sources: [source] };
const script = {
  id: "script-1",
  storyId: "story-1",
  text: "A strain gauge is a wire that changes resistance as it stretches.",
  claims: [claim],
  status: "draft",
};
const decision = {
  id: "decision-1",
  scriptId: script.id,
  decision: "approved",
  reviewer: "editor-1",
  decidedAt: "2026-01-05T12:00:00Z",
};

describe("Article", () => {
  it("accepts a valid article", () => {
    expect(ArticleSchema.parse(article)).toEqual(article);
  });

  it("accepts a published date with a UTC offset", () => {
    const publishedAt = "2026-01-05T09:00:00-06:00";
    expect(ArticleSchema.safeParse({ ...article, publishedAt }).success).toBe(true);
  });

  it.each(["content", "body", "fullText"])("rejects full article text in %s", (key) => {
    expect(ArticleSchema.safeParse({ ...article, [key]: "The whole article" }).success).toBe(false);
  });

  it("limits the excerpt length", () => {
    const withLength = (length: number) => ({ ...article, excerpt: "x".repeat(length) });
    expect(ArticleSchema.safeParse(withLength(EXCERPT_MAX_LENGTH)).success).toBe(true);
    expect(ArticleSchema.safeParse(withLength(EXCERPT_MAX_LENGTH + 1)).success).toBe(false);
  });

  it.each(["javascript:alert(1)", "file:///etc/passwd", "not a url"])("rejects URL %s", (url) => {
    expect(ArticleSchema.safeParse({ ...article, url }).success).toBe(false);
  });

  it.each([
    ["blank headline", { headline: "   " }],
    ["blank ID", { id: "" }],
    ["date without a time", { publishedAt: "2026-01-05" }],
  ])("rejects a %s", (_name, change) => {
    expect(ArticleSchema.safeParse({ ...article, ...change }).success).toBe(false);
  });
});

describe("Story", () => {
  const story = { id: "story-1", title: "Bridge sensors", articleIds: ["article-1", "article-2"] };

  it("accepts a valid story", () => {
    expect(StorySchema.parse(story)).toEqual(story);
  });

  it("rejects a story with no articles", () => {
    expect(StorySchema.safeParse({ ...story, articleIds: [] }).success).toBe(false);
  });

  it("rejects duplicate articles", () => {
    const articleIds = ["article-1", "article-1"];
    expect(StorySchema.safeParse({ ...story, articleIds }).success).toBe(false);
  });
});

describe("Claim", () => {
  it("accepts a sourced claim", () => {
    expect(ClaimSchema.parse(claim)).toEqual(claim);
  });

  it("rejects a claim with no sources", () => {
    expect(ClaimSchema.safeParse({ ...claim, sources: [] }).success).toBe(false);
  });

  it.each(["articleId", "url", "publishedAt"])("rejects a source without %s", (key) => {
    const partial = Object.fromEntries(Object.entries(source).filter(([name]) => name !== key));
    expect(ClaimSchema.safeParse({ ...claim, sources: [partial] }).success).toBe(false);
  });
});

describe("Script", () => {
  it.each(["draft", "approved", "rejected"])("accepts status %s", (status) => {
    expect(ScriptSchema.safeParse({ ...script, status }).success).toBe(true);
  });

  it("rejects an unknown status", () => {
    expect(ScriptSchema.safeParse({ ...script, status: "published" }).success).toBe(false);
  });

  it("requires a status", () => {
    expect(ScriptSchema.safeParse({ ...script, status: undefined }).success).toBe(false);
  });

  it("rejects a script with no claims", () => {
    expect(ScriptSchema.safeParse({ ...script, claims: [] }).success).toBe(false);
  });

  it("rejects a script containing an unsourced claim", () => {
    const claims = [claim, { ...claim, id: "claim-2", sources: [] }];
    expect(ScriptSchema.safeParse({ ...script, claims }).success).toBe(false);
  });
});

describe("ReviewDecision", () => {
  it.each(["approved", "rejected"])("accepts decision %s", (value) => {
    expect(ReviewDecisionSchema.safeParse({ ...decision, decision: value }).success).toBe(true);
  });

  it("accepts optional notes", () => {
    expect(ReviewDecisionSchema.safeParse({ ...decision, notes: "Clear." }).success).toBe(true);
  });

  it("rejects draft as a decision", () => {
    expect(ReviewDecisionSchema.safeParse({ ...decision, decision: "draft" }).success).toBe(false);
  });

  it("requires a reviewer", () => {
    expect(ReviewDecisionSchema.safeParse({ ...decision, reviewer: "" }).success).toBe(false);
  });
});
