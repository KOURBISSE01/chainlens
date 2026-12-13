# Projet 33 — Explorateur de blockchain pour un réseau de test

Explorateur de blockchain (type Etherscan simplifié) pour un réseau de test EVM.
Il **indexe** les blocs, transactions et événements de contrats dans PostgreSQL,
expose une **API REST + WebSocket** et un **frontend React** avec mise à jour en temps réel.

> Master DSBD & IA — Sécurité de données et Blockchain.

## Fonctionnalités

- [ ] **F1** — Indexation des blocs, transactions et événements de contrats
- [ ] **F2** — Recherche par numéro de bloc, hash de transaction ou adresse
- [ ] **F3** — Affichage des frais, du statut et des confirmations d'une transaction
- [ ] **F4** — Filtrage des événements par contrat + mise à jour de l'index en direct

## Stack

| Couche | Technologie |
|---|---|
| Réseau de test | Anvil / Hardhat (chainId `31337`) |
| Contrat | Solidity `0.8.24` (`ExplorerDemo`) |
| Accès chaîne | `viem` (TypeScript) |
| Indexeur | Node.js 20 + TypeScript |
| Base de données | PostgreSQL 16 |
| API | Fastify + `@fastify/websocket` |
| Frontend | React 18 + Vite + TanStack Query + Tailwind |
| Déploiement | Docker + docker compose |

## Architecture

Le schéma complet, le modèle de données SQL, les endpoints, les extraits de code
et le plan de réalisation sont dans **[`ARCHITECTURE.md`](./ARCHITECTURE.md)**
(version PDF : [`ARCHITECTURE.pdf`](./ARCHITECTURE.pdf)).
La répartition du travail entre les deux membres de l'équipe est dans
**[`docs/PLAN.md`](./docs/PLAN.md)**.

```
Réseau de test EVM  ──JSON-RPC──▶  Indexeur (viem)  ──SQL──▶  PostgreSQL
                                                                  │
                                              API REST + WebSocket ◀┘
                                                       │
                                                Frontend React
```

## Structure prévue du monorepo

```
projet33-blockchain-explorer/
├── contracts/     # Solidity + scripts de déploiement/seed
├── indexer/       # service d'indexation (viem)
├── api/           # API REST + WebSocket (Fastify)
├── web/           # frontend React (Vite)
├── db/            # schéma SQL + migrations
├── docker-compose.yml
└── README.md
```

## Démarrage (à venir avec l'implémentation)

```bash
docker compose up -d      # réseau de test + postgres + indexeur + api + web
```

## Statut

Phase **architecture** terminée. L'implémentation sera ajoutée dans les dossiers
`contracts/`, `indexer/`, `api/` et `web/`.

## Auteur

Aymane KOURBISSE — Master DSBD & IA
