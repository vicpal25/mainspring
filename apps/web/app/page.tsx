import { scripts, stories } from "@mainspring/fixtures";

export default function HomePage() {
  return (
    <main>
      <h1>mainspring</h1>
      <p>Early proof of concept. Everything below is synthetic fixture data.</p>
      {stories.map((story) => (
        <section key={story.id}>
          <h2>{story.title}</h2>
          {scripts
            .filter(({ storyId }) => storyId === story.id)
            .map((script) => (
              <article key={script.id}>
                <p>Status: {script.status}</p>
                <p>{script.text}</p>
                <h3>Claims and sources</h3>
                <ul>
                  {script.claims.map((claim) => (
                    <li key={claim.id}>
                      {claim.text}{" "}
                      {claim.sources.map((source) => (
                        <a key={source.articleId} href={source.url} rel="noreferrer">
                          [{source.articleId}, {source.publishedAt.slice(0, 10)}]
                        </a>
                      ))}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
        </section>
      ))}
    </main>
  );
}
