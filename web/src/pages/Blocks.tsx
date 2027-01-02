import { useInfiniteQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { loadMore } from "../lib/pagination";
import { BlockTable } from "../components/tables";
import { Card, ErrorState, Loading } from "../components/ui";

export function BlocksPage(): JSX.Element {
  const query = useInfiniteQuery({
    queryKey: ["blocks", "infinite"],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api.blocks({ cursor: pageParam }),
    getNextPageParam: (last) => last.nextCursor,
  });
  const blocks = query.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Blocs</h1>
      <Card>
        {query.isLoading ? <Loading /> : null}
        {query.isError ? <ErrorState error={query.error} /> : null}
        {!query.isLoading && !query.isError ? <BlockTable blocks={blocks} /> : null}
        {query.hasNextPage ? (
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={() => void loadMore(query)}
              disabled={query.isFetchingNextPage}
              className="rounded-md border border-slate-300 px-4 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50"
            >
              {query.isFetchingNextPage ? "Chargement…" : "Charger plus"}
            </button>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
