import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { Card, ErrorState, Loading, SearchBar } from "../components/ui";

export function SearchPage(): JSX.Element {
  const [params] = useSearchParams();
  const q = params.get("q") ?? "";
  const query = useQuery({
    queryKey: ["search", q],
    queryFn: () => api.search(q),
    enabled: q.trim() !== "",
    retry: false,
  });

  const target =
    query.data === undefined
      ? null
      : query.data.kind === "block"
        ? `/block/${query.data.target}`
        : query.data.kind === "transaction"
          ? `/tx/${query.data.target}`
          : `/address/${query.data.target}`;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Recherche</h1>
      <SearchBar initial={q} />
      {q.trim() === "" ? (
        <p className="text-sm text-slate-500">Saisissez un numéro de bloc, un hash ou une adresse.</p>
      ) : null}
      {query.isLoading ? <Loading label="Recherche…" /> : null}
      {query.isError ? <ErrorState error={query.error} /> : null}
      {query.data !== undefined && target !== null ? (
        <Card>
          <p className="text-sm text-slate-700">
            Type détecté : <strong>{query.data.kind}</strong>
          </p>
          <p className="mt-1 mono break-all text-sm">{query.data.target}</p>
          <p className="mt-3">
            <Link to={target} className="link font-medium" data-testid="search-result-link">
              Ouvrir le résultat →
            </Link>
          </p>
        </Card>
      ) : null}
    </div>
  );
}
