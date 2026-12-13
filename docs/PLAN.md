# Plan de travail — 2 personnes

> Projet 33 — Explorateur de blockchain EVM. Référence fonctionnelle :
> [`ARCHITECTURE.md`](../ARCHITECTURE.md) (§7 indexeur, §8 schéma, §9 API, §10 front).
> Ce document ne décrit que **qui fait quoi, dans quel ordre, avec quel critère d'arrêt**.

## 1. État du dépôt

Aucune implémentation. Présents : `README.md`, `ARCHITECTURE.{md,tex,pdf}`,
`.env.example`, `.gitignore`. Tout le reste est à créer.

Outillage validé sur le poste : Node 20.16, npm 10.8, Docker 29 + compose v5.
Absents : `anvil` (utiliser l'image Foundry via compose), `pnpm` (utiliser les
workspaces npm), `psql` (utiliser `docker compose exec postgres psql`).

## 2. Répartition

| | **A — Chaîne & données** | **B — Interface & démonstration** |
|---|---|---|
| Périmètre | `db/`, `indexer/`, `api/`, `docker-compose.yml` | `contracts/`, `web/`, `e2e/`, `docs/DEMO.md` |
| Raison | L'indexeur et l'API partagent le schéma et les sémantiques d'erreur : un seul propriétaire évite les allers-retours | Le front ne dépend que du contrat d'API figé en S0, donc peut démarrer sans attendre l'indexeur |

Le découpage par dossier est strict : personne ne modifie le dossier de l'autre
sans PR et revue. Les deux relisent la PR de l'autre (obligatoire, 2 personnes).

## 3. Sprint 0 — à faire ensemble (2 jours)

Aucun code métier. Objectif : supprimer toute ambiguïté avant de paralléliser.

