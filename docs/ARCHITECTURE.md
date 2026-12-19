# Architecture technique : Explorateur de blockchain

> Projet 33 · Master DSBD & IA · Sécurité de données et Blockchain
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

## 2. Périmètre fonctionnel : traçabilité

| Exig. | Fonctionnalité | Module / livrable |
|---|---|---|
| F1 | Indexation blocs / tx / événements | Service `indexer` + tables PostgreSQL |
| F2 | Recherche bloc / hash / adresse | Endpoint `/api/search` + page React |
| F3 | Frais, statut, confirmations | Endpoint `/api/txs/:hash` + page Transaction |
| F4 | Filtre événements par contrat + live | `/api/contracts/:addr/events` + WebSocket + page Événements |

## 3. Exigences non fonctionnelles

- **Idempotence** : ré-indexer un bloc ne crée pas de doublons (upserts + clés uniques).
- **Robustesse aux réorganisations (reorg)** : tampon de `N` confirmations, détection par `parentHash`.
- **Reprise** : redémarrage sans perte via la table `chain_state`.
- **Concurrence** : un seul indexeur actif par chaîne grâce à un verrou consultatif PostgreSQL de session.
- **Performance** : pagination, index SQL sur les colonnes de recherche, cache court (Redis optionnel).
- **Temps réel** : notification des nouveaux blocs/tx/événements via WebSocket.
- **Portabilité** : le socle Anvil + PostgreSQL démarre via `docker compose up`.

## 4. Vue d'ensemble

```mermaid
flowchart TD
    chain["Réseau de test EVM<br/>Anvil (31337)<br/>+ contrat ExplorerDemo"]
    indexer["Indexeur (TypeScript)<br/>getBlock + getBlockReceipts<br/>reorg + backfill + finalité<br/>import ABI par fichiers"]
    db[("PostgreSQL<br/>blocks · transactions · logs<br/>contract_abis · chain_state")]
    api["API REST + WebSocket<br/>search / stats / events"]
    web["Frontend React (Vite)<br/>Dashboard · Bloc · Tx · Adresse · Contrats · Événements"]

    chain -- "JSON-RPC HTTP" --> indexer
    indexer -- "SQL transactionnel" --> db
    db -- "lecture" --> api
    api -- "HTTPS / WSS" --> web
```

## 5. Choix techniques

| Couche | Technologie | Justification |
|---|---|---|
| Réseau de test | Anvil (Foundry) ou Hardhat node | Démarrage instantané, RPC standard, chainId 31337 |
| Contrat + déploiement | Solidity 0.8.24 + Hardhat/Foundry | Génère des événements à indexer |
| Accès chaîne | `viem` (TypeScript) | API typée, `getBlock`, `eth_getBlockReceipts`, retries maîtrisés |
| Indexeur | Node.js 22 + TypeScript | Même langage que le front, écosystème EVM |
| Base de données | PostgreSQL 16 | Requêtes relationnelles, contraintes `CHECK`, `JSONB` pour les ABI |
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

## 7. Indexeur : pipeline

Code source : [`indexer/src/`](../indexer/src). Le service est un processus Node.js
qui interroge Anvil en HTTP, écrit dans PostgreSQL et n'expose aucun port.

### Configuration et boucle de service

- [`config.ts`](../indexer/src/config.ts) valide les variables au démarrage :
  `RPC_URL`, `DATABASE_URL`, `CHAIN_ID`, `NETWORK_NAME`, `START_BLOCK`,
  `CONFIRMATIONS`, `POLL_INTERVAL_MS`, `RPC_TIMEOUT_MS`, `RPC_MAX_RETRIES`,
  `INDEXER_LOCK_ID`, `CONTRACT_DEPLOYMENTS_PATH`, `CONTRACT_ARTIFACT_PATH` et
  `EXPECTED_GENESIS_HASH` (facultatif).
- [`index.ts`](../indexer/src/index.ts) ouvre le pool PostgreSQL, crée le client
  chaîne, `PostgresStore`, `SyncService` et `ContractAbiSync`, puis prend le
  verrou consultatif de session. Un second processus sur la même chaîne
  s'arrête avec le code `1`.
- À chaque cycle : import des fichiers ABI, puis `SyncService.syncOnce()`. En
  cas de succès, attente de `POLL_INTERVAL_MS`. En cas d'échec non fatal, backoff
  exponentiel plafonné à `max(POLL_INTERVAL_MS, 30 s)`. Un `SyncError` est fatal
  et arrête le processus avec le code `1`. `SIGINT` et `SIGTERM` terminent le
  cycle proprement, libèrent le verrou et ferment le pool.
