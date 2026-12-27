# Architecture technique : ChainLens, explorateur de blockchain EVM

> Projet 33 · Master DSBD & IA · Sécurité de données et Blockchain
>
> Le schéma appliqué fait foi dans [`db/migrations/0001_init.sql`](../db/migrations/0001_init.sql)
> et le contrat d'API dans [`shared/src/api.ts`](../shared/src/api.ts).

## 1. Contexte et objectifs

Construire un **explorateur de blockchain** (type Etherscan simplifié) pour un
**réseau de test EVM** (Anvil/Hardhat local, chainId `31337`).
L'explorateur **indexe** la chaîne dans une base relationnelle, expose une **API**
de recherche/filtrage et un **frontend React** avec mise à jour temps réel.

**Cahier des charges (4 fonctionnalités imposées) :**

| # | Fonctionnalité |
|---|---|
| **F1** | Indexation des blocs, transactions et événements de contrats |
| **F2** | Recherche par numéro de bloc, hash de transaction ou adresse |
| **F3** | Affichage des frais, du statut et des confirmations d'une transaction |
| **F4** | Filtrage des événements par contrat + mise à jour de l'index à l'arrivée de nouveaux blocs |

## 2. Périmètre fonctionnel : traçabilité

| Exig. | Fonctionnalité | Module / livrable |
|---|---|---|
| F1 | Indexation blocs / tx / logs | Service `indexer` + tables `blocks`, `transactions`, `logs` |
| F2 | Recherche bloc / hash / adresse | `GET /api/search` + page React `/search` |
| F3 | Frais, statut, confirmations | `GET /api/transactions/:hash` + page React `/tx/:hash` |
| F4 | Filtre événements par contrat + live | `GET /api/events` + WebSocket `/ws` + pages `/events`, `/contracts/:address` |

## 3. Exigences non fonctionnelles

- **Idempotence** : reprise au dernier bloc validé, verrou de session et clés uniques.
- **Robustesse aux réorganisations (reorg)** : tampon de `N` confirmations, détection par `parentHash`, stockage de la seule chaîne canonique.
- **Reprise** : redémarrage sans perte via la table `chain_state` (singleton).
- **Performance** : pagination par curseur, index SQL sur les colonnes de recherche.
- **Temps réel** : notification des nouveaux blocs/tx/logs via WebSocket.
- **Portabilité** : base et réseau de test fournis par `docker compose`.

## 4. Vue d'ensemble

```mermaid
flowchart TD
    chain["Réseau de test EVM<br/>Anvil / Hardhat (31337)<br/>+ contrat ExplorerDemo"]
    indexer["Indexeur (TypeScript)<br/>rattrapage et suivi HTTP<br/>reorg + reprise"]
    db[("PostgreSQL<br/>blocks · transactions · logs<br/>contract_abis · chain_state")]
    api["API REST + WebSocket (Fastify)<br/>/api/status · /api/blocks · /api/transactions<br/>/api/addresses · /api/events · /api/contracts<br/>/api/search · /ws"]
    web["Frontend React (Vite)<br/>Tableau de bord · Bloc · Transaction<br/>Adresse · Événements · Contrats · Recherche"]

    chain -- "JSON-RPC (HTTP)" --> indexer
    indexer -- "SQL (transaction)" --> db
    db -- "lecture" --> api
    api -- "HTTPS / WSS" --> web
```

## 5. Choix techniques

| Couche | Technologie | Justification |
|---|---|---|
| Réseau de test | Anvil (Foundry) ou Hardhat node | Démarrage instantané, RPC standard, chainId 31337 |
| Contrat + déploiement | Solidity 0.8.24 + Hardhat | Génère des événements à indexer ; script `deploy` |
| Accès chaîne | `viem` (TypeScript) | API typée, `getBlock`, `getBlockReceipts` |
| Indexeur | Node.js 22+ + TypeScript | Même langage que le front, écosystème EVM |
| Base de données | PostgreSQL 16 | Requêtes relationnelles, `NUMERIC(78,0)` exact |
| API | Fastify + `@fastify/websocket` + `pg` | Rapide, plugins WS, requêtes paramétrées |
| Temps réel | WebSocket (`/ws`) | Push des nouveaux blocs / transactions / événements |
| Frontend | React 18 + Vite + TypeScript | Demandé par l'énoncé |
| Données front | TanStack Query + React Router | Cache, invalidation sur événement WS |
| UI | Tailwind CSS | Rapidité, composants accessibles |
| Conteneurisation | Docker + docker compose | Reproductibilité |
| Tests | Vitest (API, shared) + Playwright (E2E) | Unitaires, intégration, navigateur |

