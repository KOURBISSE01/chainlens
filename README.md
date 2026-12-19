# ChainLens : Explorateur de blockchain EVM

Explorateur de blockchain type Etherscan pour réseau de test EVM (Projet 33, Master DSBD & IA).
Le projet indexe les blocs, transactions et événements de contrats dans PostgreSQL, expose une **API REST + WebSocket**, et propose un **frontend React** avec mise à jour en temps réel.

> **Projet académique** (Master DSBD & IA, Sécurité de données et Blockchain) · Équipe de 2 développeurs · Réalisation en 1 semaine.

## Fonctionnalités

- [x] **F1** : indexation des blocs, transactions et événements de contrats (`indexer/`, schéma SQL, fixtures, contrat `ExplorerDemo`)
- [x] **F2** : recherche par numéro de bloc, hash de transaction ou adresse (`/api/search` + page React `/search`)
- [x] **F3** : affichage des frais, du statut et des confirmations d'une transaction (`/api/transactions/:hash` + page `/tx/:hash`)
- [x] **F4** : filtrage des événements par contrat + mise à jour de l'index en direct (`/api/events`, WebSocket `/ws`, pages `/events` et `/contracts/:address`)

## Stack Technique

| Couche | Technologie |
|---|---|
| Réseau de test | Anvil / Foundry (chainId `31337`) |
| Contrat | Solidity `0.8.24` (`ExplorerDemo`) |
| Accès chaîne | `viem` (TypeScript) |
| Indexeur | Node.js 22 + TypeScript |
| Base de données | PostgreSQL 16 |
| API | Fastify + `@fastify/websocket` + `pg` |
| Frontend | React 18 + Vite + TanStack Query + Tailwind |
| Tests | Vitest + Playwright |
| Orchestration | Docker Compose |

## Architecture

```
Réseau de test EVM (Anvil)  ──JSON-RPC──▶  Indexeur (viem)  ──SQL──▶  PostgreSQL
                                                                          │
                                                      API REST + WebSocket ◀┘
                                                               │
                                                        Frontend React
```

Le détail de l'architecture, du modèle SQL et des endpoints est dans **[`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)** (version LaTeX/PDF : `docs/ARCHITECTURE.tex` / `.pdf`).
Le plan de travail pour les 2 développeurs est dans **[`docs/PLAN.md`](./docs/PLAN.md)**.

## Structure du dépôt

```
contracts/   contrat Solidity, scripts Hardhat (deploy/seed) et tests
indexer/     service d'indexation TypeScript vers PostgreSQL
api/         API REST + WebSocket (Fastify, pg) et tests d'intégration
web/         frontend React (Vite, TanStack Query, Tailwind)
e2e/         tests Playwright (parcours F1-F4, live)
shared/      contrat d'API, types et utilitaires partagés
db/          migrations SQL, fixtures et script de migration
docs/        architecture (Markdown / LaTeX / PDF) et plan de travail
```

## Démarrage rapide

Prérequis : Docker et Node.js 22+.

```bash
npm ci
cp .env.example .env
docker compose up -d chain postgres
npm run db:migrate
npm run db:fixtures
```

Pour lancer l'indexeur, exporter les variables de `.env.example` dans le shell
(le fichier `.env` n'est pas chargé automatiquement par Node.js), puis exécuter
`npm run indexer:start`.

Puis, dans deux terminaux :

```bash
# API REST + WebSocket sur http://localhost:4000
npm run api:dev

# Frontend sur http://localhost:5173
npm run web:dev
```

Pour travailler sur la chaîne réelle plutôt que sur les fixtures :

```bash
npm run deploy -w @p33/contracts   # écrit contracts/deployments/deployments.json et l'ABI dans contract_abis si DATABASE_URL est défini
npm run seed -w @p33/contracts
```

## Tests et vérifications

```bash
npm run typecheck
npm run test -w @p33/shared
npm run test -w @p33/indexer
npm run test -w @p33/contracts
DATABASE_URL=postgres://explorer:explorer@localhost:5432/explorer npm run test -w @p33/api
npm run build -w @p33/web
DATABASE_URL=postgres://explorer:explorer@localhost:5432/explorer npm run test -w @p33/e2e
```

Les tests API et E2E supposent une base migrée et alimentée par les fixtures
(`npm run db:migrate && npm run db:fixtures`). Le script `e2e/start-servers.mjs`
applique les migrations, recharge les fixtures et démarre l'API et le frontend
automatiquement.
