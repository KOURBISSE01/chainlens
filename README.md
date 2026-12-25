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

Prérequis : Docker et Node.js 22.9 ou plus.

```bash
npm ci
cp .env.example .env
docker compose up -d chain postgres
npm run db:migrate
```

Ensuite, choisir **une** source de données. Les deux ne se mélangent pas : ce sont deux chaînes différentes.

**A. Données d'exemple**, pour voir le site tout de suite, sans indexeur :

```bash
npm run db:fixtures
```

**B. La vraie chaîne de test** :

```bash
npm run db:reset                   # seulement si les données d'exemple ont été chargées
npm run deploy -w @p33/contracts   # déploie le contrat de démonstration
npm run seed -w @p33/contracts     # crée quelques transactions
npm run indexer:start              # à laisser tourner
```

`db:reset` **efface tout** le contenu de la base. Sans lui, après les données d'exemple, l'indexeur s'arrête avec « le hash de genèse stocké diffère de la chaîne ».

Puis, dans deux autres terminaux :

```bash
npm run api:dev    # API REST + WebSocket sur http://localhost:4000
npm run web:dev    # site sur http://localhost:5173
```

L'API et l'indexeur lisent `.env`. Pour les scripts du contrat, exporter `DATABASE_URL` afin d'enregistrer aussi l'ABI en base.

## Tests et vérifications

```bash
npm run typecheck
npm run test -w @p33/shared
npm run test -w @p33/indexer
npm run test -w @p33/contracts
npm run test -w @p33/api
npm run build -w @p33/web
npm run test -w @p33/e2e
```

Les tests API et E2E n'utilisent jamais la base de développement : ils créent et
réinitialisent `explorer_test` (migrations et fixtures) sur le PostgreSQL local.
Pour viser une autre base, définir `TEST_DATABASE_URL` ; son nom doit finir par
`_test`. Le script `e2e/start-servers.mjs` démarre aussi l'API et le frontend.