## 6. Réseau de test et contrat d'exemple

Le contrat `ExplorerDemo` (`contracts/src/ExplorerDemo.sol`) sert de source
d'événements (création/vente d'articles, notes) et d'un revert volontaire :

- `ItemCreated(uint256 indexed id, address indexed owner, string name, uint256 price)`
- `ItemSold(uint256 indexed id, address indexed buyer, uint256 price)`
- `Note(string message)`
- `createItem(string name, uint256 price)`, `buyItem(uint256 id)` (payable),
  `note(string message)`, `fail(string reason)` (revert volontaire).

Le script `contracts/script/deploy.ts` déploie le contrat, écrit
`contracts/deployments/deployments.json` (adresse, bloc, chaîne, ABI) et, si
`DATABASE_URL` est défini, enregistre l'ABI dans `contract_abis` (upsert
idempotent). Le script `contracts/script/seed.ts` génère du trafic : créations,
ventes, notes, transactions en échec et transferts simples.

## 7. Indexeur : pipeline (Dev A)

### Boucle principale

1. Prendre `pg_try_advisory_lock` sur la connexion dédiée. Vérifier `CHAIN_ID`, genesis et `START_BLOCK` avant de reprendre `chain_state`. Une base de fixtures ne peut pas servir de point de départ.
2. Lire le dernier bloc par JSON-RPC HTTP, y compris quand sa hauteur ne change pas. Comparer les hash en remontant depuis le minimum des deux têtes jusqu’au dernier ancêtre commun.
3. Si nécessaire, supprimer le suffixe divergent (cascade transactions et logs) et reculer le curseur dans la même transaction. Si toute la plage est remplacée, relire le prédécesseur de `START_BLOCK`.
4. Pour chaque bloc manquant, vérifier le parent, lire les transactions et demander `eth_getBlockReceipts` uniquement pour les blocs non vides. Vérifier la correspondance des reçus avant d’écrire les logs bruts. Le déploiement fournit l’ABI dans `contract_abis`.
5. Insérer chaque bloc avec ses transactions, logs et curseur dans une transaction SQL. La finalité vaut `min(dernier indexé, tête observée − CONFIRMATIONS)` ou `null` hors couverture. Les blocs récents restent immédiatement visibles.
6. Relancer le cycle après `POLL_INTERVAL_MS`. Les délais et tentatives RPC sont bornés par `RPC_TIMEOUT_MS` et `RPC_MAX_RETRIES`. Après une panne RPC en cours de suivi, la boucle reprend au dernier commit ; une erreur SQL ou d’identité arrête le processus. `npm run indexer:once` exécute un seul cycle et mesure sa durée.

Ce fonctionnement privilégie la cohérence sur un réseau local : un bloc à la fois, pas de transaction SQL pendant les lectures RPC, ni conservation des branches orphelines. La recherche de l’ancêtre est linéaire dans la profondeur de la réorganisation.

### Règles frais / statut / confirmations

- **Confirmations** = `observed_head - blockNumber + 1` (calculé côté API).
- **Frais** = `gasUsed × effectiveGasPrice` (EIP-1559), calculé côté API (aucune valeur dérivée stockée), affiché en ETH et gwei.
- **Statut** = `receipt.status` ∈ {`success`, `reverted`}.

## 8. Base de données (PostgreSQL)

Schéma réel (`db/migrations/`) : une création révertée n’a ni destinataire ni adresse déployée.

