import { Link } from "react-router-dom";
import { EventTable } from "../components/EventTable";

export function EventsPage(): JSX.Element {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Événements</h1>
      <p className="text-sm text-slate-600">
        Tous les logs indexés, du plus récent au plus ancien. Filtrez par plage de blocs, ou ouvrez un
        contrat depuis <Link to="/contracts" className="link">la liste des contrats</Link> pour filtrer
        sur son adresse.
      </p>
      <EventTable />
    </div>
  );
}
