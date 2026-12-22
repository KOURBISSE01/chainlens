import { useInfiniteQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { loadMore } from "../lib/pagination";
import { BlockTable } from "../components/tables";
import { Card, ErrorState, LoadMoreButton, Loading } from "../components/ui";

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
          <LoadMoreButton onClick={() => void loadMore(query)} loading={query.isFetchingNextPage} />
        ) : null}
      </Card>
    </div>
  );
}