- **`chain_state`** (singleton `id = 1`) : `chain_id`, `network_name`, `genesis_hash`, `coverage_from`, `anchor_hash`, `last_indexed_number`, `last_indexed_hash`, `last_finalized_number`, `observed_head`, `last_sync_at`. Contraintes de cohérence (tip complet, finalisé ≤ tip, formats hex).
- **`blocks`** : `number` (PK), `hash` (unique), `parent_hash`, `timestamp`, `miner`, `gas_limit`, `gas_used`, `base_fee_per_gas`, `transaction_count`, `indexed_at`. Contrôles regex et `gas_used <= gas_limit`.
- **`transactions`** : `hash` (PK), `block_number` (FK cascade), `block_hash`, `tx_index`, `from_address`, `to_address`, `value_wei`, `nonce`, `type`, `gas_limit`, `max_fee_per_gas`, `max_priority_fee_per_gas`, `gas_used`, `effective_gas_price`, `blob_gas_used`, `blob_gas_price`, `status` (`success|reverted`), `contract_address`, `input`. Contrainte d'exclusivité création de contrat / destinataire.
- **`logs`** : `block_number`, `block_hash`, `log_index`, `tx_hash`, `tx_index`, `address`, `topics TEXT[]`, `data` ; PK `(block_hash, log_index)` ; FK cascade sur bloc et transaction.
- **`contract_abis`** : `address` (PK), `name`, `abi JSONB`, `from_block`, `to_block`, `updated_at`.

Toutes les quantités uint256 sont stockées en `NUMERIC(78,0)` et exposées en
chaîne décimale dans l'API. Aucune valeur dérivée (frais, confirmations) n'est
stockée. Index dédiés à la pagination : `(from_address, block_number DESC, tx_index DESC)`,
`(to_address, block_number DESC, tx_index DESC)`, `(block_number DESC, tx_index)`,
`(address, block_number DESC, log_index DESC)`, `(block_number DESC, log_index DESC)`.

## 9. API REST + WebSocket (module `api/`)

| Endpoint | Méthode | Rôle |
|---|---|---|
| `/api/status` | GET | État de l'index : chaîne, couverture, tête indexée/observée, retard, finalisé, dernière synchro |
| `/api/blocks` | GET | Liste paginée par curseur (`limit`, `cursor`), plus récent d'abord |
| `/api/blocks/:number` | GET | Détail d'un bloc ; `:number` accepte un numéro ou un hash de bloc |
| `/api/blocks/:number/transactions` | GET | Transactions du bloc, paginées par curseur |
| `/api/transactions` | GET | Toutes les transactions, paginées par curseur |
| `/api/transactions/:hash` | GET | Détail : frais calculés, statut, confirmations, logs bruts |
| `/api/addresses/:address/transactions` | GET | Historique entrant + sortant, paginé par curseur |
| `/api/events` | GET | Logs filtrés par `address`, `fromBlock`, `toBlock`, paginés par curseur |
| `/api/contracts` | GET | Contrats connus avec ABI |
| `/api/search?q=` | GET | Classifie et résout numéro de bloc, hash (tx puis bloc), adresse |
| `/ws` | WS | `hello`, `newBlock`, `newTx`, `newEvent`, `reorg` |

### Contrat et erreurs

- Types et routes : `shared/src/api.ts` (`BlockSummary`, `TxDetail`, `RawLog`, `LogPage`, `ContractInfo`, `WsMessage`, `Routes`).
- Pagination : `Page<T> { items, nextCursor, chainAnchor }`. Le curseur encode le tip (`chainAnchor`) ; si la chaîne a avancé entre deux pages, l'API renvoie `409 REFRESH_REQUIRED` pour éviter les doublons/trous.
- Erreurs stables : `ErrorBody { code, message, detail? }` ; `HTTP_STATUS_BY_ERROR` mappe chaque `ErrorCode` (`INVALID_INPUT`, `INVALID_NUMBER`, `INVALID_HASH`, `INVALID_ADDRESS`, `INVALID_CURSOR`, `INVALID_RANGE`, `NOT_FOUND`, `OUTSIDE_COVERAGE` 416, `REFRESH_REQUIRED` 409, `RATE_LIMITED` 429, `PROVIDER_UNAVAILABLE` 503, `INTERNAL` 500).
- Rate limiting mémoire sur `/api/search` (`SEARCH_RATE_LIMIT_PER_MIN`).
- `/api/status` interroge le RPC pour la tête observée et retombe sur `chain_state.observed_head` si le RPC est indisponible.

