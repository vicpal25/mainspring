# Experiments

Each experiment builds comparable features twice: once with a single Claude Code session (`solo`)
and once with an agent team (`team`). No runs have been recorded yet.

## Run one

1. Start the telemetry collector: `docker compose up -d --wait`
2. Create a branch from the same commit for each arm.
3. Check the setup without starting a session: `scripts/run-solo.sh story-grouping --check`
4. Start the run: `scripts/run-solo.sh story-grouping` or `scripts/run-team.sh story-grouping`
5. Give both arms the same brief, then exit the session when the feature is done.
6. Open the new file in `experiments/runs`. Fill in merge conflicts, review bugs and notes.
7. Read the whole file before you commit it, because this repo is public.

## What stays the same across arms

- **Model and effort level:** both come from `config.json`, and also apply to subagents and
  teammates. A run is refused if an earlier run of the same experiment used different values. The
  log flags anything else that telemetry saw, such as a model changed during the session.
- **Quality gate:** the same `pnpm check` runs locally and in CI.
- **Starting point:** a run needs a clean checkout, and its log records the starting commit.

Solo sessions may use subagents, as normal sessions do. The log shows how many tokens they used.

## What the log records

`run-log.template.md` has the fields: feature, arm, model, effort level, start and end time,
tokens, cost, gate outcomes, merge conflicts, review bugs and notes.

- Cost is Claude Code's estimate at list prices, not a bill.
- Tokens and cost read `unknown` when no telemetry arrived.
- Every gate bypass is listed with its reason. A run with a bypass did not finish cleanly.
- Paths, usernames, emails and IDs are removed automatically, but not every kind of personal
  detail can be detected.

## Limits

- A few runs cannot show that one approach is better in general.
- Personal settings, plugins and MCP servers still load. Keep them the same for both arms.
- Whichever arm runs second may benefit from what you learned in the first. Alternate the order.
- Prompts and tool content are not logged. Raw telemetry stays in `telemetry/`, which git ignores.
