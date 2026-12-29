import { deepStrictEqual, equal } from "node:assert";
import { test } from "node:test";
import { failedCriteria, suiteFailed } from "./cli-utils";

test("CLI fails on incomplete, failed, or errored suites", () => {
  equal(suiteFailed("completed", 0, 0), false);
  equal(suiteFailed("failed", 0, 0), true);
  equal(suiteFailed("completed", 1, 0), true);
  equal(suiteFailed("completed", 0, 1), true);
});

test("CLI formats only failed criterion IDs", () => {
  deepStrictEqual(failedCriteria([{ criterionId: "good", passed: true }, { criterionId: "missing-budget", passed: false }]), "missing-budget");
});
