import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import type { RawLog } from "@p33/shared";
import { api, type EventFilters } from "../lib/api";
import { loadMore } from "../lib/pagination";
import { buildAbiIndex, decodeLog, formatDecodedArgs } from "../lib/abi";
import { shortHex } from "../lib/format";
import { Card, Empty, ErrorState, LoadMoreButton, Loading } from "./ui";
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
  const contracts = useQuery({ queryKey: ["contracts"], queryFn: api.contracts });
  const abiIndex = useMemo(() => buildAbiIndex(contracts.data ?? []), [contracts.data]);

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
          <label className="flex flex-col text-xs font-medium text-fg-muted">
            Bloc de début
            <input
              name="fromBlock"
              value={fromBlock}
              onChange={(event) => setFromBlock(event.target.value)}
              inputMode="numeric"
              placeholder="0"
              className="field mt-1 w-28 font-normal"
            />
          </label>
          <label className="flex flex-col text-xs font-medium text-fg-muted">
            Bloc de fin
            <input
              name="toBlock"
              value={toBlock}
              onChange={(event) => setToBlock(event.target.value)}
              inputMode="numeric"
              placeholder="39"
              className="field mt-1 w-28 font-normal"
            />
          </label>
          <button type="submit" className="btn btn-primary">
            Filtrer
          </button>
          {(applied.fromBlock !== "" || applied.toBlock !== "") && (
            <button
              type="button"
              className="btn btn-secondary"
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
            <thead className="text-xs uppercase tracking-wide text-fg-muted">
              <tr>
                <th className="py-2 pr-4 font-medium">Bloc</th>
                <th className="py-2 pr-4 font-medium">Log</th>
                <th className="py-2 pr-4 font-medium">Transaction</th>
                <th className="py-2 pr-4 font-medium">Contrat</th>
                <th className="py-2 pr-4 font-medium">Événement</th>
                <th className="py-2 font-medium">Topics</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {logs.map((log) => {
                const decoded = decodeLog(log, abiIndex);
                return (
                <tr
                  key={`${log.blockHash}:${log.logIndex}`}
                  className="transition-colors duration-150 hover:bg-surface-muted"
                  data-testid="event-row"
                  data-block={log.blockNumber}
                >
                  <td className="py-2.5 pr-4 tabular-nums">
                    <Link to={`/block/${log.blockNumber}`} className="link">
                      #{log.blockNumber}
                    </Link>
                  </td>
                  <td className="py-2.5 pr-4 tabular-nums">{log.logIndex}</td>
                  <td className="py-2.5 pr-4">
                    <Link to={`/tx/${log.txHash}`} className="link mono" title={log.txHash}>
                      {shortHex(log.txHash, 10, 6)}
                    </Link>
                  </td>
                  <td className="py-2.5 pr-4">
                    <Link to={`/address/${log.address}`} className="link mono" title={log.address}>
                      {shortHex(log.address, 8, 6)}
                    </Link>
                  </td>
                  <td className="py-2.5 pr-4 text-xs" data-testid="event-decoded">
                    {decoded !== null ? (
                      <span title={formatDecodedArgs(decoded)}>
                        <span className="font-medium text-fg">{decoded.name}</span>
                        {decoded.args !== undefined ? (
                          <span className="text-fg-muted">({formatDecodedArgs(decoded)})</span>
                        ) : null}
                      </span>
                    ) : (
                      <span className="text-fg-subtle">non décodé</span>
                    )}
                  </td>
                  <td className="mono py-2.5 text-xs text-fg-muted">
                    <span title={log.topics[0] ?? ""}>{log.topics[0] !== undefined ? shortHex(log.topics[0], 10, 6) : ""}</span>
                    {log.topics.length > 1 ? <span className="text-fg-subtle"> (+{log.topics.length - 1})</span> : null}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {query.hasNextPage ? (
        <LoadMoreButton onClick={() => void loadMore(query)} loading={query.isFetchingNextPage} />
      ) : null}
      {query.data?.pages[0]?.chainAnchor != null ? (
        <div className="mt-3 text-right text-xs text-fg-subtle">
          tip : <span className="mono">{shortHex(query.data.pages[0].chainAnchor, 10, 6)}</span>
        </div>
      ) : null}
    </Card>
  );
}
