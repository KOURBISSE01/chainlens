import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { checksum, shortHex } from "../lib/format";
import { EventTable } from "../components/EventTable";
import { Card, ErrorState, Loading } from "../components/ui";

export function ContractPage(): JSX.Element {
  const { address = "" } = useParams();
  const contracts = useQuery({ queryKey: ["contracts"], queryFn: api.contracts });
  const contract = contracts.data?.find((c) => c.address.toLowerCase() === address.toLowerCase());

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Link to="/contracts" className="link">
          Contrats
        </Link>
        <span>/</span>
        <span className="mono">{shortHex(address, 10, 8)}</span>
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">
        {contract?.name ?? "Contrat"} <span className="mono text-base font-normal text-slate-500">{address}</span>
      </h1>

      {contracts.isLoading ? <Loading /> : null}
      {contracts.isError ? <ErrorState error={contracts.error} /> : null}
      {contract !== undefined ? (
        <Card>
          <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Adresse</dt>
              <dd className="mono break-all" title={checksum(contract.address)}>
                {contract.address}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Premier bloc</dt>
              <dd className="tabular-nums">{contract.fromBlock === null ? "—" : `#${contract.fromBlock}`}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs uppercase tracking-wide text-slate-500">ABI enregistrée</dt>
              <dd className="text-slate-600">
                {contract.abi.length === 0
                  ? "Aucune ABI (les logs sont affichés bruts)."
                  : `${contract.abi.length} entrée(s) ABI.`}
              </dd>
            </div>
          </dl>
        </Card>
      ) : null}

      <EventTable address={address} />

      {contract !== undefined && contract.abi.length > 0 ? (
        <p className="text-xs text-slate-400">
          Décodage ABI disponible pour :{" "}
          {contract.abi
            .flatMap((entry) =>
              typeof entry === "object" &&
              entry !== null &&
              "type" in entry &&
              "name" in entry &&
              entry.type === "event" &&
              typeof entry.name === "string"
                ? [entry.name]
                : [],
            )
            .join(", ")}
        </p>
      ) : null}
    </div>
  );
}
