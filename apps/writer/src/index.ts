import type { Article, Script, Story } from "@mainspring/contracts";

/** Stub. Will draft a sourced 30-second script, always with status `draft`. */
export function draftScript(_story: Story, _articles: readonly Article[]): Promise<Script> {
  return Promise.reject(new Error("Not implemented: draftScript"));
}