| # | Tâche | Propriétaire | Critère d'arrêt |
|---|---|---|---|
| S0.1 | Corriger les défauts de conception relevés dans `ARCHITECTURE.md` : snippet `startLive()` sans contrôle de `parentHash`, `last_finalized_block` jamais avancé, `CHAR(66)/CHAR(42)` → `TEXT` + minuscules à l'écriture, args de build Vite absents du compose, `invalidateQueries` v5 | A | Le doc ne contredit plus le code à écrire |
| S0.2 | Décocher `[x] F1..F4` du `README.md` (rien n'est livré) | B | Checkboxes à `[ ]` |
| S0.3 | `package.json` racine + workspaces `shared`, `indexer`, `api`, `web` ; `tsconfig` base ; `.editorconfig` | A | `npm install` à la racine passe |
| S0.4 | `db/schema.sql` v1 (voir §4) + `db/migrations/0001_init.sql` | A | `docker compose up postgres` puis `psql -f` passe sans erreur |
| S0.5 | `shared/src/api.ts` : types de réponse + codes d'erreur figés (§5) | A rédige, B relit | B peut coder le front contre ces types |
| S0.6 | `docker-compose.yml` : anvil (image Foundry épinglée), postgres 16 (healthcheck), volumes | A | `docker compose up -d chain postgres` puis `eth_chainId` = 0x7a69 |
| S0.7 | Contrat `ExplorerDemo.sol` + `deploy.ts` + `seed.ts` (transactions variées, dont un revert) | B | `seed` produit ≥ 30 blocs, ≥ 1 revert, ≥ 3 types d'events |
| S0.8 | `db/fixtures.sql` : dump d'un run de seed, pour que B développe le front sans indexeur | B (avec A) | `psql -f fixtures.sql` donne des données affichables |

## 4. Décisions techniques figées (S0)

- **Monorepo** : workspaces npm, pas de pnpm/turbo. TypeScript strict partout.
- **DB** : PostgreSQL 16, SQL brut + `node-postgres` (`pg`). Pas de Prisma : le
  schéma est déjà du SQL, une couche ORM n'apporte rien ici.
- **Entiers** : `NUMERIC(78,0)` en base, `bigint` en TS, **chaînes décimales en JSON**.
  Jamais de `number` pour wei.
- **Hash/adresse** : `TEXT`, stockés en minuscules ; affichage checksummed côté front
  via `viem` (`getAddress`). Recherche insensible à la casse par normalisation à l'entrée.
- **Pas de WebSocket en v1** : le front poll `GET /api/status` toutes les 3 s et
  invalide les requêtes concernées. Le WS est un ajout, pas un prérequis.
- **Un seul writer** : l'indexeur prend un verrou consultatif PostgreSQL
  (`pg_try_advisory_lock`) au démarrage.
- **Receipts** : `eth_getBlockReceipts` si `eth_getBlockReceipts` répond, sinon
  repli sur les receipts unitaires avec concurrence bornée (5).

Tables v1 : `chain_state` (singleton), `blocks`, `transactions`, `logs`,
`contract_abis`. Colonnes et contraintes : `ARCHITECTURE.md` §8, corrigé par S0.1.

## 5. Contrat d'API (gelé en S0, toute évolution = PR sur `shared/src/api.ts`)

| Route | Réponse | Erreurs |
|---|---|---|
| `GET /api/status` | `{chainId, name, coverage:{from,to}, indexedHead, observedHead, lag, lastSyncAt, finalized}` | 503 si DB indisponible |
| `GET /api/search?q=` | `{kind: "block"\|"transaction"\|"address", target}` — le front redirige | 400 `INVALID_INPUT` |
| `GET /api/blocks?cursor=&limit=` | `{items: Block[], nextCursor}` | 400 `INVALID_CURSOR` |
| `GET /api/blocks/:number` | `Block` | 400 `INVALID_NUMBER`, 404 `NOT_FOUND`, 416 `OUTSIDE_COVERAGE` |
| `GET /api/blocks/:number/transactions?cursor=` | `{items: TxSummary[], nextCursor}` | idem |
| `GET /api/transactions/:hash` | `TxDetail` (frais, statut, confirmations, logs bruts) | 400 `INVALID_HASH`, 404, 416 |
| `GET /api/addresses/:address/transactions?cursor=` | `{items: TxSummary[], nextCursor}` | 400 `INVALID_ADDRESS` |
| `GET /api/events?address=&fromBlock=&toBlock=&cursor=` | `{items: Log[], nextCursor}` | 400 `INVALID_RANGE` |

Règles non négociables, côté A comme côté B :

- `404` = inconnu ; `416` = hors couverture indexée ; `400` = entrée invalide.
  Le front doit distinguer les trois (trois états vides différents).
- Toute réponse de liste porte `chainAnchor` (hash du tip indexé) ; si le curseur
  ne correspond plus, `409 REFRESH_REQUIRED` et le front recharge page 1.
- Frais : `feeWei = gasUsed × effectiveGasPriceWei`, plus `blobFeeWei` si présent.
  Confirmations = `observedHead − blockNumber + 1`.

## 6. Sprints parallèles

### A — backend

| # | Tâche | Dépend de | Critère d'arrêt |
|---|---|---|---|
| A1 | `indexer/src/rpc.ts` : client viem, timeouts, retries bornés, détection `getBlockReceipts` | S0.6 | Test unitaire sur réponses mockées |
| A2 | `indexer/src/ingest.ts` : ingestion d'un bloc en **une** transaction SQL (bloc + tx + logs + checkpoint) | S0.4, A1 | Test d'intégration : 1 bloc fixture → lignes exactes ; rejeu → zéro doublon |
| A3 | `indexer/src/loop.ts` : backfill → polling → persistance `chain_state` | A2 | Reprise après `kill -9` sans trou ni doublon |
| A4 | `indexer/src/reorg.ts` : comparaison de hash, remontée jusqu'à l'ancêtre commun, suppression + ré-ingestion | A3 | Scénario Anvil `anvil_snapshot`/`revert` + suffixe alternatif → index canonique |
| A5 | `api/src/server.ts` + routes `/status`, `/blocks`, `/transactions` | S0.5, S0.4 | Chaque route testée contre `fixtures.sql` |
| A6 | Routes `/addresses/:a/transactions`, `/events` (filtres bornés), pagination par curseur | A5 | Pagination stable sous insertion concurrente |
| A7 | `api/src/errors.ts` : mapping codes stables, validation JSON Schema, rate limit `/api/search` | A5 | Tests des 3 familles d'erreur |
| A8 | `api/src/search.ts` : classification bloc/tx/adresse (bloc par hash inclus, cf. S0.1) | A5 | Tests unitaires des cas limites |

### B — interface et démonstration

| # | Tâche | Dépend de | Critère d'arrêt |
|---|---|---|---|
| B1 | `web/` Vite + React 18 + Router + TanStack Query v5 + Tailwind ; layout, `NetworkBadge`, `SearchBar` | S0.5 | `npm run dev` sert une page avec recherche |
| B2 | `web/src/lib/api.ts` : client typé depuis `shared/src/api.ts`, gestion des 3 états vides | B1, S0.8 | Fonctionne contre `fixtures.sql` sans API |
| B3 | Pages Dashboard + Bloc + Tx (frais, statut, confirmations, logs bruts) | B2 | Les 3 pages rendent les données fixture |
| B4 | Page Adresse + page Événements (filtre contrat + plage de blocs) | B3 | Filtres appliqués côté API, pas côté client |
| B5 | États : chargement, vide, invalide, hors couverture, erreur API ; focus visible, tables responsives, hash copiable | B3 | Navigation clavier complète, contraste AA |
| B6 | `e2e/` Playwright : recherche → page Tx ; filtre event ; revert affiché en échec | B4, A6 | 3 scénarios verts contre la stack compose |
| B7 | `docs/DEMO.md` : les 10 étapes de `ARCHITECTURE.md` §15, commandes exactes | A4, B6 | Un tiers rejoue la démo sans aide |

### Flux de dépendances

```mermaid
flowchart LR
    S0["Sprint 0<br/>schéma + contrat d'API"] --> A2
    S0 --> A1
    A1 --> A2 --> A3 --> A4
    S0 --> B1 --> B2 --> B3 --> B4 --> B5
    A5 --> B3
    A6 --> B6
    A4 --> B7
    B6 --> B7
```

Chemin critique : `S0.4 → A2 → A3 → A4` (l'indexeur). B ne l'attend jamais :
`S0.8` (fixtures) lui donne des données réelles dès le premier jour.

## 7. Conventions

- Branches : `feat/a-indexer-reorg`, `feat/b-tx-page`. Une PR = une tâche du tableau.
- PR : ≤ 400 lignes hors généré ; description = critère d'arrêt + commande de vérif.
- Commits : `feat:`, `fix:`, `test:`, `docs:`, `chore:`.
- CI (`.github/workflows/ci.yml`, à créer par A) : `tsc --noEmit`, tests unitaires,
  puis intégration avec un service Postgres. Vert obligatoire avant merge.
- Tests : tout calcul monétaire, tout décodage, toute pagination et **tout chemin de
  reorg** a un test. Le reste n'en a pas besoin.
- `main` toujours démarrable : `docker compose up` après chaque merge.

## 8. Jalons

| Jalon | Contenu | Date cible |
|---|---|---|
| J1 | S0 terminé, `main` avec schéma + compose + seed | fin semaine 1 |
| J2 | Indexeur fiable (A1–A3) + Dashboard/Bloc/Tx (B1–B3) | fin semaine 2 |
| J3 | Reorg (A4) + Adresse/Événements (B4–B5) + E2E (B6) | fin semaine 3 |
| J4 | Démo rejouable, rapport, mesures (A7–A8, B7) | fin semaine 4 |

## 9. Risques

| Risque | Parade |
|---|---|
| Anvil éphémère : un restart change la chaîne, l'indexeur reprend sur un historique différent | `chain_state.genesis_hash` vérifié au démarrage ; si différent → refus explicite, pas de reprise silencieuse |
| Dérive du contrat d'API entre A et B | `shared/src/api.ts` seul point de vérité, relu par les deux en S0 |
| Reorg non testable sans scénario contrôlé | `anvil_snapshot` / `anvil_revert` + script `scripts/reorg-demo.sh` (B, avec A) |
| A et B se bloquent mutuellement sur l'intégration | `db/fixtures.sql` et `npm run dev:mock` côté B ; A n'a besoin que de la DB |
| Sur-ingénierie (WS, Redis, ORM) | v1 sans WS, sans Redis, sans ORM — cf. §4 |
