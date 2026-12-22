import { ApiClientError } from "./api";

export function isRefreshRequired(error: unknown): boolean {
  return error instanceof ApiClientError && error.code === "REFRESH_REQUIRED";
}

interface PagedQuery {
  fetchNextPage: () => Promise<{ error: unknown }>;
  refetch: () => Promise<unknown>;
}

/** Charge la page suivante ; si un reorg a périmé le curseur, recharge la liste. */
export async function loadMore(query: PagedQuery): Promise<void> {
  const { error } = await query.fetchNextPage();
  if (isRefreshRequired(error)) await query.refetch();
}
