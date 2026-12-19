import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { checksum, shortHex } from "../lib/format";
import { Card, ErrorState, Loading } from "../components/ui";

export function ContractsPage(): JSX.Element {
  const query = useQuery({ queryKey: ["contracts"], queryFn: api.contracts });

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Contrats</h1>
      <Card>
        {query.isLoading ? <Loading /> : null}
        {query.isError ? <ErrorState error={query.error} /> : null}
        {query.data !== undefined && query.data.length === 0 ? (
          <p className="text-sm text-fg-muted">Aucun contrat enregistré dans contract_abis.</p>
        ) : null}
        {query.data !== undefined && query.data.length > 0 ? (
          <table className="w-full text-left text-sm" data-testid="contract-table">
            <thead className="text-xs uppercase tracking-wide text-fg-muted">
              <tr>
                <th className="py-2 pr-4 font-medium">Adresse</th>
                <th className="py-2 pr-4 font-medium">Nom</th>
                <th className="py-2 pr-4 font-medium">Depuis le bloc</th>
                <th className="py-2 font-medium">ABI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {query.data.map((contract) => (
                <tr key={contract.address} className="hover:bg-surface-muted">
                  <td className="py-2 pr-4">
                    <Link to={`/contracts/${contract.address}`} className="link mono" title={checksum(contract.address)}>
                      {shortHex(contract.address, 10, 8)}
                    </Link>
                  </td>
                  <td className="py-2 pr-4">{contract.name ?? "—"}</td>
                  <td className="py-2 pr-4 tabular-nums">
                    {contract.fromBlock === null ? "—" : `#${contract.fromBlock}`}
                  </td>
                  <td className="py-2 tabular-nums">{contract.abi.length} entrée(s)</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </Card>
    </div>
  );
}
