import { loadStorySets } from "./story-sets.ts";

const sets = await loadStorySets();
for (const { id, articles, expectedGroups } of sets) {
  console.log(
    `${id}: ${String(articles.length)} articles, ${String(expectedGroups.length)} expected groups`,
  );
}
console.log("\nStory sets are valid. Clustering is not implemented, so nothing was scored.");
