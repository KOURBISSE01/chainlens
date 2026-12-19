import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { checksum, formatDate, formatEth, formatGwei, shortHex } from "../lib/format";
import { Card, ErrorState, Loading, StatusBadge } from "../components/ui";

export function TransactionPage(): JSX.Element {
  const { hash = "" } = useParams();
  const query = useQuery({
    queryKey: ["transaction", hash],
    queryFn: () => api.transaction(hash),
    enabled: hash !== "",
  });
  const block = useQuery({
    queryKey: ["block", query.data?.blockNumber],
    queryFn: () => api.block(query.data?.blockNumber ?? 0),
    enabled: query.data !== undefined,
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Link to="/transactions" className="link">
          Transactions
        </Link>
        <span>/</span>
        <span className="mono">{shortHex(hash, 12, 8)}</span>
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">Transaction</h1>

      {query.isLoading ? <Loading /> : null}
      {query.isError ? <ErrorState error={query.error} /> : null}
      {query.data !== undefined ? (
        <>
          <Card>
            <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
              <div className="sm:col-span-2">
                <dt className="text-xs uppercase tracking-wide text-slate-500">Hash</dt>
                <dd className="mono break-all" data-testid="tx-hash">
                  {query.data.hash}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500">Statut</dt>
                <dd data-testid="tx-status">
                  <StatusBadge status={query.data.status} />
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500">Confirmations</dt>
                <dd className="tabular-nums" data-testid="tx-confirmations">
                  {query.data.confirmations === null ? "—" : query.data.confirmations}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500">Bloc</dt>
                <dd>
                  <Link to={`/block/${query.data.blockNumber}`} className="link tabular-nums">
                    #{query.data.blockNumber}
                  </Link>{" "}
                  <span className="text-xs text-slate-400">(index {query.data.txIndex})</span>
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500">Horodatage du bloc</dt>
                <dd>{block.data === undefined ? "…" : formatDate(block.data.timestamp)}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500">De</dt>
                <dd className="mono break-all">
                  <Link to={`/address/${query.data.from}`} className="link" title={checksum(query.data.from)}>
                    {query.data.from}
                  </Link>
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500">Vers</dt>
                <dd className="mono break-all">
                  {query.data.to !== null ? (
                    <Link to={`/address/${query.data.to}`} className="link" title={checksum(query.data.to)}>
                      {query.data.to}
                    </Link>
                  ) : query.data.contractAddress !== null ? (
                    <span>
                      Création de contrat{" "}
                      <Link to={`/address/${query.data.contractAddress}`} className="link">
                        {query.data.contractAddress}
                      </Link>
                    </span>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500">Valeur</dt>
                <dd className="tabular-nums">{formatEth(query.data.valueWei)}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500">Frais</dt>
                <dd className="tabular-nums" data-testid="tx-fee">
                  {formatEth(query.data.feeWei)}
                  <span className="ml-2 text-xs text-slate-500">({formatGwei(query.data.feeWei)})</span>
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500">Gas utilisé / limite</dt>
                <dd className="tabular-nums">
                  {query.data.gasUsed} / {query.data.gasLimit}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500">Prix effectif du gas</dt>
                <dd className="tabular-nums">{formatGwei(query.data.effectiveGasPriceWei)}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500">Nonce</dt>
                <dd className="tabular-nums">{query.data.nonce}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500">Type</dt>
                <dd className="tabular-nums">{query.data.type ?? "—"}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs uppercase tracking-wide text-slate-500">Input</dt>
                <dd className="mono max-h-32 overflow-auto break-all rounded bg-slate-50 p-2 text-xs">
                  {query.data.input}
                </dd>
              </div>
            </dl>
          </Card>

          <Card title={`Logs (${query.data.logs.length})`}>
            {query.data.logs.length === 0 ? (
              <p className="text-sm text-slate-500">Aucun log émis par cette transaction.</p>
            ) : (
              <ul className="space-y-3" data-testid="tx-logs">
                {query.data.logs.map((log) => (
                  <li key={`${log.blockHash}:${log.logIndex}`} className="rounded-lg border border-slate-200 p-3 text-sm">
                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-500">
                      <span>log #{log.logIndex}</span>
                      <span>
                        contrat{" "}
                        <Link to={`/address/${log.address}`} className="link mono">
                          {log.address}
                        </Link>
                      </span>
                    </div>
                    <div className="mt-2 mono break-all text-xs">
                      {log.topics.map((topic, index) => (
                        <div key={index}>topic[{index}] {topic}</div>
                      ))}
                      <div>data {log.data}</div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}
