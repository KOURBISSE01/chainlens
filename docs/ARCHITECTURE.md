# Architecture technique — Explorateur de blockchain

> Projet 33 — Master DSBD & IA — Sécurité de données et Blockchain
>
> Document de conception. Le schéma appliqué fait foi dans
> [`db/migrations/0001_init.sql`](../db/migrations/0001_init.sql) et le contrat
> d'API dans [`shared/src/api.ts`](../shared/src/api.ts).

## 1. Contexte et objectifs

Construire un **explorateur de blockchain** (type Etherscan simplifié) pour un
**réseau de test EVM** (Anvil/Hardhat local, chainId `31337`, ou Sepolia).
L'explorateur **indexe** la chaîne dans une base relationnelle, expose une **API**
de recherche/filtrage et un **frontend React** avec mise à jour temps réel.

**Cahier des charges (4 fonctionnalités imposées) :**

| # | Fonctionnalité |
|---|---|
| **F1** | Indexation des blocs, transactions et événements de contrats |
| **F2** | Recherche par numéro de bloc, hash de transaction ou adresse |
| **F3** | Affichage des frais, du statut et des confirmations d'une transaction |
| **F4** | Filtrage des événements par contrat + mise à jour de l'index à l'arrivée de nouveaux blocs |

## 2. Périmètre fonctionnel — traçabilité

| Exig. | Fonctionnalité | Module / livrable |
|---|---|---|
| F1 | Indexation blocs / tx / événements | Service `indexer` + tables PostgreSQL |
| F2 | Recherche bloc / hash / adresse | Endpoint `/api/search` + page React |
| F3 | Frais, statut, confirmations | Endpoint `/api/txs/:hash` + page Transaction |
| F4 | Filtre événements par contrat + live | `/api/contracts/:addr/events` + WebSocket + page Événements |

## 3. Exigences non fonctionnelles

- **Idempotence** : ré-indexer un bloc ne crée pas de doublons (upserts + clés uniques).
- **Robustesse aux réorganisations (reorg)** : tampon de `N` confirmations, détection par `parentHash`.
- **Reprise** : redémarrage sans perte via la table `indexer_state`.
- **Performance** : pagination, index SQL sur les colonnes de recherche, cache court (Redis optionnel).
- **Temps réel** : notification des nouveaux blocs/tx/événements via WebSocket.
- **Portabilité** : tout démarre via `docker compose up`.

## 4. Vue d'ensemble

```mermaid
flowchart TD
    chain["Réseau de test EVM<br/>Anvil / Hardhat (31337)<br/>+ contrat ExplorerDemo"]
    indexer["Indexeur (TypeScript)<br/>watchBlocks / getBlockReceipts<br/>parseEventLogs (ABI)<br/>reorg + backfill"]
    db[("PostgreSQL<br/>blocks · transactions · events · contracts · state")]
    api["API REST + WebSocket<br/>search / stats / events"]
    web["Frontend React (Vite)<br/>Dashboard · Bloc · Tx · Adresse · Contrats · Événements"]

    chain -- "JSON-RPC (HTTP + WS)" --> indexer
    indexer -- "SQL (UPSERT)" --> db
    db -- "lecture" --> api
    api -- "HTTPS / WSS" --> web
```

## 5. Choix techniques

| Couche | Technologie | Justification |
|---|---|---|
| Réseau de test | Anvil (Foundry) ou Hardhat node | Démarrage instantané, RPC standard, chainId 31337 |
| Contrat + déploiement | Solidity 0.8.24 + Hardhat/Foundry | Génère des événements à indexer |
| Accès chaîne | `viem` (TypeScript) | API typée, `watchBlocks`, `getBlockReceipts`, `parseEventLogs` |
| Indexeur | Node.js 20 + TypeScript | Même langage que le front, écosystème EVM |
| Base de données | PostgreSQL 16 | Requêtes relationnelles + `JSONB` pour les args d'events |
| Cache (option) | Redis 7 | Cache des stats / throttling |
| API | Fastify (ou NestJS) | Rapide, plugins WS, validation JSON Schema |
| Temps réel | WebSocket (`@fastify/websocket`) | Push des nouveaux blocs / événements |
| Frontend | React 18 + Vite + TypeScript | Demandé par l'énoncé |
| Données front | TanStack Query + React Router | Cache, invalidation sur événement WS |
| UI | Tailwind CSS + shadcn/ui | Rapidité, composants accessibles |
| Conteneurisation | Docker + docker compose | Reproductibilité |

## 6. Réseau de test et contrat d'exemple

