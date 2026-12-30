import type { Article } from "@mainspring/contracts";

/** Stub. Will fetch an RSS feed and return validated articles. */
export function ingestFeed(_feedUrl: string): Promise<Article[]> {
  return Promise.reject(new Error("Not implemented: ingestFeed"));
}
