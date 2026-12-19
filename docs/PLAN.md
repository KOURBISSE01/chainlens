# Plan de travail : ChainLens (2 personnes, 1 semaine)

> Projet 33 · Explorateur de blockchain EVM (Master DSBD & IA).
> Référence fonctionnelle : [`ARCHITECTURE.md`](./ARCHITECTURE.md).
> État de départ : le socle est déjà dans le dépôt (schéma SQL, fixtures, contrat
> `ExplorerDemo`, types partagés). Les modules `indexer/`, `api/`, `web/` et `e2e/`
> restent à créer.

## 1. Périmètre et objectif

Livrer en une semaine un explorateur fonctionnel pour Anvil (`chainId` `31337`) :

- **F1** indexer blocs, transactions et logs dans PostgreSQL ;
- **F2** rechercher par numéro de bloc, hash de transaction ou adresse ;
- **F3** afficher frais, statut et confirmations d'une transaction ;
- **F4** filtrer les événements par contrat et mettre l'index à jour en direct.

Le contrat, le schéma SQL et les types partagés constituent les interfaces entre
les deux développeurs. Ils sont figés dès que possible et ne changent qu'après
relecture croisée.

## 2. Répartition et propriété des fichiers

| Périmètre | Dev A | Dev B |
|---|---|---|
| Modules principaux | Base de données, indexeur, client RPC, gestion des reorgs | Contrats, API REST/WebSocket, frontend React, E2E |
| Fichiers/dossiers | `db/`, `indexer/`, `docker-compose.yml` | `contracts/`, `api/`, `web/`, `e2e/`, `docs/ARCHITECTURE.tex`, `docs/ARCHITECTURE.pdf` |
| Responsabilités | migrations, ingestion, boucle d'indexation, verrou, reorgs, performances | Solidity, déploiement/seed, routes API, WebSocket, vues, tests navigateur |
| Config racine | `package.json`, `package-lock.json`, `tsconfig.base.json`, `.env.example`, `.github/workflows/ci.yml` | Fournit les besoins de ses workspaces ; ne modifie pas les fichiers racine sans accord |

**Règles de propriété**

- Chacun implémente dans son périmètre ; toute modification d'un dossier de
  l'autre passe par une demande courte ou une revue croisée.
- `shared/` est partagé : Dev B rédige le contrat d'API, Dev A le relit. Toute
  évolution est validée par les deux avant d'être mergée ; le contrat est figé
  à la fin du Jour 1.
- Le schéma SQL appartient à Dev A. Dev B ne modifie jamais les migrations : il
  signale un besoin de champ ou d'index à Dev A.
- Dev A est responsable des fichiers de configuration racine et de la CI afin
  d'éviter deux écritures concurrentes sur `package-lock.json`.
- `docs/ARCHITECTURE.md` est mis à jour par sections : Dev A fournit le contenu
  backend/indexeur, Dev B assemble et compile le LaTeX/PDF final. Une seule
  personne édite le document au même moment.
- Les branches/commits restent courts et thématiques ; avant chaque fusion, les
  tests du périmètre concerné doivent passer.

## 3. Planning détaillé

| Jour | Dev A (Data & Indexer) | Dev B (Contrats, API & Front) | Critère de sortie / handoff |
|---|---|---|---|
| **Jour 1** | Finaliser `docker-compose.yml` (Anvil + PostgreSQL), `.env.example`, `db/migrations/0001_init.sql` et `db/migrate.sh`. Vérifier les migrations sur une base vierge et leur idempotence. | Compiler et déployer `ExplorerDemo` sur Anvil ; rejouer `deploy` puis `seed`. Vérifier les événements et les erreurs. Relire/figer `shared/src/api.ts` avec Dev A. | **H1 (fin J1)** : `docker compose up -d chain postgres` et `npm run db:migrate` passent sur une base vierge ; `deploy`/`seed` passent ; contrat d'API figé ; manière de transmettre adresse + ABI à l'indexeur fixée. |
| **Jour 2** | Créer `indexer/` : client `viem`, récupération d'un bloc avec transactions et logs, écriture transactionnelle et idempotente dans PostgreSQL. Tests unitaires sur un bloc Anvil. | Créer `api/` : serveur Fastify, configuration, pool PostgreSQL, enveloppe d'erreur commune et endpoint `/api/status` conforme à `shared/src/api.ts`. | **H2 (fin J2)** : l'indexeur ingère un bloc et ses logs ; `GET /api/status` répond depuis la base ; typecheck et tests des périmètres passent. |
| **Jour 3** | Boucle d'indexation : lecture de `chain_state`, prise en compte des confirmations/finalité, reprise après arrêt, verrou consultatif, rollback et reprise sur reorg. Simuler un reorg dans un test. | Routes REST complètes à partir du contrat partagé : blocs, transactions, adresses, recherche, événements ; pagination par curseur ; WebSocket sur les nouveaux blocs. Tester d'abord sur les fixtures, puis sur la base alimentée par Dev A. | **H3 (fin J3)** : la chaîne avance et la base suit ; un reorg simulé ne laisse que la chaîne canonique ; les routes et le WebSocket correspondent au contrat. |
| **Jour 4** | Tests d'intégration de l'indexeur avec Anvil : rejeu, backfill, arrêt/redémarrage, reorg simulé. Gérer les erreurs RPC et les timeouts sans perte de cohérence. | Initialiser `web/` : Vite + React 18 + TanStack Query + Tailwind, client API typé, routeur et mise en page. Implémenter les vues Bloc et Transaction avec des données de fixtures/mocks si nécessaire. | **H4 (fin J4)** : test d'intégration indexeur vert ; le frontend se build et consomme `/api/status`, blocs et transactions ; aucune erreur console. |
| **Jour 5** | Robustesse et performances : concurrence, concurrence des lectures, retries RPC, backfill, verrou ; charger le seed et mesurer les temps de réponse de l'indexation. | Vues Adresse, Événements (filtre par contrat), Recherche et mise à jour temps réel via WebSocket. Ajouter états chargement/vide/erreur, responsive et accessibilité de base. | **H5 (fin J5)** : parcours de démo F1–F4 fonctionnel sur la chaîne seedée ; aucune régression sur les endpoints. |
| **Jour 6** | Validation en direct avec Dev B : lancement du scénario complet, reorg, transaction révertée, script de démonstration. Corriger les défauts backend/indexeur. | Tests E2E Playwright du parcours utilisateur et validation de la démo en direct. Corriger les défauts API/frontend. | **H6 (fin J6)** : E2E vert ; indexation visible en direct et après reorg ; les quatre fonctionnalités sont démontrables. |
| **Jour 7** | Rédiger les sections techniques du rapport (schéma, indexeur, choix et limites), vérifier le script de démo et le figer. | Finaliser `docs/ARCHITECTURE.tex`, compiler `docs/ARCHITECTURE.pdf`, préparer la soutenance et vérifier les liens/figures. | **H7 (fin J7)** : contenu figé avant compilation ; PDF généré ; démo reproductible ; aucun défaut bloquant ouvert ; CI verte. |