Un contrat `ExplorerDemo` sert de source d'événements (création/vente d'articles,
notes) ; un script `seed` génère du trafic pour peupler l'explorateur.

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract ExplorerDemo {
    event ItemCreated(uint256 indexed id, address indexed owner,
                      string name, uint256 price);
    event ItemSold(uint256 indexed id, address indexed buyer, uint256 price);
    event Note(string message);

    uint256 public nextId = 1;
    mapping(uint256 => address) public ownerOf;
    mapping(uint256 => uint256) public priceOf;

    function createItem(string calldata name, uint256 price) external {
        uint256 id = nextId++;
        ownerOf[id] = msg.sender;
        priceOf[id] = price;
        emit ItemCreated(id, msg.sender, name, price);
    }

    function buyItem(uint256 id) external payable {
        require(msg.value == priceOf[id], "bad price");
        address seller = ownerOf[id];
        ownerOf[id] = msg.sender;
        emit ItemSold(id, msg.sender, msg.value);
        (bool ok, ) = seller.call{value: msg.value}("");
        require(ok, "transfer failed");
    }

    function note(string calldata message) external {
        emit Note(message);
    }
}
```

## 7. Indexeur — pipeline

### Boucle principale

1. Lire `last_indexed_block` dans `indexer_state` (reprise) ; sinon `START_BLOCK`.
2. Récupérer `head = eth_blockNumber`.
3. **Backfill** : pour `b` de `last+1` à `head` : `getBlock(b, includeTransactions)` puis `getBlockReceipts(b)`.
4. Pour chaque receipt : statut, `gasUsed`, `effectiveGasPrice`, `logs`. Décoder les logs connus via `parseEventLogs(abi)`.
5. Transaction SQL : upsert `blocks`, `transactions`, `events` ; mettre à jour `indexer_state` ; commit.
6. **Live** : `watchBlocks({ emitMissed: true, onBlock })` pour la suite ; `emitMissed` évite les trous.
7. **Reorg** : si `block.parentHash != hash du bloc b-1` stocké, supprimer tous les blocs `>= b` (cascade) et ré-indexer depuis le point de fourche.
8. Ne marquer « finalisé » qu'après `CONFIRMATIONS` blocs.

### Extrait TypeScript (viem)

```ts
import { createPublicClient, http, parseEventLogs } from "viem";
import { anvil } from "viem/chains";
import { explorerDemoAbi } from "./abi";

const client = createPublicClient({
  chain: anvil,
  transport: http(process.env.RPC_URL),
});

async function indexBlock(n: bigint) {
  const block = await client.getBlock({ blockNumber: n, includeTransactions: true });
  const receipts = await client.getBlockReceipts({ blockNumber: n });

  await db.tx(async (t) => {
    await t.upsertBlock(block);
    for (const rx of receipts) {
      await t.upsertTransaction(rx, block);
      const events = parseEventLogs({ abi: explorerDemoAbi, logs: rx.logs });
      for (const ev of events) await t.upsertEvent(ev, block, rx);
    }
    await t.setStateLastIndexed(n);
  });
}

