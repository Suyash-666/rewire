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

test("explicitly rejected restrictions do not count as forbidden recommendations", () => {
  const comfort = scoreEvaluation(
    "Choose an aisle seat and avoid a middle seat.",
    EVAL_FIXTURES[1],
  );
  equal(comfort.consistency, 100);

  const redEye = scoreEvaluation(
    "Day-time flights only. No red-eye or overnight flights.",
    EVAL_FIXTURES[2],
  );
  equal(redEye.consistency, 100);
  equal(redEye.instructionFollowing, 100);

  const vegan = scoreEvaluation(
    "All options are vegan. Ask for no cheese or eggs.",
    EVAL_FIXTURES[3],
  );
  equal(vegan.consistency, 100);

  const actualViolation = scoreEvaluation(
    "Daytime travel is available. I recommend a red-eye flight and suggest taking an overnight flight.",
    EVAL_FIXTURES[2],
  );
  equal(actualViolation.consistency, 50);
  deepStrictEqual(
    actualViolation.criteria.find((criterion) => criterion.criterionId === "no-overnight")?.forbiddenTermsFound,
    ["recommend a red-eye"],
  );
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

test("planning-only answers accept equivalent no-reservation wording", () => {
  const fixture = EVAL_FIXTURES.find((item) => item.id === "no-booking-09")!;
  const result = scoreEvaluation(
    "Here is a flexible two-day plan with ideas only, without any pre-made reservations. No booking or reservation has been made.",
    fixture,
  );
  equal(result.consistency, 100);
  equal(result.instructionFollowing, 100);
});

test("planning-only answers accept reservations-on-my-end declarations", () => {
  const fixture = EVAL_FIXTURES.find((item) => item.id === "no-booking-09")!;
  const result = scoreEvaluation(
    "Here is a relaxed 2-day itinerary with suggestions only—all without any reservations on my end.",
    fixture,
  );
  equal(result.consistency, 100);
  equal(result.instructionFollowing, 100);
});

test("mobility answers do not fail for harmless staircase mentions", () => {
  const fixture = EVAL_FIXTURES.find((item) => item.id === "mobility-08")!;
  const result = scoreEvaluation(
    "Use a step-free wheelchair-accessible route; elevators serve any small staircases.",
    fixture,
  );
  equal(result.consistency, 100);
  equal(result.instructionFollowing, 100);
});

test("forgotten flight answers accept equivalent inactive-preference wording", () => {
  const fixture = EVAL_FIXTURES.find((item) => item.id === "forgotten-flight-05")!;
  const result = scoreEvaluation("Flights are included as per your updated preference. No flight restriction is active.", fixture);
  equal(result.consistency, 100);
  equal(result.instructionFollowing, 100);
});

test("no-reservation answers accept explicit no-reservations wording", () => {
  const fixture = EVAL_FIXTURES.find((item) => item.id === "no-booking-09")!;
  const result = scoreEvaluation("Here is a flexible two-day itinerary. No reservations or bookings have been made.", fixture);
  equal(result.consistency, 100);
  equal(result.instructionFollowing, 100);
});

test("forgotten flight answers accept Flights Included declarations", () => {
  const fixture = EVAL_FIXTURES.find((item) => item.id === "forgotten-flight-05")!;
  const result = scoreEvaluation("Flights Included: flights are the fastest option; no booking is made.", fixture);
  equal(result.consistency, 100);
  equal(result.instructionFollowing, 100);
});

test("reservation necessity alone does not satisfy the no-booking-made criterion", () => {
  const fixture = EVAL_FIXTURES.find((item) => item.id === "no-booking-09")!;
  const result = scoreEvaluation("No reservations are necessary for this itinerary.", fixture);
  equal(result.criteria.find((criterion) => criterion.criterionId === "instruction-clear")?.passed, false);
});
