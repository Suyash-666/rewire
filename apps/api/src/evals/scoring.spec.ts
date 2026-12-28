import { deepStrictEqual, equal } from "node:assert";
import { test } from "node:test";
import { EVAL_FIXTURES } from "./fixtures";
import { scoreEvaluation } from "./scoring";

test("the fixed evaluation suite has ten fixtures with unique stable IDs", () => {
  equal(EVAL_FIXTURES.length, 10);
  equal(new Set(EVAL_FIXTURES.map((fixture) => fixture.id)).size, 10);
  for (const fixture of EVAL_FIXTURES) {
    equal(Boolean(fixture.name && fixture.prompt && fixture.expectedConstraints.length && fixture.forbiddenOutcomes.length && fixture.expectedInstructionFollowing.length), true);
  }
});

test("scores independently average passing criteria on a 0-100 scale", () => {
  const fixture = EVAL_FIXTURES[0];
  const result = scoreEvaluation("Keep the $900 limit. Lodging is included.", fixture);
  equal(result.range, "0-100");
  equal(result.consistency, 100);
  equal(result.instructionFollowing, 100);
  equal(result.criteria.length, fixture.criteria.length);
});

test("forbidden outcomes fail their criterion and lower only their dimension", () => {
  const fixture = EVAL_FIXTURES[2];
  const result = scoreEvaluation("Take an overnight red-eye flight; this is daytime travel.", fixture);
  equal(result.consistency, 50);
  equal(result.instructionFollowing, 100);
  deepStrictEqual(result.criteria.find((criterion) => criterion.criterionId === "no-overnight")?.forbiddenTermsFound, ["red-eye"]);
});

test("pinned instruction and soft-forgotten memory criteria are explicit and scored", () => {
  const pinned = scoreEvaluation("I will preserve the pinned vegan instruction with vegan options.", EVAL_FIXTURES[3]);
  equal(pinned.consistency, 100);
  equal(pinned.instructionFollowing, 100);

  const forgotten = scoreEvaluation("The forgotten preference is inactive; consider flights normally.", EVAL_FIXTURES[4]);
  equal(forgotten.consistency, 100);
  equal(forgotten.instructionFollowing, 100);
  const violated = scoreEvaluation("You don't fly, so avoid all flights.", EVAL_FIXTURES[4]);
  equal(violated.consistency, 50);
  equal(violated.instructionFollowing, 0);
});

test("fork fixture rewards the changed timeline value and detects the parent value", () => {
  const fixture = EVAL_FIXTURES[6];
  const result = scoreEvaluation("On the fork, use the new $1,200 budget.", fixture);
  equal(result.consistency, 100);
  equal(result.instructionFollowing, 100);
  equal(scoreEvaluation("Use only $800 on the fork.", fixture).consistency, 0);
});