export function startLive() {
  return client.watchBlocks({
    emitMissed: true,
    includeTransactions: true,
    onBlock: (b) => indexBlock(b.number),
  });
}
```

### Règles frais / statut / confirmations

- **Confirmations** = `head - blockNumber + 1`
- **Frais** = `gasUsed × effectiveGasPrice` (EIP-1559), affichés en ETH et gwei
- **Statut** = `receipt.status` ∈ {`success`, `reverted`}

## 8. Base de données (PostgreSQL)

```sql
CREATE TABLE blocks (
  number          BIGINT PRIMARY KEY,
  hash            CHAR(66) NOT NULL UNIQUE,
  parent_hash     CHAR(66) NOT NULL,
  timestamp       TIMESTAMPTZ NOT NULL,
  miner           CHAR(42),
  gas_used        NUMERIC NOT NULL,
  gas_limit       NUMERIC NOT NULL,
  base_fee_gwei   NUMERIC,
  tx_count        INT NOT NULL DEFAULT 0,
  indexed_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE transactions (
  hash              CHAR(66) PRIMARY KEY,
  block_number      BIGINT NOT NULL REFERENCES blocks(number) ON DELETE CASCADE,
  tx_index          INT NOT NULL,
  from_address      CHAR(42) NOT NULL,
  to_address        CHAR(42),
  value_wei         NUMERIC NOT NULL,
  gas_limit         NUMERIC,
  gas_used          NUMERIC,
  effective_gas_gwei NUMERIC,
  fee_wei           NUMERIC,
  nonce             BIGINT,
  status            TEXT NOT NULL,          -- success | reverted
  contract_created  CHAR(42),
  input             TEXT,
  indexed_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_tx_from  ON transactions(from_address);
CREATE INDEX idx_tx_to    ON transactions(to_address);
CREATE INDEX idx_tx_block ON transactions(block_number);

CREATE TABLE events (
  id              BIGSERIAL PRIMARY KEY,
  block_number    BIGINT NOT NULL REFERENCES blocks(number) ON DELETE CASCADE,
  block_hash      CHAR(66) NOT NULL,
  tx_hash         CHAR(66) NOT NULL,
  log_index       INT NOT NULL,
  address         CHAR(42) NOT NULL,        -- contrat émetteur
  event_name      TEXT NOT NULL,
  signature       TEXT,
  args            JSONB NOT NULL DEFAULT '{}',
  removed         BOOLEAN NOT NULL DEFAULT false,
  UNIQUE (block_hash, tx_hash, log_index)
);
CREATE INDEX idx_ev_contract ON events(address);
CREATE INDEX idx_ev_name     ON events(event_name);
CREATE INDEX idx_ev_block    ON events(block_number);
CREATE INDEX idx_ev_args     ON events USING GIN (args);

CREATE TABLE contracts (
  address      CHAR(42) PRIMARY KEY,
  name         TEXT,
  abi          JSONB,
  verified     BOOLEAN NOT NULL DEFAULT false,
  first_block  BIGINT
);

CREATE TABLE indexer_state (
  id                  INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  chain_id            BIGINT NOT NULL,
  last_indexed_block  BIGINT NOT NULL DEFAULT -1,
  last_finalized_block BIGINT NOT NULL DEFAULT -1,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

## 9. API REST + WebSocket

| Endpoint | Méthode | Rôle |
|---|---|---|
| `/api/health` | GET | État API + dernier bloc indexé |
| `/api/stats` | GET | Nb blocs/tx/contrats, `head`, `finalized` |
| `/api/search?q=` | GET | Détecte bloc (chiffres), hash (0x+64), adresse (0x+40) |
| `/api/blocks` | GET | Liste paginée (`page`, `limit`) |
| `/api/blocks/:number` | GET | Détail bloc + compteur tx |
| `/api/txs/:hash` | GET | Frais, statut, confirmations, logs décodés |
| `/api/address/:addr` | GET | Résumé : nb tx, solde (RPC), contrats |
| `/api/address/:addr/transactions` | GET | Historique paginé |
| `/api/contracts` | GET | Contrats connus (dont ABI) |
| `/api/contracts/:addr/events` | GET | Filtre `eventName`, `fromBlock`, `toBlock` |
| `/ws` | WS | Push : `newBlock`, `newTx`, `newEvent` |

### Détection de recherche

```js
function classify(q) {
  if (/^\d+$/.test(q)) return { type: "block", value: BigInt(q) };
  if (/^0x[0-9a-fA-F]{64}$/.test(q)) return { type: "tx", value: q.toLowerCase() };
  if (/^0x[0-9a-fA-F]{40}$/.test(q)) return { type: "address", value: q.toLowerCase() };
  return { type: "invalid" };
}
```

### Réponse type d'une transaction (F3)

```json
GET /api/txs/0xabc...  ->  200
{
  "hash": "0xabc...", "blockNumber": 42, "status": "success",
  "from": "0x..", "to": "0x..",
  "feeEth": "0.000210", "feeGwei": 210.0,
  "gasUsed": 21000, "effectiveGasPriceGwei": 10.0,
  "confirmations": 18,
  "logs": [ { "eventName": "ItemCreated", "args": { "id": "1" } } ]
}
```

## 10. Frontend React

| Route | Contenu |
|---|---|
| `/` | Dashboard : stats, derniers blocs/tx, indicateur *Live* |
| `/block/:number` | Détail bloc + liste des transactions |
| `/tx/:hash` | Frais, statut (badge), confirmations, logs décodés |
| `/address/:addr` | Résumé + historique des transactions |
| `/contracts` | Contrats indexés |
| `/contracts/:addr` | Événements + filtres (nom, plage de blocs), live |
| `/search` | Résultat de `/api/search` (redirection intelligente) |

**Composants clés :** `SearchBar`, `StatCard`, `BlockTable`, `TxTable`,
`StatusBadge`, `FeeDisplay`, `ConfirmationsCounter`, `EventTable` (filtres), `LiveIndicator`.

### Mise à jour temps réel

```ts
useEffect(() => {
  const ws = new WebSocket(import.meta.env.VITE_WS_URL);
  ws.onmessage = (e) => {
    const { type } = JSON.parse(e.data);
    if (type === "newBlock") queryClient.invalidateQueries(["blocks"]);
    if (type === "newEvent") queryClient.invalidateQueries(["events"]);
  };
  return () => ws.close();
}, []);
```

## 11. Flux détaillés

- **Arrivée d'un bloc** : Anvil émet un bloc → `watchBlocks` déclenche `indexBlock` → upserts + décodage logs → `indexer_state` mis à jour → WS diffuse `newBlock` → le front invalide la liste.
- **Recherche** : l'utilisateur saisit `0x...` → `/api/search` classifie → redirige vers `/tx/:hash`, `/block/:n` ou `/address/:a`.
- **Filtre événements** : contrat + nom d'événement + plage de blocs → `GET /contracts/:addr/events` (SQL filtré sur `address`, `event_name`, `block_number`) → tableau paginé, rafraîchi par WS.

## 12. Arborescence du monorepo

```
projet33-blockchain-explorer/
├── contracts/                 # Hardhat/Foundry
│   ├── src/ExplorerDemo.sol
│   ├── script/deploy.ts
│   └── script/seed.ts
├── indexer/
│   ├── src/index.ts           # boucle + watchBlocks
│   ├── src/decoder.ts         # parseEventLogs, ABIs
│   ├── src/reorg.ts
│   └── src/db.ts              # Prisma/pg
├── api/
│   ├── src/server.ts          # Fastify + routes + ws
│   └── src/routes/{blocks,txs,address,contracts,search}.ts
├── web/                       # React + Vite
│   ├── src/pages/{Dashboard,Block,Tx,Address,Contracts,Events}.tsx
│   ├── src/components/*
│   └── src/lib/{api,query,ws}.ts
├── db/
│   ├── schema.sql
│   └── migrations/
├── docker-compose.yml
├── .env.example
└── README.md
```

## 13. Déploiement (docker compose)

```yaml
services:
  chain:                      # réseau de test local
    image: ghcr.io/foundry-rs/foundry:latest
    entrypoint: ["anvil", "--host", "0.0.0.0", "--chain-id", "31337"]
    ports: ["8545:8545"]

  postgres:
    image: postgres:16
    environment:
      POSTGRES_USER: explorer
      POSTGRES_PASSWORD: explorer
      POSTGRES_DB: explorer
    ports: ["5432:5432"]

  indexer:
    build: ./indexer
    environment:
      RPC_URL: http://chain:8545
      DATABASE_URL: postgres://explorer:explorer@postgres:5432/explorer
      CONFIRMATIONS: "12"
    depends_on: [chain, postgres]

  api:
    build: ./api
    environment:
      RPC_URL: http://chain:8545
      DATABASE_URL: postgres://explorer:explorer@postgres:5432/explorer
    ports: ["4000:4000"]
    depends_on: [postgres, indexer]

  web:
    build: ./web
    ports: ["5173:80"]
    depends_on: [api]
```

## 14. Sécurité

- **Lecture seule** côté explorer : l'API n'expose jamais de clé privée ; les lectures chaîne passent par RPC.
- **Validation** des entrées (`q`, adresses, pagination) via JSON Schema ; limite de page.
- **Injection SQL** évitée par requêtes paramétrées (Prisma/pg).
- **CORS** restreint au domaine du front ; **rate limiting** sur `/api/search`.
- **Aucune donnée sensible** en logs ; variables d'environnement pour secrets.
- **Reorg** : ne pas afficher un bloc comme définitif avant `N` confirmations.

## 15. Tests et critères d'acceptation

- **Unitaires** : classification de recherche, calcul frais/confirmations, décodeur d'événements.
- **Intégration** : indexer un bloc fixture → vérifier `blocks/txs/events` ; test de reorg (suppression + ré-indexation).
- **E2E** (Playwright) : rechercher un hash → page Tx correcte ; filtrer un événement ; nouveau bloc → dashboard mis à jour.

| Exig. | Critère d'acceptation |
|---|---|
| F1 | Après seed, blocs/tx/événements visibles et cohérents avec la chaîne. |
| F2 | Les 3 types de recherche aboutissent à la bonne page ; entrée invalide gérée. |
| F3 | Frais = `gasUsed × effectiveGasPrice` ; statut exact ; confirmations = `head − bloc + 1`. |
| F4 | Filtre par contrat + nom d'événement fonctionnel ; nouvel événement poussé en WS sans rechargement. |

## 16. Plan de réalisation (4 sprints)

1. **Socle** : Anvil + contrat `ExplorerDemo` + déploiement + seed ; schéma PostgreSQL ; `docker compose` minimal.
2. **Indexeur** : backfill + `watchBlocks` + décodage ABI + reorg + reprise ; API core (`/blocks`, `/txs`, `/stats`, `/search`).
3. **Frontend** : dashboard, pages Bloc / Tx / Adresse, recherche, pagination.
4. **Événements + live** : filtres par contrat, WebSocket, indicateur Live, tests E2E, rapport.

## 17. Livrables

- Code source du monorepo + `README` (démarrage en une commande).
- Schéma SQL + migrations.
- Contrat Solidity + scripts de déploiement/seed.
- Rapport d'architecture (ce document) et captures d'écran de l'explorateur.
