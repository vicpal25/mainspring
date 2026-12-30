import { z } from "zod";

/** Long enough for a feed summary, too short to hold a full article. */
export const EXCERPT_MAX_LENGTH = 500;

const Id = z.string().trim().min(1);
const Text = z.string().trim().min(1);
const Timestamp = z.iso.datetime({ offset: true });
/** Feed URLs are untrusted, so only web links are allowed. */
const WebUrl = z.url({ protocol: /^https?$/ });

/** Strict: unknown keys such as `content` are rejected, so full article text cannot be stored. */
export const ArticleSchema = z.strictObject({
  id: Id,
  url: WebUrl,
  headline: Text,
  excerpt: z.string().trim().max(EXCERPT_MAX_LENGTH),
  publishedAt: Timestamp,
});
export type Article = z.infer<typeof ArticleSchema>;

export const StorySchema = z.strictObject({
  id: Id,
  title: Text,
  articleIds: z
    .array(Id)
    .min(1)
    .refine((ids) => new Set(ids).size === ids.length, "Article IDs must be unique"),
});
export type Story = z.infer<typeof StorySchema>;

export const SourceSchema = z.strictObject({
  articleId: Id,
  url: WebUrl,
  publishedAt: Timestamp,
});
export type Source = z.infer<typeof SourceSchema>;

export const ClaimSchema = z.strictObject({
  id: Id,
  text: Text,
  sources: z.array(SourceSchema).min(1),
});
export type Claim = z.infer<typeof ClaimSchema>;

export const ScriptStatusSchema = z.enum(["draft", "approved", "rejected"]);
export type ScriptStatus = z.infer<typeof ScriptStatusSchema>;

export const ScriptSchema = z.strictObject({
  id: Id,
  storyId: Id,
  text: Text,
  claims: z.array(ClaimSchema).min(1),
  status: ScriptStatusSchema,
});
export type Script = z.infer<typeof ScriptSchema>;

export const ReviewDecisionSchema = z.strictObject({
  id: Id,
  scriptId: Id,
  decision: z.enum(["approved", "rejected"]),
  reviewer: Id,
  decidedAt: Timestamp,
  notes: Text.optional(),
});
export type ReviewDecision = z.infer<typeof ReviewDecisionSchema>;
