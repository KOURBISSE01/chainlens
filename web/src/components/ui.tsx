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
  const dot = { good: "bg-emerald-500", wait: "bg-amber-400", bad: "bg-rose-500" }[tone];
  return (
    <span
      data-testid="live-indicator"
      data-state={live.state}
      className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700"
    >
      <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />
      {label}
      {live.indexedHead !== null ? <span className="text-slate-400">· #{live.indexedHead}</span> : null}
    </span>
  );
}

export function Layout({ children }: { children: ReactNode }): JSX.Element {
  const navClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-md px-3 py-1.5 text-sm font-medium transition ${
      isActive ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
    }`;
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-3">
          <Link to="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <span className="grid h-7 w-7 place-items-center rounded-md bg-slate-900 text-xs font-bold text-white">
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
      <footer className="border-t border-slate-200 bg-white px-4 py-3 text-center text-xs text-slate-500">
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
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
        autoComplete="off"
        spellCheck={false}
      />
      <button
        type="submit"
        className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
      >
        Rechercher
      </button>
    </form>
  );
}

export function Card({ title, children, actions }: { title?: string; children: ReactNode; actions?: ReactNode }): JSX.Element {
  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      {title !== undefined ? (
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{title}</h2>
          {actions}
        </div>
      ) : null}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }): JSX.Element {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 truncate text-2xl font-semibold tabular-nums">{value}</div>
      {hint !== undefined ? <div className="mt-1 text-xs text-slate-500">{hint}</div> : null}
    </div>
  );
}

export function StatusBadge({ status }: { status: "success" | "reverted" }): JSX.Element {
  const cls =
    status === "success"
      ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
      : "bg-rose-50 text-rose-700 ring-rose-200";
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${cls}`}>
      {status === "success" ? "Succès" : "Revert"}
    </span>
  );
}

export function Loading({ label = "Chargement…" }: { label?: string }): JSX.Element {
  return (
    <div role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700" aria-hidden="true" />
      {label}
    </div>
  );
}

export function ErrorState({ error }: { error: unknown }): JSX.Element {
  const code = error instanceof ApiClientError ? error.code : undefined;
  return (
    <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
      <div className="font-medium">Impossible de charger les données</div>
      <div className="mt-1">{errorMessage(error)}</div>
      {code !== undefined ? <div className="mt-1 text-xs text-rose-600">code : {code}</div> : null}
    </div>
  );
}

export function Empty({ label = "Aucun résultat." }: { label?: string }): JSX.Element {
  return <div className="py-8 text-center text-sm text-slate-500">{label}</div>;
}

export function AddressLink({ address, label }: { address: string; label?: string }): JSX.Element {
  return (
    <Link to={`/address/${address}`} className="link mono" title={address}>
      {label ?? address}
    </Link>
  );
}
