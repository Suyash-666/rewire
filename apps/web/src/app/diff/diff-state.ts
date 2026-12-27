export type DiffScreenState = "loading" | "error" | "success" | "waiting" | "empty";

export function getDiffScreenState(input: {
  loading: boolean;
  error: string;
  hasDiff: boolean;
  hasRerun: boolean;
}): DiffScreenState {
  if (input.loading) return "loading";
  if (input.error) return "error";
  if (input.hasDiff) return "success";
  if (input.hasRerun) return "waiting";
  return "empty";
}
