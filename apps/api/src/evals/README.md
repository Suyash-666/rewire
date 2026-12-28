# Deterministic run evaluations

The version-controlled suite in `fixtures.ts` contains ten stable fixture IDs. A fixture stores its prompt, expected constraints, forbidden outcomes, memory state, expected instruction behavior, and explicit text criteria. Fixture prompts are fixed and use no live travel data.

`POST /evals/run` evaluates one persisted run against one fixture. The normalized run task must exactly match the fixture prompt, so an answer to one task cannot be presented as a ten-task suite result. Each accepted evaluation creates a new `EvalResult` history row. A future suite runner can execute each fixture prompt through the agent and evaluate each resulting run separately.

## Scoring

Each criterion passes when at least one `mustIncludeAny` term occurs (if configured) and none of its `mustNotIncludeAny` terms occur, using case-insensitive substring matching. For each score dimension:

`score = round(100 * passing criteria in dimension / all criteria in dimension)`

Consistency and instruction-following scores each range from 0 to 100. Criterion results include matched, missing, and forbidden terms. These scores describe only the fixture's explicit answer checks; they do not measure general LLM intelligence or overall agent quality.

This MVP uses deterministic text checks. It can miss paraphrases, misunderstand negation or context, and trigger on quoted or incidental wording. Criteria should therefore be reviewed with each fixture, and results are inspectable rather than treated as authoritative judgments.

## Tests

Run the evaluation tests with `pnpm --filter @rewire/db exec tsx --tsconfig ../../apps/api/tsconfig.json --test "../../apps/api/src/evals/*.spec.ts"` from the repository root. The API package currently has no test runner dependency or test script; this uses the existing workspace `tsx` installation.
