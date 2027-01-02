# ChainLens : Explorateur de blockchain EVM

Explorateur de blockchain type Etherscan pour réseau de test EVM (Projet 33, Master DSBD & IA).
Le projet indexe les blocs, transactions et événements de contrats dans PostgreSQL, expose une **API REST + WebSocket**, et propose un **frontend React** avec mise à jour en temps réel.

> **Projet académique** (Master DSBD & IA, Sécurité de données et Blockchain) · Équipe de 2 développeurs · Réalisation en 1 semaine.

## Fonctionnalités

- [x] **F1** : indexation des blocs, transactions et logs bruts sur Anvil, reprise et réorganisations de chaîne
- [x] **F2** : recherche par numéro de bloc, hash de transaction ou adresse (`/api/search` + page React `/search`)
- [x] **F3** : affichage des frais, du statut et des confirmations d'une transaction (`/api/transactions/:hash` + page `/tx/:hash`)
- [x] **F4** : filtrage des événements par contrat + mise à jour de l'index en direct (`/api/events`, WebSocket `/ws`, pages `/events` et `/contracts/:address`)

## Stack Technique

| Couche | Technologie |
|---|---|
| Réseau de test | Anvil / Hardhat (chainId `31337`) |
| Contrat | Solidity `0.8.24` (`ExplorerDemo`) |
| Accès chaîne | `viem` (TypeScript) |
| Indexeur | Node.js 22+ + TypeScript |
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
indexer/     synchronisation Anvil → PostgreSQL, reprise, finalité et tests d’intégration
api/         API REST + WebSocket (Fastify, pg) et tests d'intégration
web/         frontend React (Vite, TanStack Query, Tailwind)
e2e/         tests Playwright (parcours F1-F4, live)
shared/      contrat d'API, types et utilitaires partagés
db/          migrations SQL, fixtures et script de migration
docs/        architecture (Markdown / LaTeX / PDF) et plan de travail
```

## Démarrage rapide

Prérequis : Node.js 22 et Docker Compose (ou Anvil et PostgreSQL locaux), sous Windows, macOS ou Linux. Utiliser une base vide dédiée à la démo, **sans fixtures**.

```bash
npm ci
docker compose up -d --wait chain postgres
npm run demo
```

La démo applique les migrations, contrôle la chaîne, déploie `ExplorerDemo`, enregistre son ABI, génère des transactions (dont deux échecs minés), rattrape la tête puis lance l'indexeur, l'API et le frontend. Ouvrir http://localhost:5173 et vérifier le réseau dans http://localhost:4000/api/status. Pour préparer les données sans lancer les trois services, utiliser `npm run demo -- --once`.

Pour voir arriver des événements, ouvrir `/events` puis lancer `npm run seed -w @p33/contracts` dans un autre terminal. Sur la page d’une transaction, les confirmations suivent les nouveaux blocs, même vides. `Ctrl+C` arrête les services applicatifs ; pour reprendre **sans redéployer**, lancer `npm run indexer`, `npm run api:dev` et `npm run web:dev` séparément.

### Configuration et reprise

Les valeurs par défaut correspondent à Compose. Pour les modifier, copier `.env.example` en `.env` et l’adapter : les scripts et les services le lisent, sauf `deploy` et `seed` lancés seuls, qui utilisent les variables du shell. Une variable déjà définie dans le shell reste prioritaire. `npm run indexer:once` rattrape la tête puis affiche le nombre de blocs écrits et la durée. Le mode continu interroge Anvil toutes les `POLL_INTERVAL_MS` et reprend au dernier bloc validé après une interruption RPC. Le fournisseur doit prendre en charge `eth_getBlockReceipts`.

`START_BLOCK` fixe la couverture initiale ; `CONFIRMATIONS` fixe la profondeur de finalité, pas le retard d'affichage. Un seul indexeur par base (`INDEXER_LOCK_ID`). La reprise refuse une autre chaîne, un autre genesis ou une couverture différente. Si Anvil est recréé, utiliser une nouvelle base ou restaurer la chaîne d'origine. **`npm run db:reset` efface tout le schéma public de la base ciblée.**

## Tests et vérifications

Les tests API et navigateur recréent à chaque exécution une **base distincte** (`explorer_test`, ou `TEST_DATABASE_URL`, suffixe `_test` obligatoire) : la base de la démo n’est jamais modifiée. Les tests de l'indexeur utilisent des schémas temporaires et lancent leurs propres instances `anvil` (Foundry dans le `PATH` ou `ANVIL_BIN`). Les tests navigateur nécessitent Chromium et les ports 4000 et 4173 libres.

```bash
npm run typecheck
npm run test -w @p33/shared
npm run test -w @p33/contracts
npm run test -w @p33/indexer
npm run test -w @p33/api
npm run test -w @p33/web
npm run build -w @p33/web
npx playwright install chromium
npm run test -w @p33/e2e
```

`db:fixtures` applique les migrations puis recharge 40 blocs simulés. Le chargement refuse une base déjà indexée. Ne pas démarrer l'indexeur sur les fixtures. Les tests Playwright vérifient les changements en base jusqu’au navigateur ; la CI exerce séparément le déploiement et le rattrapage sur Anvil.
