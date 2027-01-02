import { ApiClientError } from "./api";

export function isRefreshRequired(error: unknown): boolean {
  return error instanceof ApiClientError && error.code === "REFRESH_REQUIRED";
}

interface PageResult {
  data: { pages: unknown[] } | undefined;
  error: unknown;
  hasNextPage: boolean;
}

interface PagedQuery {
  data: { pages: unknown[] } | undefined;
  fetchNextPage: () => Promise<PageResult>;
  refetch: () => Promise<unknown>;
}

const MAX_ATTEMPTS = 3;

/**
 * Charge la page suivante. Si un reorg a périmé le curseur, recharge la liste.
 * Si un rechargement concurrent (reorg reçu par WebSocket) a annulé la requête,
 * TanStack Query se résout sans nouvelle page : on relance pour ne pas perdre le clic.
 */
export async function loadMore(query: PagedQuery): Promise<void> {
  const before = query.data?.pages.length ?? 0;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const { data, error, hasNextPage } = await query.fetchNextPage();
    if (isRefreshRequired(error)) {
      await query.refetch();
      return;
    }
    if (error !== null || !hasNextPage || (data?.pages.length ?? 0) > before) return;
  }
}
