# mainspring

Turns breaking news into sourced 30-second explainers. A testbed for building with Claude Code
subagents, worktrees and agent teams.

> **Status: early proof of concept.** Only the foundation exists: data contracts, synthetic
> fixtures, a web page that shows them, and the experiment tooling. RSS ingest, story grouping and
> script writing are stubs that throw "Not implemented".

## Why this exists

Mainspring has two goals.

**1. Explain the news, with sources.** Headlines say what happened, but often not how the thing
behind the story works. Mainspring is meant to read news feeds, group articles about the same
story, and draft a 30-second "how this actually works" script. Three rules shape the design:

- **Every claim has a source.** Each one links to at least one article and its published date.
- **A person decides.** Scripts start as drafts, and a human approves or rejects every one.
- **Articles stay with their publishers.** Only the headline, URL and a short excerpt are stored.

**2. Compare two ways of building with Claude Code.** Does an agent team build a feature better
than a single session, and at what cost? Comparable features will be built both ways, using the
same model, effort level and quality checks. Each run records its time, tokens, cost, merge
conflicts and review bugs. No comparison runs have been recorded yet.

## Architecture

### The product

Solid boxes and arrows exist today. Dashed ones are planned.

```mermaid
flowchart TD
  subgraph planned [Planned pipeline]
    rss[RSS feeds] -.-> ingest["apps/ingest<br/>fetch and validate"]
    ingest -. articles .-> cluster["apps/cluster<br/>group by story"]
    cluster -. stories .-> writer["apps/writer<br/>draft a sourced script"]
    writer -. draft scripts .-> review{"Human review"}
    review -.-> approved[Approved]
    review -.-> rejected[Rejected]
  end

  subgraph today [Working today]
    contracts["packages/contracts<br/>shared data schemas"] --> fixtures["packages/fixtures<br/>synthetic stories"]
    fixtures --> web["apps/web<br/>shows the fixtures"]
  end

  contracts -. define the data for .-> planned

  classDef future stroke-dasharray: 5 5
  class rss,ingest,cluster,writer,review,approved,rejected future
```

The three planned apps already have typed stubs that use the shared schemas. Postgres runs locally
through Docker Compose, but nothing stores data in it yet.

### The experiment

The tooling below is built. It has been tried with short test sessions, but not with a real agent
team.

```mermaid
flowchart TD
  brief[Same feature brief and starting commit] --> solo["Solo arm<br/>one Claude Code session"]
  brief --> team["Team arm<br/>a lead and teammates"]
  solo --> gate["Quality gate<br/>pnpm check, locally and in CI"]
  team --> gate
  gate --> log["Run log<br/>time, tokens, cost, gate results"]
  solo -- telemetry --> collector[Local collector]
  team -- telemetry --> collector
  collector --> log
  person["A person adds<br/>merge conflicts, review bugs, notes"] --> log
```

See [experiments/README.md](experiments/README.md) for how to run one and the limits of the
comparison.

### Folders

| Folder               | Contents                                                       |
| -------------------- | -------------------------------------------------------------- |
| `packages/contracts` | Zod schemas for articles, stories, claims, scripts and reviews |
| `packages/fixtures`  | Synthetic articles and stories                                 |
| `apps/*`             | Typed stubs, plus a Next.js page that shows the fixtures       |
| `tests/integration`  | Tests across packages                                          |
| `evals`              | Five story sets with expected groupings; nothing is scored yet |
| `experiments`        | How solo and team runs are started and compared                |
| `.claude`            | Agents, settings and the quality gate                          |

## Setup

You need [nvm](https://github.com/nvm-sh/nvm) and Docker.

```sh
nvm install                  # Node version from .nvmrc
npm install -g pnpm@12.31.0
pnpm install
cp .env.example .env
docker compose up -d --wait  # Postgres on port 5433, telemetry collector on port 4318
pnpm check                   # typecheck, lint and tests
pnpm dev:web                 # fixture stories at http://localhost:3000
```

To run experiments, install Claude Code under the same Node version:
`npm install -g @anthropic-ai/claude-code`. See [experiments/README.md](experiments/README.md).

## Contributing

Rules for people and agents are in [CLAUDE.md](CLAUDE.md).
