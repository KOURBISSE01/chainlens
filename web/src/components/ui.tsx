import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, NavLink } from "react-router-dom";
import { useLive } from "../lib/ws";
import { errorMessage } from "../lib/format";
import { api, ApiClientError } from "../lib/api";
import { freshness } from "../lib/freshness";

export function LiveIndicator(): JSX.Element {
  const live = useLive();
  const status = useQuery({ queryKey: ["status"], queryFn: api.status, refetchInterval: 15_000 });
  // dataUpdatedAt change à chaque vérification, même quand la réponse est identique.
  const { tone, label } = freshness(live.state, status.data, status.dataUpdatedAt);
  const dot = { good: "bg-success", wait: "bg-warning", bad: "bg-danger" }[tone];
  return (
    <span
      data-testid="live-indicator"
      data-state={live.state}
      className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-fg"
    >
      <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />
      {label}
      {live.indexedHead !== null ? <span className="text-fg-subtle">· #{live.indexedHead}</span> : null}
    </span>
  );
}

export function Layout({ children }: { children: ReactNode }): JSX.Element {
  const navClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-md px-3 py-1.5 text-sm font-medium transition-colors duration-200 ${
      isActive ? "bg-accent text-on-accent" : "text-fg-muted hover:bg-surface-muted hover:text-fg"
    }`;
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-10 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-3">
          <Link to="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight text-fg">
            <span className="grid h-7 w-7 place-items-center rounded-md bg-accent text-xs font-bold text-on-accent">
              CL
            </span>
            ChainLens
          </Link>
          <nav className="flex flex-1 flex-wrap items-center gap-1" aria-label="Navigation principale">
            <NavLink to="/" end className={navClass}>
              Tableau de bord
            </NavLink>
            <NavLink to="/blocks" className={navClass}>
              Blocs
            </NavLink>
            <NavLink to="/transactions" className={navClass}>
              Transactions
            </NavLink>
            <NavLink to="/events" className={navClass}>
              Événements
            </NavLink>
            <NavLink to="/contracts" className={navClass}>
              Contrats
            </NavLink>
          </nav>
          <LiveIndicator />
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
      <footer className="border-t border-border bg-surface px-4 py-3 text-center text-xs text-fg-muted">
        ChainLens · Projet 33 · Explorateur EVM de réseau de test
      </footer>
    </div>
  );
}

export function SearchBar({ initial = "" }: { initial?: string }): JSX.Element {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    setValue(initial);
  }, [initial]);
  return (
    <form action="/search" method="get" role="search" className="flex w-full gap-2">
      <label htmlFor="global-search" className="sr-only">
        Rechercher un bloc, une transaction ou une adresse
      </label>
      <input
        id="global-search"
        name="q"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="N° de bloc, hash de transaction ou adresse 0x…"
        className="field w-full"
        autoComplete="off"
        spellCheck={false}
      />
      <button type="submit" className="btn btn-primary shrink-0">
        Rechercher
      </button>
    </form>
  );
}

export function Card({ title, children, actions }: { title?: string; children: ReactNode; actions?: ReactNode }): JSX.Element {
  return (
    <section className="card">
      {title !== undefined ? (
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-fg-muted">{title}</h2>
          {actions}
        </div>
      ) : null}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }): JSX.Element {
  return (
    <div className="card p-4">
      <div className="label">{label}</div>
      <div className="mt-1 truncate text-2xl font-semibold tabular-nums text-fg">{value}</div>
      {hint !== undefined ? <div className="mt-1 text-xs text-fg-subtle">{hint}</div> : null}
    </div>
  );
}

export function LoadMoreButton({ onClick, loading }: { onClick: () => void; loading: boolean }): JSX.Element {
  return (
    <div className="mt-4 flex justify-center">
      <button type="button" onClick={onClick} disabled={loading} className="btn btn-secondary">
        {loading ? "Chargement…" : "Charger plus"}
      </button>
    </div>
  );
}

export function StatusBadge({ status }: { status: "success" | "reverted" }): JSX.Element {
  const cls =
    status === "success"
      ? "bg-success-soft text-success ring-success-border"
      : "bg-danger-soft text-danger ring-danger-border";
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${cls}`}>
      {status === "success" ? "Succès" : "Revert"}
    </span>
  );
}

export function Loading({ label = "Chargement…" }: { label?: string }): JSX.Element {
  return (
    <div role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-fg-muted">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-border-strong border-t-accent" aria-hidden="true" />
      {label}
    </div>
  );
}

export function ErrorState({ error }: { error: unknown }): JSX.Element {
  const code = error instanceof ApiClientError ? error.code : undefined;
  return (
    <div role="alert" className="rounded-lg border border-danger-border bg-danger-soft p-4 text-sm text-danger">
      <div className="font-medium">Impossible de charger les données</div>
      <div className="mt-1">{errorMessage(error)}</div>
      {code !== undefined ? <div className="mt-1 text-xs opacity-80">code : {code}</div> : null}
    </div>
  );
}

export function Empty({ label = "Aucun résultat." }: { label?: string }): JSX.Element {
  return <div className="py-8 text-center text-sm text-fg-muted">{label}</div>;
}

export function AddressLink({ address, label }: { address: string; label?: string }): JSX.Element {
  return (
    <Link to={`/address/${address}`} className="link mono" title={address}>
      {label ?? address}
    </Link>
  );
}
