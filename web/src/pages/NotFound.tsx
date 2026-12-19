import { Link } from "react-router-dom";

export function NotFoundPage(): JSX.Element {
  return (
    <div className="space-y-3 py-12 text-center">
      <h1 className="text-2xl font-semibold">Page introuvable</h1>
      <p className="text-sm text-slate-500">La route demandée n'existe pas.</p>
      <Link to="/" className="link">
        Retour au tableau de bord
      </Link>
    </div>
  );
}