## 4. Interfaces et points à trancher au Jour 1

Ces décisions conditionnent le parallélisme et doivent être prises avant de
commencer le Jour 2 :

1. **Adresse et ABI du contrat pour Dev A** : `contracts/deployments/` et les
   artefacts Hardhat sont ignorés par Git. Choisir explicitement l'un des
   mécanismes suivants : rejouer localement `deploy` sur son propre Anvil, ou
   transmettre adresse/ABI par configuration/artefact partagé. Aucune adresse ne
   doit être codée en dur dans l'indexeur.
2. **Remplissage de `contract_abis`** : décider si l'ABI est insérée par le script
   de déploiement, par l'indexeur, ou par une commande dédiée ; cette décision
   doit être écrite avant la fin du Jour 1.
3. **Fixtures pour Dev B** : Dev B doit pouvoir lancer `db/migrate` et charger
   `db/fixtures.sql` sans attendre l'indexeur. Les fixtures servent uniquement
   de jeu de données de développement et ne remplacent pas la validation en
   direct du Jour 6.
4. **Figement du contrat partagé** : `shared/src/api.ts`, les codes d'erreur, le
   format des quantités (`Decimal`) et les routes ne changent plus après H1 sans
   accord des deux développeurs.

## 5. Risques et parades

| Risque | Parade |
|---|---|
| Dev B bloqué en attendant la base ou l'indexeur | Dev B démarre sur le schéma figé + fixtures/mocks ; Dev A livre l'ingestion d'un bloc dès le Jour 2. |
| Dérive entre le contrat d'API et les réponses réelles | `shared/` figé à H1 ; tests de contrat côté API ; toute évolution validée par A et B. |
| Reorg mal géré et découvert au Jour 6 | Test de reorg simulé dès le Jour 3, puis test d'intégration au Jour 4. |
| Conflits sur `package-lock.json`, la CI ou les docs | Un propriétaire par fichier racine (Dev A) ; B fournit les besoins ; un seul éditeur des docs à la fois. |
| Adresse/ABI introuvable sur la machine de Dev A | Point tranché à H1 ; déploiement reproductible par script ; pas de valeur en dur. |
| Retard sur les fonctionnalités | Le Jour 6 est un tampon de validation ; le Jour 7 n'ajoute aucune fonctionnalité. |

## 6. Définition de « terminé »

- Les migrations s'appliquent sur une base vierge et sont idempotentes.
- `db/fixtures.sql` se recharge sans erreur et reste reproductible.
- L'indexeur rattrape la chaîne, supporte le redémarrage et les reorgs, et ne
  stocke que la chaîne canonique.
- Les endpoints REST et le WebSocket respectent `shared/src/api.ts` ; les
  erreurs utilisent les codes et statuts HTTP prévus.
- Le frontend couvre recherche, blocs, transactions (frais, statut, confirmations,
  confirmations en direct), adresses et filtre d'événements.
- Les tests unitaires partagés, les tests de contrat, le typecheck et les tests
  E2E passent en CI.

### Commandes de référence

```bash
npm ci
docker compose up -d chain postgres
npm run db:migrate
npm run db:fixtures
npm run typecheck
npm run test --workspace @p33/shared
npm run test --workspace @p33/contracts
```

Les commandes `deploy` et `seed` se lancent contre Anvil via le workspace
`@p33/contracts` ; les commandes propres à `indexer`, `api`, `web` et `e2e`
seront ajoutées par leurs propriétaires au moment de la création des workspaces.
