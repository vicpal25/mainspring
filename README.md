# mainspring

Turns breaking news into sourced 30-second explainers. A testbed for building with Claude Code
subagents, worktrees and agent teams.

> **Status: early proof of concept.** Only the foundation exists: data contracts, synthetic
> fixtures, a web page that shows them, and the experiment tooling. RSS ingest, story grouping and
> script writing are stubs that throw "Not implemented".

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

## Architecture

Dashed parts are planned, not built.

```mermaid
flowchart LR
  rss[RSS feeds] -.-> ingest[apps/ingest]
  ingest -.-> cluster[apps/cluster]
  cluster -.-> writer[apps/writer]
  writer -.-> review{Human review}
  review -.-> scripts[Approved or rejected scripts]
  fixtures[packages/fixtures] --> web[apps/web]
  contracts[packages/contracts] --> fixtures

  classDef planned stroke-dasharray: 5 5
  class rss,ingest,cluster,writer,review,scripts planned
```

| Folder               | Contents                                                       |
| -------------------- | -------------------------------------------------------------- |
| `packages/contracts` | Zod schemas for articles, stories, claims, scripts and reviews |
| `packages/fixtures`  | Synthetic articles and stories                                 |
| `apps/*`             | Typed stubs, plus a Next.js page that shows the fixtures       |
| `tests/integration`  | Tests across packages                                          |
| `evals`              | Five story sets with expected groupings; nothing is scored yet |
| `experiments`        | How solo and team runs are started and compared                |
| `.claude`            | Agents, settings and the quality gate                          |

Mainspring stores a headline, URL and short excerpt for each article, never the full text. Every
claim needs a source, and a human approves or rejects every script.

Contributor rules are in [CLAUDE.md](CLAUDE.md).