- La perte de la connexion qui porte le verrou est traitée comme un arrêt
  demandé : le verrou n'est pas libéré sur une session incertaine, le client est
  écarté et le code de sortie vaut `1`.
- Les journaux sont des lignes JSON ; les URL et secrets sont expurgés.

### Synchronisation et réorganisation

[`SyncService`](../indexer/src/sync.ts) exécute un cycle idempotent :

1. **Initialisation** : vérifie `eth_chainId`, le bloc genèse et
   `EXPECTED_GENESIS_HASH` s'il est fourni. `chain_state` est créé avec
   `coverage_from = START_BLOCK`. Quand `START_BLOCK > 0`, le bloc
   `START_BLOCK - 1` sert d'ancre (`anchor_hash`) et le cycle attend qu'il soit
   miné avant de commencer.
2. **Observation** : `eth_blockNumber` donne la tête observée.
3. **Réconciliation** : si la tête stockée n'est plus canonique, l'ancre de
   couverture est vérifiée. Une ancre modifiée réinitialise la couverture
   (`resetCoverage`, suppression des blocs, conservation de l'état de chaîne).
   Sinon une recherche binaire entre `coverage_from` et la tête stockée trouve le
   plus haut bloc encore canonique ; les blocs suivants sont supprimés
   (`rollbackAfter`) puis réindexés. Une réduction de chaîne est traitée comme
   un en-tête canonique absent.
4. **Rattrapage** : les blocs sont lus séquentiellement avec `getBlock` et
   `eth_getBlockReceipts`, normalisés puis validés (numéro, hash, `parentHash`,
   indices, adresses, tailles). Chaque bloc est écrit dans une transaction SQL
   unique. Un conflit de hash ou une course avec un nouveau bloc déclenche une
   nouvelle lecture, jusqu'à 3 tentatives ; au-delà le cycle retourne
   `retrying`.
5. **Finalité** : `min(tête indexée, tête observée - CONFIRMATIONS)`, si la
   borne atteint `coverage_from`, sinon `null`. La finalité est recalculée à
   chaque cycle et jamais supposée définitive lors d'un reorg.

Le cycle retourne `synced`, `waiting` ou `retrying` avec la tête observée, la
tête indexée, la finalité, le nombre de blocs appliqués et le type de reorg
(`none`, `rollback`, `reset`). Les blocs sont traités un par un pour respecter
l'ordre des `parentHash` ; un commit par bloc limite la taille des transactions
et rend la reprise simple après arrêt.

### RPC, erreurs et limites

- [`chain.ts`](../indexer/src/chain.ts) configure `viem` en HTTP avec timeout.
  [`retry.ts`](../indexer/src/retry.ts) réessaie uniquement les erreurs
  transitoires avec un backoff exponentiel ; une erreur de normalisation, un
  conflit de bloc ou une erreur RPC non réessayable remonte immédiatement.
- [`lock.ts`](../indexer/src/lock.ts) utilise `pg_try_advisory_lock` sur une
  connexion dédiée. Un événement `error` sur cette connexion notifie la perte du
  verrou sans remettre la session dans le pool.
- Le service utilise un polling HTTP configurable plutôt qu'un abonnement
  WebSocket : moins d'état de connexion, latence bornée par
  `POLL_INTERVAL_MS`.
- Les logs sont stockés bruts dans `logs` (`address`, `topics`, `data`, index de
  transaction et de log). L'indexeur n'écrit pas de table d'événements décodés ;
  l'ABI conservée dans `contract_abis` sert au décodage côté lecture.
- Une réorganisation plus profonde que `START_BLOCK` ne peut pas être comparée
  à l'historique absent : la couverture est réinitialisée depuis l'ancre
  courante et réindexée.
- Les frais et les confirmations sont dérivés à la lecture :
  `frais = gas_used * effective_gas_price`, `confirmations = head - block + 1`.
  Aucune valeur dérivée n'est dupliquée en base.

### Handoff déploiement et ABI

Aucune adresse de contrat n'est codée en dur. [`contracts/script/deploy.ts`](../contracts/script/deploy.ts)
écrit un objet JSON unique dans `contracts/deployments/deployments.json`
(`chainId`, `address`, `blockNumber`, `txHash`, `deployer`, `deployedAt`).
[`abi.ts`](../indexer/src/abi.ts) lit ce fichier et l'artefact Hardhat
`contracts/artifacts/src/ExplorerDemo.sol/ExplorerDemo.json` (`contractName`,
`abi`), aux chemins configurés par `CONTRACT_DEPLOYMENTS_PATH` et
`CONTRACT_ARTIFACT_PATH`.

Les chemins relatifs sont résolus depuis la racine du dépôt. Les validations
couvrent le JSON, le `chainId` attendu, l'adresse normalisée en minuscules, le
`blockNumber` positif ou nul (ou `null`), le nom du contrat et un tableau ABI
d'objets. Si un fichier est absent, le cycle suivant réessaie et le journal
n'émet qu'une fois l'attente. Un contenu inchangé ne réécrit pas la base ; un
contenu modifié est revalidé et réimporté. `PostgresStore.upsertContractAbi`
insère ou met à jour `contract_abis` par adresse (`name`, `abi`, `from_block`,
`updated_at`) sans effacer `to_block`.

## 8. Base de données (PostgreSQL)

Le schéma canonique est [`db/migrations/0001_init.sql`](../db/migrations/0001_init.sql),
appliqué de façon idempotente par [`db/migrate.sh`](../db/migrate.sh) via la
table `schema_migrations`.

| Table | Rôle | Points structurants |
|---|---|---|
| `chain_state` | État unique de synchronisation (`id = 1`) | `chain_id`, genèse, `coverage_from`, `anchor_hash`, tête indexée, finalité, tête observée, `last_sync_at` |
| `blocks` | Chaîne canonique indexée | Clé `number`, `hash` unique, `parent_hash`, gaz, frais de base, `transaction_count` |
| `transactions` | Transactions des blocs canoniques | Clé `hash`, clé étrangère vers `blocks(number) ON DELETE CASCADE`, unicité `(block_number, tx_index)` |
| `logs` | Logs bruts des transactions | Clé `(block_hash, log_index)`, clés étrangères vers blocs et transactions en cascade, `topics TEXT[]`, `data` hexadécimal |
| `contract_abis` | Adresse, nom et ABI JSON des contrats | Clé `address`, `abi JSONB NOT NULL`, plage `from_block` / `to_block`, `updated_at` |

Invariants et index :

- Tous les hash et adresses sont stockés en minuscules et validés par contrainte
  `CHECK` (`0x` + 64 ou 40 hexadécimaux).
- Les quantités EVM sont des `NUMERIC(78,0)` non signés (uint256 exact) ; les
  colonnes dérivées comme les frais ne sont pas stockées.
- Les blocs, transactions et logs ne contiennent que la chaîne canonique :
  `rollbackAfter` supprime le suffixe remplacé par cascade ; `resetCoverage`
  supprime tous les blocs mais conserve `chain_state`.
- `applyBlock` fait un upsert de `blocks` conditionné à l'égalité des hash
  (`ON CONFLICT (number) DO UPDATE ... WHERE blocks.hash = EXCLUDED.hash`), puis
  remplace transactions et logs du bloc dans la même transaction SQL. Un hash
  différent lève `BlockConflictError`.
- Index de lecture : historique par adresse (`from_address` et `to_address` avec
  `block_number DESC, tx_index DESC`), pagination des blocs, filtre des logs par
  contrat et plage de blocs (`logs_address_order`), accès par transaction et par
  index de log.
- Les fixtures de développement sont générées par
  [`db/fixtures.gen.mjs`](../db/fixtures.gen.mjs) dans [`db/fixtures.sql`](../db/fixtures.sql) ;
  elles tronquent les tables de données et conservent le même format de schéma.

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

- **Arrivée d'un bloc** : l'indexeur interroge `eth_blockNumber` à intervalle régulier, rattrape les blocs via `getBlock` et `eth_getBlockReceipts`, écrit blocs, transactions et logs dans une transaction SQL puis met à jour `chain_state`. Les fichiers de déploiement et d'artefact sont relus à chaque cycle ; un changement met à jour `contract_abis`. L'API expose ensuite cet état et le WebSocket notifie le front.
- **Recherche** : l'utilisateur saisit `0x...` → `/api/search` classifie → redirige vers `/tx/:hash`, `/block/:n` ou `/address/:a`.
- **Filtre événements** : contrat + nom d'événement + plage de blocs → `GET /contracts/:addr/events` (SQL filtré sur `address`, `event_name`, `block_number`) → tableau paginé, rafraîchi par WS.

## 12. Arborescence du monorepo

```
chainlens/
├── contracts/                 # Hardhat/Foundry
│   ├── src/ExplorerDemo.sol
│   ├── script/deploy.ts
│   └── script/seed.ts
├── indexer/
│   ├── src/abi.ts             # déploiement + ABI vers contract_abis
│   ├── src/chain.ts           # client viem HTTP
│   ├── src/config.ts          # validation de l'environnement
│   ├── src/db.ts              # PostgresStore transactionnel
│   ├── src/index.ts           # boucle, verrou, signaux, backoff
│   ├── src/lock.ts            # verrou consultatif de session
│   ├── src/retry.ts           # retries RPC transitoires
│   ├── src/rows.ts            # normalisation des blocs et reçus
│   ├── src/sync.ts            # reprise, reorg, finalité
│   ├── src/types.ts           # contrats internes
│   └── test/                  # unitaires et intégrations conditionnelles
├── api/
│   ├── src/server.ts          # Fastify + routes + ws
│   └── src/routes/{blocks,txs,address,contracts,search}.ts
├── web/                       # React + Vite
│   ├── src/pages/{Dashboard,Block,Tx,Address,Contracts,Events}.tsx
│   ├── src/components/*
│   └── src/lib/{api,query,ws}.ts
├── db/
│   ├── migrations/0001_init.sql
│   ├── migrate.sh
│   ├── fixtures.gen.mjs
│   └── fixtures.sql
├── docker-compose.yml
├── .env.example
└── README.md
```

## 13. Déploiement local

[`docker-compose.yml`](../docker-compose.yml) fournit le socle local : Anvil
(image Foundry épinglée par digest, un bloc par seconde, port `8545`) et
PostgreSQL 16 (volume `pgdata`, port `5432`), avec des healthchecks.

```bash
docker compose up -d chain postgres
bash db/migrate.sh
npm run indexer:start
```

L'indexeur lit `RPC_URL`, `DATABASE_URL` et les autres variables décrites dans
[`.env.example`](../.env.example), qui doivent être exportées dans
l'environnement du processus (le fichier `.env` n'est pas chargé
automatiquement). Le handoff contrat se fait par fichiers :
compiler et déployer avec `npm run deploy --workspace @p33/contracts` produit
`contracts/deployments/deployments.json`, tandis que l'artefact Hardhat fournit
l'ABI. L'indexeur attend si ces fichiers sont absents et les importe dès leur
apparition, sans adresse codée en dur.

