# ChainLens : Explorateur de blockchain EVM

Explorateur de blockchain type Etherscan pour réseau de test EVM (Projet 33, Master DSBD & IA).
L'objectif est d'indexer les blocs, transactions et événements de contrats dans PostgreSQL, d'exposer une **API REST + WebSocket**, et de proposer un **frontend React** avec mise à jour en temps réel.

> **Projet académique** (Master DSBD & IA, Sécurité de données et Blockchain) · Équipe de 2 développeurs · Réalisation en 1 semaine.
>
> **État actuel** : socle en place (schéma SQL, contrat `ExplorerDemo`, types partagés) et indexeur backend opérationnel (synchronisation, reorg, finalité, import ABI). L'API et le frontend restent à implémenter.

## Fonctionnalités

- [ ] **F1** : Indexation des blocs, transactions et événements de contrats
- [ ] **F2** : Recherche par numéro de bloc, hash de transaction ou adresse
- [ ] **F3** : Affichage des frais, du statut et des confirmations d'une transaction
- [ ] **F4** : Filtrage des événements par contrat + mise à jour de l'index en direct

## Stack Technique

| Couche | Technologie |
|---|---|
| Réseau de test | Anvil / Foundry (chainId `31337`) |
| Contrat | Solidity `0.8.24` (`ExplorerDemo`) |
| Accès chaîne | `viem` (TypeScript) |
| Indexeur | Node.js 22 + TypeScript |
| Base de données | PostgreSQL 16 |
| API | Fastify + `@fastify/websocket` |
| Frontend | React 18 + Vite + TanStack Query + Tailwind |
| Orchestration | Docker Compose |

## Architecture

Architecture cible :

```
Réseau de test EVM (Anvil)  ──JSON-RPC──▶  Indexeur (viem)  ──SQL──▶  PostgreSQL
                                                                          │
                                                      API REST + WebSocket ◀┘
                                                               │
                                                        Frontend React
```

Le détail de l'architecture cible, du modèle SQL et des endpoints prévus est dans **[`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)**.
Le plan de travail détaillé pour les 2 développeurs est dans **[`docs/PLAN.md`](./docs/PLAN.md)**.

## Structure du dépôt

```
contracts/   contrat Solidity, scripts Hardhat et tests
db/          migrations SQL, fixtures et script de migration
docs/        architecture (Markdown / LaTeX / PDF) et plan de travail
indexer/     service d'indexation TypeScript vers PostgreSQL
shared/      types et utilitaires partagés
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
`npm run indexer:start`. L'API et le frontend ne sont pas encore disponibles.
