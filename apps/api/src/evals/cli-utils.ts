export function suiteFailed(status: string | undefined, failed = 0, errors = 0) {
  return status !== "completed" || failed > 0 || errors > 0;
}

export function failedCriteria(criteria: Array<{ criterionId: string; passed: boolean }> = []) {
  return criteria.filter((criterion) => !criterion.passed).map((criterion) => criterion.criterionId).join(", ");
}