### WebSocket

L'API interroge `chain_state` à intervalle court (`WS_POLL_MS`, 1 s par défaut) et
diffuse aux clients connectés : `newBlock`, `newTx`, `newEvent` pour chaque
nouveau bloc indexé, ou `reorg` si le tip recule / change de branche. L'indexeur
n'a donc rien à pousser : il lui suffit d'écrire en base.

## 10. Frontend React (module `web/`)

| Route | Contenu |
|---|---|
| `/` | Tableau de bord : stats (`/api/status`), derniers blocs, dernières transactions, indicateur Live |
| `/blocks` | Liste paginée des blocs |
| `/block/:number` | Détail bloc (hash, parent, mineur, gas, base fee) + transactions |
| `/transactions` | Liste paginée des transactions |
| `/tx/:hash` | Statut, confirmations, frais (ETH + gwei), gas, nonce, input, logs bruts |
| `/address/:address` | Résumé + historique paginé des transactions |
| `/events` | Tous les événements, filtre par plage de blocs, pagination |
| `/contracts` | Contrats indexés (nom, ABI) |
| `/contracts/:address` | Détail contrat + événements filtrés par contrat et plage de blocs |
| `/search?q=` | Résultat classifié par `/api/search` + lien vers la page cible |

**Composants clés :** `SearchBar`, `StatCard`, `BlockTable`, `TxTable`,
`StatusBadge`, `EventTable`, `LiveIndicator`, `Card`, `Loading`, `ErrorState`.

**Mise à jour temps réel :** `web/src/lib/ws.tsx` ouvre `VITE_WS_URL` (dérivée de
`VITE_API_URL` par défaut), expose l'état `connecting | live | offline` et
invalide les requêtes TanStack Query concernées à chaque `newBlock`, `newTx`,
`newEvent` ou `reorg`. Reconnexion exponentielle en cas de coupure.

**Client API :** `web/src/lib/api.ts` (types partagés, `ApiClientError` portant
`code` et `status`). Les adresses sont affichées en checksum via `viem`.

## 11. Flux détaillés

- **Arrivée d'un bloc** : l'indexeur écrit `blocks`/`transactions`/`logs` et met à jour `chain_state` → l'API détecte le nouveau tip au poll WS → diffuse `newBlock`/`newTx`/`newEvent` → le front invalide les listes.
- **Recherche** : saisie → `/api/search` classe via `shared/src/search.ts` → redirige vers `/block/:n`, `/tx/:hash` ou `/address/:a`. Un hash inconnu côté transactions est retenté côté blocs.
- **Filtre événements** : `/contracts/:address` ou `/events` → `GET /api/events?address=&fromBlock=&toBlock=` → tableau paginé, rafraîchi par WS.

## 12. Arborescence du monorepo

```
chainlens/
├── contracts/                 # Hardhat + Solidity
│   ├── src/ExplorerDemo.sol
│   ├── script/deploy.ts       # déploiement + ABI dans contract_abis
│   ├── script/seed.ts         # trafic de démonstration
│   └── test/ExplorerDemo.ts
├── indexer/                   # synchronisation Anvil, reprise et reorgs
├── api/                       # Fastify REST + WebSocket
│   ├── src/server.ts
│   ├── src/routes/{status,blocks,transactions,addresses,events,contracts,search}.ts
│   ├── src/ws.ts
│   └── test/api.test.ts
├── web/                       # React 18 + Vite + TanStack Query + Tailwind
│   ├── src/pages/{Dashboard,Blocks,Block,Transactions,Transaction,Address,Events,Contracts,Contract,Search,NotFound}.tsx
│   ├── src/components/{ui,tables,EventTable}.tsx
│   └── src/lib/{api,ws,format}.ts
├── e2e/                       # Playwright
│   ├── tests/explorer.spec.ts
│   ├── playwright.config.ts
│   └── start-servers.mjs
├── shared/                    # contrat d'API et utilitaires partagés
├── db/                        # migrations, fixtures, script de migration
├── docs/                      # ARCHITECTURE.md/.tex/.pdf, PLAN.md
├── docker-compose.yml
├── .env.example
└── README.md
```

