import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { formatDate, formatInteger } from "../lib/format";
import { BlockTable, TxTable } from "../components/tables";
import { Card, ErrorState, Loading, SearchBar, StatCard } from "../components/ui";

export function DashboardPage(): JSX.Element {
  const status = useQuery({ queryKey: ["status"], queryFn: api.status });
  const blocks = useQuery({
    queryKey: ["blocks", { limit: 8 }],
    queryFn: () => api.blocks({ limit: 8 }),
  });
  const transactions = useQuery({
    queryKey: ["transactions", { limit: 8 }],
    queryFn: () => api.transactions({ limit: 8 }),
  });

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <h1 className="text-2xl font-semibold tracking-tight">Explorateur ChainLens</h1>
        <SearchBar />
      </div>

      {status.isLoading ? <Loading /> : null}
      {status.isError ? <ErrorState error={status.error} /> : null}
      {status.data !== undefined ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4" data-testid="stats">
          <StatCard
            label="Tête indexée"
            value={status.data.indexedHead === null ? "—" : `#${formatInteger(status.data.indexedHead)}`}
            hint={`couverture ${status.data.coverage.from} → ${status.data.coverage.to ?? "—"}`}
          />
          <StatCard
            label="Tête observée"
            value={status.data.observedHead === null ? "—" : `#${formatInteger(status.data.observedHead)}`}
            hint={status.data.lag === null ? "retard inconnu" : `retard ${status.data.lag} bloc(s)`}
          />
          <StatCard
            label="Finalisé"
            value={
              status.data.lastFinalizedNumber === null
                ? "—"
                : `#${formatInteger(status.data.lastFinalizedNumber)}`
            }
            hint={status.data.chain.networkName}
          />
          <StatCard
            label="Dernière synchro"
            value={status.data.lastSyncAt === null ? "—" : formatDate(status.data.lastSyncAt)}
            hint={`chainId ${status.data.chain.chainId}`}
          />
        </div>
      ) : null}

      <div className="space-y-6">
        <Card
          title="Derniers blocs"
          actions={
            <Link to="/blocks" className="link text-xs">
              Tout voir
            </Link>
          }
        >
          {blocks.isLoading ? <Loading /> : null}
          {blocks.isError ? <ErrorState error={blocks.error} /> : null}
          {blocks.data !== undefined ? <BlockTable blocks={blocks.data.items} /> : null}
        </Card>
        <Card
          title="Dernières transactions"
          actions={
            <Link to="/transactions" className="link text-xs">
              Tout voir
            </Link>
          }
        >
          {transactions.isLoading ? <Loading /> : null}
          {transactions.isError ? <ErrorState error={transactions.error} /> : null}
          {transactions.data !== undefined ? (
            <TxTable transactions={transactions.data.items} />
          ) : null}
        </Card>
      </div>

      {status.data?.chain !== undefined ? (
        <p className="text-xs text-slate-500">
          Réseau {status.data.chain.networkName} · chainId{" "}
          <span className="mono">{status.data.chain.chainId}</span>
        </p>
      ) : null}
    </div>
  );
}
