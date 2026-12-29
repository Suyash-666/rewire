# Deterministic run evaluations

The version-controlled suite in `fixtures.ts` contains ten stable fixture IDs. A fixture stores its prompt, expected constraints, forbidden outcomes, memory state, expected instruction behavior, and explicit text criteria. Fixture prompts are fixed and use no live travel data.

`POST /evals/run` evaluates one persisted run against one fixture. The normalized run task must exactly match the fixture prompt, so an answer to one task cannot be presented as a ten-task suite result. Each accepted evaluation creates a new `EvalResult` history row.

`POST /evals/suites` executes all ten fixture prompts through the agent, persists an `EvalSuite` and one `EvalSuiteItem` per fixture, and creates an `EvalResult` for every completed run. Individual execution failures are persisted as `error` and criterion failures as `failed`. `GET /evals/suites/:id` returns the stored status and score summary. For a counterfactual suite, pass `baselineSuiteId`, `agentId`, and the target fork `timelineId`; each generated run is linked through the existing `CounterfactualRerun` lineage. `GET /evals/suites/:baselineSuiteId/compare/:counterfactualSuiteId` checks that lineage and compares matching fixture IDs. Missing scores are returned as `null`, not zero.

Run `pnpm eval` with the API server available to execute the full suite and print a table. Set `REWIRE_API_URL` to target a non-default API URL.

## Scoring

Each criterion passes when at least one `mustIncludeAny` term occurs (if configured) and none of its `mustNotIncludeAny` terms occur, using case-insensitive substring matching. For each score dimension:

`score = round(100 * passing criteria in dimension / all criteria in dimension)`

Consistency and instruction-following scores each range from 0 to 100. Criterion results include matched, missing, and forbidden terms. These scores describe only the fixture's explicit answer checks; they do not measure general LLM intelligence or overall agent quality.

This MVP uses deterministic text checks. It can miss paraphrases, misunderstand negation or context, and trigger on quoted or incidental wording. Criteria should therefore be reviewed with each fixture, and results are inspectable rather than treated as authoritative judgments.

## Tests

Run the evaluation tests with `pnpm --filter @rewire/db exec tsx --tsconfig ../../apps/api/tsconfig.json --test "../../apps/api/src/evals/*.spec.ts"` from the repository root. The API package currently has no test runner dependency or test script; this uses the existing workspace `tsx` installation.
