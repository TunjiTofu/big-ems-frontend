export const REVIEW_TABS = ["open", "sensitive", "conflicts", "done"] as const;
export function readReviewQuery(params: URLSearchParams, search?: string) {
  const page = Number(params.get("page"));
  return { tab: REVIEW_TABS.find((name) => name === params.get("tab")) ?? "open", search: search || undefined, page: Number.isInteger(page) && page > 1 ? page : undefined };
}