## 14. Sécurité

- **Lecture seule** côté explorer : l'API n'expose jamais de clé privée ; les lectures chaîne passent par RPC.
- **Validation** des entrées (`q`, adresses, pagination) via JSON Schema ; limite de page.
- **Injection SQL** évitée par requêtes paramétrées (Prisma/pg).
- **CORS** restreint au domaine du front ; **rate limiting** sur `/api/search`.
- **Aucune donnée sensible** en logs ; variables d'environnement pour secrets.
- **Reorg** : ne pas afficher un bloc comme définitif avant `N` confirmations.

## 15. Tests et critères d'acceptation

- **Unitaires indexeur** : configuration, normalisation des blocs et reçus, retries RPC, synchronisation, reorg, finalité, verrou et handoff ABI.
- **Intégration indexeur** (conditionnelle, PostgreSQL et Anvil requis) : reprise, verrou exclusif, reorg avec `rollbackAfter`, réinitialisation de couverture, backfill depuis `START_BLOCK` et upsert ABI.
- **API, frontend et E2E** : classification de recherche, calcul frais/confirmations, décodeur d'événements, pages Bloc / Tx / Adresse / Contrats et mise à jour temps réel.

| Exig. | Critère d'acceptation |
|---|---|
| F1 | Après seed, blocs/tx/événements visibles et cohérents avec la chaîne. |
| F2 | Les 3 types de recherche aboutissent à la bonne page ; entrée invalide gérée. |
| F3 | Frais = `gasUsed × effectiveGasPrice` ; statut exact ; confirmations = `head − bloc + 1`. |
| F4 | Filtre par contrat + nom d'événement fonctionnel ; nouvel événement poussé en WS sans rechargement. |

## 16. Plan de réalisation (4 sprints)

1. **Socle** : Anvil + contrat `ExplorerDemo` + déploiement + seed ; schéma PostgreSQL ; `docker compose` minimal.
2. **Indexeur** : backfill + polling HTTP + import ABI par fichiers + reorg + reprise ; API core (`/blocks`, `/txs`, `/stats`, `/search`).
3. **Frontend** : dashboard, pages Bloc / Tx / Adresse, recherche, pagination.
4. **Événements + live** : filtres par contrat, WebSocket, indicateur Live, tests E2E, rapport.

## 17. Livrables

- Code source du monorepo + `README` (démarrage en une commande).
- Schéma SQL + migrations.
- Contrat Solidity + scripts de déploiement/seed.
- Rapport d'architecture (ce document) et captures d'écran de l'explorateur.
