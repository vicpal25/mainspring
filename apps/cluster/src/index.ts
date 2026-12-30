import type { Article, Story } from "@mainspring/contracts";

/** Stub. Will group articles that cover the same story. */
export function clusterArticles(_articles: readonly Article[]): Promise<Story[]> {
  return Promise.reject(new Error("Not implemented: clusterArticles"));
}