## 13. Déploiement (docker compose)

`docker-compose.yml` fournit le réseau de test Anvil (image Foundry épinglée par
digest, `--block-time 1`) et PostgreSQL 16 avec healthchecks et volume persistant.
L'API et le frontend se lancent via les workspaces npm (`npm run start -w @p33/api`,
`npm run dev -w @p33/web`, ou `npm run build -w @p33/web` + `preview`).

## 14. Sécurité

- **Lecture seule** côté explorer : l'API n'expose jamais de clé privée ; les lectures chaîne passent par RPC.
- **Validation** des entrées (`q`, adresses, hash, numéros, pagination, curseurs) avant toute requête SQL ; limite de page (`PAGE_SIZE_MAX`).
- **Injection SQL** évitée par requêtes paramétrées (`pg`).
- **CORS** restreint à `CORS_ORIGIN` ; **rate limiting** sur `/api/search`.
- **Aucune donnée sensible** en logs ; variables d'environnement pour secrets.
- **Reorg** : un bloc n'est marqué finalisé qu'après `N` confirmations ; le WS signale les reorgs et le front invalide son cache.

## 15. Tests et critères d'acceptation

- **Unitaires** (`shared/test/search.test.ts`, 9 tests) : classification de recherche, formats hex, entiers > 2^53.
- **Contrat** (`contracts/test/ExplorerDemo.ts`, 5 tests) : événements, erreurs personnalisées, transfert, revert.
- **Indexeur** (`indexer/test/indexer.test.ts`) : Anvil et PostgreSQL isolés, ingestion, reprise, verrou, finalité, réorganisations, couverture partielle et atomicité.
- **API** (`api/test/api.test.ts`, 21 tests, sur PostgreSQL + fixtures) : status, blocs, transactions (frais, statut, confirmations), adresses, événements (filtre, pagination), contrats, recherche, erreurs, curseurs périmés, WebSocket (`hello`, `newBlock`, `newTx`, `newEvent`, `reorg`).
- **E2E** (`e2e/tests/explorer.spec.ts`, 17 tests) : tableau de bord, recherche des 3 types, transaction révertée (statut, frais, confirmations), filtre d'événements par contrat et plage, live sans rechargement, pagination, 404.

| Exig. | Critère d'acceptation |
|---|---|
| F1 | Après indexation/seed, blocs, transactions et événements visibles et cohérents avec la chaîne. |
| F2 | Les 3 types de recherche aboutissent à la bonne page ; entrée invalide gérée. |
| F3 | Frais = `gasUsed × effectiveGasPrice` ; statut exact ; confirmations = `observedHead − bloc + 1`. |
| F4 | Filtre par contrat + plage de blocs fonctionnel ; nouvel événement poussé en WS sans rechargement. |

## 16. Plan de réalisation (4 sprints)

1. **Socle** : Anvil + contrat `ExplorerDemo` + déploiement + seed ; schéma PostgreSQL ; `docker compose` minimal.
2. **Indexeur** : rattrapage et suivi HTTP, reorg et reprise ; API core.
3. **Frontend** : dashboard, pages Bloc / Tx / Adresse, recherche, pagination.
4. **Événements + live** : filtres par contrat, WebSocket, indicateur Live, tests E2E, rapport.

## 17. Livrables

- Code source du monorepo + `README` (démarrage en une commande).
- Schéma SQL + migrations.
- Contrat Solidity + scripts de déploiement/seed.
- Rapport d'architecture (ce document) et captures d'écran de l'explorateur.
