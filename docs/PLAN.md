# Plan de travail — ChainLens (2 personnes, 1 semaine)

> Projet 33 — Explorateur de blockchain EVM (Master DSBD & IA).
> Référence fonctionnelle : [`ARCHITECTURE.md`](./ARCHITECTURE.md).

## 1. Répartition et Évitement des Conflits

Les deux développeurs (**Dev A** et **Dev B**) travaillent sur des modules techniques profonds distincts pour éviter tout conflit de merge :

| Développeur | Périmètre technique principal | Fichiers / Dossiers dédiés |
|---|---|---|
| **Dev A** | Base de données, Indexeur, Client RPC & Moteur de Reorg | `db/`, `indexer/`, `docker-compose.yml` |
| **Dev B** | Contrats, API REST / WebSocket, Frontend React & E2E | `contracts/`, `api/`, `web/`, `e2e/` |

Contrat d'interface partagé : `shared/` (types de données et utilitaires communs). Toute modification de `shared/` fait l'objet d'une validation conjointe en début de session.

---

## 2. Planning d'exécution sur 7 Jours

| Jour | Tâches Dev A (Data & Indexer) | Tâches Dev B (API, Front & Contrat) |
|---|---|---|
| **Jour 1** | Schéma SQL v1 (`db/migrations/0001_init.sql`) & configuration Docker Postgres. | Contrat Solidity `ExplorerDemo.sol`, déploiement & script de seed (`contracts/`). |
| **Jour 2** | Client RPC Viem (`indexer/src/rpc.ts`) & ingestion transactionnelle (`indexer/src/ingest.ts`). | Contrat d'API partagé (`shared/src/api.ts`) & serveur Fastify (`api/src/server.ts`). |
| **Jour 3** | Boucle d'indexation (`indexer/src/loop.ts`) & gestion des réorgs (`indexer/src/reorg.ts`). | API routes (blocs, txs, adresses, search, événements) & Fastify WebSocket. |
| **Jour 4** | Tests d'intégration de l'indexeur (rejeu, reorg simulé avec Anvil). | Setup Vite + React 18 + Tailwind + TanStack Query (`web/`), client API typé. |
| **Jour 5** | Tests de robustesse et performance (concurrence, backfill). | Vues Front (Dashboard, Bloc, Tx, Adresse, Filtre d'événements). |
| **Jour 6** | Validation croisée backend + indexation en direct. | Tests E2E Playwright et vérification de la démo en direct. |
| **Jour 7** | Rédaction technique & validation des scripts de démo. | Compilation LaTeX (`docs/ARCHITECTURE.pdf`) et préparation de la soutenance. |

---

## 3. Décisions Techniques

- **Monorepo** : Workspaces npm, TypeScript strict.
- **Base de données** : PostgreSQL 16 avec SQL brut (pas d'ORM).
- **Entiers & Précision** : `NUMERIC(78,0)` en base, `bigint` en TS, chaînes décimales en JSON.
- **Gestion des Reorgs** : Stockage exclusif de la chaîne canonique (suppression du suffixe invalidé).
- **Rapport** : `docs/ARCHITECTURE.tex` compilé en PDF pour le rendu final aux professeurs.
