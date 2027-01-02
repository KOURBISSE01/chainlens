import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { loadMore } from "../lib/pagination";
import { checksum, formatDate, formatGwei, gasPercent, shortHex } from "../lib/format";
import { TxTable } from "../components/tables";
import { Card, ErrorState, Loading } from "../components/ui";

export function BlockPage(): JSX.Element {
  const { number = "" } = useParams();
  const block = useQuery({
    queryKey: ["block", number],
    queryFn: () => api.block(number),
    enabled: number !== "",
  });
  const resolved = block.data?.number ?? number;
  const txs = useInfiniteQuery({
    queryKey: ["block", resolved, "transactions"],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api.blockTransactions(resolved, { cursor: pageParam }),
    getNextPageParam: (last) => last.nextCursor,
    enabled: block.data !== undefined,
  });
  const transactions = txs.data?.pages.flatMap((page) => page.items) ?? [];
  const blockNumber = block.data?.number ?? Number(number);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Link to="/blocks" className="link">
          Blocs
        </Link>
        <span>/</span>
        <span>#{resolved}</span>
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">Bloc #{resolved}</h1>

      {block.isLoading ? <Loading /> : null}
      {block.isError ? <ErrorState error={block.error} /> : null}
      {block.data !== undefined ? (
        <Card>
          <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Hash</dt>
              <dd className="mono break-all">{block.data.hash}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Parent</dt>
              <dd className="mono break-all">
                {block.data.number > 0 ? (
                  <Link to={`/block/${block.data.number - 1}`} className="link" title={block.data.parentHash}>
                    {block.data.parentHash}
                  </Link>
                ) : (
                  block.data.parentHash
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Horodatage</dt>
              <dd>{formatDate(block.data.timestamp)}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Mineur</dt>
              <dd className="mono">
                {block.data.miner === null ? "—" : (
                  <Link to={`/address/${block.data.miner}`} className="link" title={checksum(block.data.miner)}>
                    {block.data.miner}
                  </Link>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Gas utilisé / limite</dt>
              <dd className="tabular-nums">
                {block.data.gasUsed} / {block.data.gasLimit} ({gasPercent(block.data.gasUsed, block.data.gasLimit)} %)
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Base fee</dt>
              <dd className="tabular-nums">
                {block.data.baseFeePerGas === null ? "—" : formatGwei(block.data.baseFeePerGas)}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Transactions</dt>
              <dd className="tabular-nums">{block.data.transactionCount}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Navigation</dt>
              <dd className="flex gap-3">
                {blockNumber > 0 ? (
                  <Link to={`/block/${blockNumber - 1}`} className="link">
                    ← #{blockNumber - 1}
                  </Link>
                ) : null}
                <Link to={`/block/${blockNumber + 1}`} className="link">
                  #{blockNumber + 1} →
                </Link>
              </dd>
            </div>
          </dl>
        </Card>
      ) : null}

      <Card title="Transactions du bloc">
        {txs.isLoading ? <Loading /> : null}
        {txs.isError ? <ErrorState error={txs.error} /> : null}
        {!txs.isLoading && !txs.isError ? <TxTable transactions={transactions} showBlock={false} /> : null}
        {txs.hasNextPage ? (
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={() => void loadMore(txs)}
              disabled={txs.isFetchingNextPage}
              className="rounded-md border border-slate-300 px-4 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50"
            >
              {txs.isFetchingNextPage ? "Chargement…" : "Charger plus"}
            </button>
          </div>
        ) : null}
      </Card>
      <p className="text-xs text-slate-400">Bloc résumé : {shortHex(block.data?.hash ?? "", 10, 6)}</p>
    </div>
  );
}
