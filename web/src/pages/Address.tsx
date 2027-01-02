import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { loadMore } from "../lib/pagination";
import { checksum, formatEth, shortHex } from "../lib/format";
import { TxTable } from "../components/tables";
import { Card, ErrorState, Loading } from "../components/ui";

export function AddressPage(): JSX.Element {
  const { address = "" } = useParams();
  const contracts = useQuery({ queryKey: ["contracts"], queryFn: api.contracts });
  const txs = useInfiniteQuery({
    queryKey: ["address", address, "transactions"],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api.addressTransactions(address, { cursor: pageParam }),
    getNextPageParam: (last) => last.nextCursor,
    enabled: address !== "",
  });
  const transactions = txs.data?.pages.flatMap((page) => page.items) ?? [];
  const knownContract = contracts.data?.find((c) => c.address.toLowerCase() === address.toLowerCase());

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Link to="/" className="link">
          Accueil
        </Link>
        <span>/</span>
        <span>Adresse</span>
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">Adresse</h1>

      <Card>
        <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
          <div className="sm:col-span-2">
            <dt className="text-xs uppercase tracking-wide text-slate-500">Adresse</dt>
            <dd className="mono break-all" title={checksum(address)} data-testid="address-value">
              {address}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Transactions indexées</dt>
            <dd className="tabular-nums">
              {txs.data !== undefined
                ? txs.hasNextPage
                  ? `${transactions.length}+`
                  : transactions.length
                : "…"}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Contrat connu</dt>
            <dd>
              {knownContract !== undefined ? (
                <Link to={`/contracts/${knownContract.address}`} className="link">
                  {knownContract.name ?? "Contrat"} (voir les événements)
                </Link>
              ) : (
                <span className="text-slate-500">Non (compte externe ou contrat inconnu)</span>
              )}
            </dd>
          </div>
        </dl>
      </Card>

      <Card title="Historique des transactions">
        {txs.isLoading ? <Loading /> : null}
        {txs.isError ? <ErrorState error={txs.error} /> : null}
        {!txs.isLoading && !txs.isError ? <TxTable transactions={transactions} /> : null}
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
      {transactions[0] !== undefined ? (
        <p className="text-xs text-slate-400">
          Dernière activité : {formatEth(transactions[0].valueWei)} au bloc #{transactions[0].blockNumber} ({shortHex(transactions[0].hash, 10, 6)})
        </p>
      ) : null}
    </div>
  );
}
