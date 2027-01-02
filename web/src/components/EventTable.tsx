import { useEffect, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import type { RawLog } from "@p33/shared";
import { api, type EventFilters } from "../lib/api";
import { loadMore } from "../lib/pagination";
import { shortHex } from "../lib/format";
import { Card, Empty, ErrorState, Loading } from "./ui";
import { Link } from "react-router-dom";

interface EventTableProps {
  address?: string;
  initialFromBlock?: string;
  initialToBlock?: string;
  showFilters?: boolean;
}

export function EventTable({
  address,
  initialFromBlock = "",
  initialToBlock = "",
  showFilters = true,
}: EventTableProps): JSX.Element {
  const [fromBlock, setFromBlock] = useState(initialFromBlock);
  const [toBlock, setToBlock] = useState(initialToBlock);
  const [applied, setApplied] = useState({ fromBlock: initialFromBlock, toBlock: initialToBlock });

  useEffect(() => {
    setFromBlock(initialFromBlock);
    setToBlock(initialToBlock);
    setApplied({ fromBlock: initialFromBlock, toBlock: initialToBlock });
  }, [initialFromBlock, initialToBlock]);

  const filters: EventFilters = {
    address,
    fromBlock: applied.fromBlock.trim() === "" ? undefined : applied.fromBlock.trim(),
    toBlock: applied.toBlock.trim() === "" ? undefined : applied.toBlock.trim(),
  };

  const query = useInfiniteQuery({
    queryKey: ["events", filters],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api.events({ ...filters, cursor: pageParam }),
    getNextPageParam: (last) => last.nextCursor,
  });

  const logs: RawLog[] = query.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <Card title={address !== undefined ? "Événements du contrat" : "Événements"}>
      {showFilters ? (
        <form
          className="mb-4 flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            setApplied({ fromBlock, toBlock });
          }}
        >
          <label className="flex flex-col text-xs font-medium text-slate-600">
            Bloc de début
            <input
              name="fromBlock"
              value={fromBlock}
              onChange={(event) => setFromBlock(event.target.value)}
              inputMode="numeric"
              placeholder="0"
              className="mt-1 w-28 rounded-md border border-slate-300 px-2 py-1 text-sm font-normal"
            />
          </label>
          <label className="flex flex-col text-xs font-medium text-slate-600">
            Bloc de fin
            <input
              name="toBlock"
              value={toBlock}
              onChange={(event) => setToBlock(event.target.value)}
              inputMode="numeric"
              placeholder="39"
              className="mt-1 w-28 rounded-md border border-slate-300 px-2 py-1 text-sm font-normal"
            />
          </label>
          <button
            type="submit"
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
          >
            Filtrer
          </button>
          {(applied.fromBlock !== "" || applied.toBlock !== "") && (
            <button
              type="button"
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
              onClick={() => {
                setFromBlock("");
                setToBlock("");
                setApplied({ fromBlock: "", toBlock: "" });
              }}
            >
              Réinitialiser
            </button>
          )}
        </form>
      ) : null}

      {query.isLoading ? <Loading /> : null}
      {query.isError ? <ErrorState error={query.error} /> : null}
      {!query.isLoading && !query.isError && logs.length === 0 ? (
        <Empty label="Aucun événement pour ces critères." />
      ) : null}
      {logs.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm" data-testid="event-table">
            <thead className="text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="py-2 pr-4 font-medium">Bloc</th>
                <th className="py-2 pr-4 font-medium">Log</th>
                <th className="py-2 pr-4 font-medium">Transaction</th>
                <th className="py-2 pr-4 font-medium">Contrat</th>
                <th className="py-2 font-medium">Topics</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((log) => (
                <tr
                  key={`${log.blockHash}:${log.logIndex}`}
                  className="hover:bg-slate-50"
                  data-testid="event-row"
                  data-block={log.blockNumber}
                >
                  <td className="py-2 pr-4 tabular-nums">
                    <Link to={`/block/${log.blockNumber}`} className="link">
                      #{log.blockNumber}
                    </Link>
                  </td>
                  <td className="py-2 pr-4 tabular-nums">{log.logIndex}</td>
                  <td className="py-2 pr-4">
                    <Link to={`/tx/${log.txHash}`} className="link mono" title={log.txHash}>
                      {shortHex(log.txHash, 10, 6)}
                    </Link>
                  </td>
                  <td className="py-2 pr-4">
                    <Link to={`/address/${log.address}`} className="link mono" title={log.address}>
                      {shortHex(log.address, 8, 6)}
                    </Link>
                  </td>
                  <td className="py-2 mono text-xs text-slate-600">
                    <span title={log.topics[0] ?? ""}>{log.topics[0] !== undefined ? shortHex(log.topics[0], 10, 6) : ""}</span>
                    {log.topics.length > 1 ? <span className="text-slate-400"> (+{log.topics.length - 1})</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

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
      {query.data?.pages[0]?.chainAnchor != null ? (
        <div className="mt-3 text-right text-xs text-slate-400">
          tip : <span className="mono">{shortHex(query.data.pages[0].chainAnchor, 10, 6)}</span>
        </div>
      ) : null}
    </Card>
  );
}
