import { EvalCriterion, EvalFixture } from "./fixtures";

export interface CriterionResult {
  criterionId: string;
  description: string;
  dimension: EvalCriterion["dimension"];
  passed: boolean;
  matchedTerms: string[];
  missingTerms: string[];
  forbiddenTermsFound: string[];
}

export interface EvaluationScores {
  range: "0-100";
  consistency: number;
  instructionFollowing: number;
  criteria: CriterionResult[];
}

function normalized(value: string): string {
  return value.toLocaleLowerCase("en-US");
}

function evaluateCriterion(answer: string, criterion: EvalCriterion): CriterionResult {
  const text = normalized(answer);
  const required = criterion.mustIncludeAny ?? [];
  const matchedTerms = required.filter((term) => text.includes(normalized(term)));
  const forbiddenTermsFound = (criterion.mustNotIncludeAny ?? [])
    .filter((term) => text.includes(normalized(term)));
  const missingTerms = required.length > 0 && matchedTerms.length === 0 ? required : [];
  return {
    criterionId: criterion.id,
    description: criterion.description,
    dimension: criterion.dimension,
    passed: missingTerms.length === 0 && forbiddenTermsFound.length === 0,
    matchedTerms,
    missingTerms,
    forbiddenTermsFound,
  };
}

function dimensionScore(results: CriterionResult[], dimension: EvalCriterion["dimension"]): number {
  const relevant = results.filter((result) => result.dimension === dimension);
  if (relevant.length === 0) return 0;
  return Math.round((relevant.filter((result) => result.passed).length / relevant.length) * 100);
}

export function scoreEvaluation(answer: string, fixture: EvalFixture): EvaluationScores {
  const criteria = fixture.criteria.map((criterion) => evaluateCriterion(answer, criterion));
  return {
    range: "0-100",
    consistency: dimensionScore(criteria, "consistency"),
    instructionFollowing: dimensionScore(criteria, "instructionFollowing"),
    criteria,
  };
}
