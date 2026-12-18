# ChainLens — Explorateur de blockchain EVM

Explorateur de blockchain type Etherscan pour réseau de test EVM (Projet 33 — Master DSBD & IA).
Il **indexe** les blocs, transactions et événements de contrats dans PostgreSQL, expose une **API REST + WebSocket**, et propose un **frontend React** avec mise à jour en temps réel.

> **Projet académique** (Master DSBD & IA — Sécurité de données et Blockchain) · Équipe de 2 développeurs · Réalisation en 1 semaine.

## Fonctionnalités

- [ ] **F1** — Indexation des blocs, transactions et événements de contrats
- [ ] **F2** — Recherche par numéro de bloc, hash de transaction ou adresse
- [ ] **F3** — Affichage des frais, du statut et des confirmations d'une transaction
- [ ] **F4** — Filtrage des événements par contrat + mise à jour de l'index en direct

## Stack Technique

| Couche | Technologie |
|---|---|
| Réseau de test | Anvil / Foundry (chainId `31337`) |
| Contrat | Solidity `0.8.24` (`ExplorerDemo`) |
| Accès chaîne | `viem` (TypeScript) |
| Indexeur | Node.js 20 + TypeScript |
| Base de données | PostgreSQL 16 |
| API | Fastify + `@fastify/websocket` |
| Frontend | React 18 + Vite + TanStack Query + Tailwind |
| Orchestration | Docker Compose |

## Architecture

```
Réseau de test EVM (Anvil)  ──JSON-RPC──▶  Indexeur (viem)  ──SQL──▶  PostgreSQL
                                                                          │
                                                      API REST + WebSocket ◀┘
                                                               │
                                                        Frontend React
```

Le détail complet de l'architecture, du modèle SQL et des endpoints se trouve dans **[`ARCHITECTURE.md`](./ARCHITECTURE.md)**.
Le plan de travail détaillé pour les 2 développeurs est dans **[`docs/PLAN.md`](./docs/PLAN.md)**.

## Démarrage rapide

```bash
docker compose up -d      # réseau de test + postgres + indexeur + api + web
```
