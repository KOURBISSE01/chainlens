import { expect, test } from "@playwright/test";
import { Client } from "pg";
import { expectNoErrors, trackErrors } from "../helpers.js";

const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://explorer:explorer@127.0.0.1:5432/explorer";

const ALICE = "0xa1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1";
const ITEMS_CONTRACT = "0xc1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1";
const REVERTED_TX = "0x9605dba576c17339809eb70ff8bd277f137702e8f461a74266a3aa55bedfb29c";
const TIP_39 = "0xbe4b1af4131bc1d3dd0a5e3319d5a1412b40de791c1e3f6b1cbd0a3384acaebb";
const BLOCK_1_HASH = "0x0d000a4255601179c7e5ed15fb25fb1409d771b6bb16e864852f5ec2c9a0b289";

test.describe("F1/F2 : navigation et recherche", () => {
  test("le tableau de bord affiche les stats et se met en live", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/");
    await expect(page).toHaveTitle(/ChainLens/);
    await expect(page.getByTestId("live-indicator")).toHaveAttribute("data-state", "live");
    await expect(page.getByTestId("stats")).toContainText("#39");
    await expect(page.getByTestId("block-table").locator("tbody tr").first()).toContainText("#39");
    await expect(page.getByTestId("tx-table").locator("tbody tr").first()).toContainText("#39");
    await expectNoErrors(errors);
  });

  test("recherche par numéro de bloc redirige vers la page bloc", async ({ page }) => {
    await page.goto("/search?q=7");
    await expect(page.getByTestId("search-result-link")).toHaveAttribute("href", "/block/7");
    await page.getByTestId("search-result-link").click();
    await expect(page).toHaveURL(/\/block\/7$/);
    await expect(page.locator("h1")).toHaveText("Bloc #7");
    await expect(page.getByTestId("tx-table").locator("tbody tr")).toHaveCount(2);
  });

  test("recherche par hash de transaction aboutit à la page transaction", async ({ page }) => {
    await page.goto(`/search?q=${REVERTED_TX}`);
    await expect(page.getByTestId("search-result-link")).toHaveAttribute("href", `/tx/${REVERTED_TX}`);
    await page.getByTestId("search-result-link").click();
    await expect(page.getByTestId("tx-hash")).toHaveText(REVERTED_TX);
  });

  test("recherche par hash de bloc aboutit au détail du bloc", async ({ page }) => {
    await page.goto(`/search?q=${BLOCK_1_HASH}`);
    await expect(page.getByTestId("search-result-link")).toHaveAttribute("href", `/block/${BLOCK_1_HASH}`);
    await page.getByTestId("search-result-link").click();
    await expect(page.locator("h1")).toHaveText("Bloc #1");
    await expect(page.getByText(BLOCK_1_HASH)).toBeVisible();
  });

  test("recherche par adresse aboutit à l'historique de l'adresse", async ({ page }) => {
    await page.goto(`/search?q=${ALICE}`);
    await expect(page.getByTestId("search-result-link")).toHaveAttribute("href", `/address/${ALICE}`);
    await page.getByTestId("search-result-link").click();
    await expect(page.getByTestId("address-value")).toHaveText(ALICE);
    await expect(page.getByTestId("tx-table").locator("tbody tr").first()).toBeVisible();
  });

  test("une saisie invalide affiche une erreur explicite", async ({ page }) => {
    await page.goto("/search?q=007");
    await expect(page.getByRole("alert")).toContainText("INVALID_INPUT");
  });

  test("la barre de recherche du tableau de bord lance la recherche", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Rechercher un bloc, une transaction ou une adresse").fill("12");
    await page.getByRole("button", { name: "Rechercher" }).click();
    await expect(page).toHaveURL(/\/search\?q=12$/);
    await expect(page.getByTestId("search-result-link")).toHaveAttribute("href", "/block/12");
  });
});

test.describe("F3 : transaction, frais, statut, confirmations", () => {
  test("affiche le statut revert, les frais et les confirmations calculés", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(`/tx/${REVERTED_TX}`);
    await expect(page.getByTestId("tx-status")).toContainText("Revert");
    await expect(page.getByTestId("tx-confirmations")).toHaveText("33");
    // 26082 * 2410520472 wei = 0.000062871194950704 ETH
    await expect(page.getByTestId("tx-fee")).toContainText("0.000062871194950704 ETH");
    await expect(page.getByText("Aucun log émis par cette transaction.")).toBeVisible();
    await expect(page.getByTestId("tx-logs")).toHaveCount(0);
    await expectNoErrors(errors);
  });

  test("une transaction inconnue affiche NOT_FOUND", async ({ page }) => {
    await page.goto(`/tx/0x${"11".repeat(32)}`);
    await expect(page.getByRole("alert")).toContainText("NOT_FOUND");
  });

  test("affiche une création de contrat depuis le bloc 1", async ({ page }) => {
    await page.goto("/block/1");
    const row = page.getByTestId("tx-table").locator("tbody tr").first();
    await expect(row).toContainText("Création");
    await expect(row).toContainText(ITEMS_CONTRACT.slice(0, 8));
  });
});

test.describe("F4 : filtre d'événements par contrat", () => {
  test("la page contrat filtre les événements et la plage de blocs", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(`/contracts/${ITEMS_CONTRACT}`);
    await expect(page.locator("h1")).toContainText("ExplorerDemo");
    await expect(page.getByTestId("event-row").first()).toBeVisible();

    await page.fill('input[name="fromBlock"]', "10");
    await page.fill('input[name="toBlock"]', "20");
    await page.getByRole("button", { name: "Filtrer" }).click();

    await expect
      .poll(async () => {
        const rows = page.getByTestId("event-row");
        const count = await rows.count();
        if (count === 0) return false;
        const blocks = await rows.evaluateAll((els) =>
          els.map((el) => Number(el.getAttribute("data-block"))),
        );
        return blocks.every((n) => n >= 10 && n <= 20);
      })
      .toBe(true);
    await expect(page.getByTestId("event-row")).toHaveCount(9);
    await expectNoErrors(errors);
  });

  test("la page Événements pagine et charge la suite", async ({ page }) => {
    await page.goto("/events");
    await expect(page.getByTestId("event-row")).toHaveCount(25);
    await page.getByRole("button", { name: "Charger plus" }).click();
    await expect(page.getByTestId("event-row")).toHaveCount(50);
  });

  test("les événements d'un contrat sont accessibles depuis la liste des contrats", async ({ page }) => {
    await page.goto("/contracts");
    await expect(page.getByTestId("contract-table").locator("tbody tr")).toHaveCount(2);
    await page.getByRole("link", { name: /0xc1c1c1c1/ }).click();
    await expect(page).toHaveURL(new RegExp(`/contracts/${ITEMS_CONTRACT}$`));
    await expect(page.getByTestId("event-row").first()).toBeVisible();
  });

  test("un événement puis un bloc vide actualisent les confirmations en direct", async ({ page }) => {
    const errors = trackErrors(page);
    const client = new Client({ connectionString: DATABASE_URL });
    await client.connect();
    const newHash = `0x${"fe".repeat(32)}`;
    const emptyHash = `0x${"fd".repeat(32)}`;
    const newTx = `0x${"ef".repeat(32)}`;
    const topic = `0x${"12".repeat(32)}`;
    let inserted = false;

    try {
      await page.goto("/events");
      const live = page.getByTestId("live-indicator");
      await expect(live).toHaveAttribute("data-state", "live");
      await expect(live).toContainText("#39");
      await expect(page.getByTestId("event-row")).toHaveCount(25);

      // Publier le bloc complet en une seule écriture, uniquement sur la tête des fixtures.
      const result = await client.query(
        `WITH tip AS (
           UPDATE chain_state SET last_indexed_number = 40, last_indexed_hash = $1, observed_head = 40
            WHERE id = 1 AND last_indexed_hash = $2 AND observed_head = 39
            RETURNING last_indexed_number, last_indexed_hash
         ), block AS (
           INSERT INTO blocks (number, hash, parent_hash, timestamp, miner, gas_limit, gas_used, base_fee_per_gas, transaction_count)
           SELECT last_indexed_number, last_indexed_hash, $2, now(), $3, 30000000, 30000, 1000000000, 1 FROM tip
           RETURNING number, hash
         ), tx AS (
           INSERT INTO transactions (hash, block_number, block_hash, tx_index, from_address, to_address,
             value_wei, nonce, type, gas_limit, gas_used, effective_gas_price, status, input)
           SELECT $4, number, hash, 0, $3, $5, 0, 1, 2, 50000, 30000, 1000000000, 'success', '0x' FROM block
           RETURNING block_number, block_hash, hash, tx_index, to_address
         )
         INSERT INTO logs (block_number, block_hash, log_index, tx_hash, tx_index, address, topics, data)
         SELECT block_number, block_hash, 0, hash, tx_index, to_address, ARRAY[$6], '0x' FROM tx`,
        [newHash, TIP_39, ALICE, newTx, ITEMS_CONTRACT, topic],
      );
      inserted = result.rowCount === 1;
      expect(inserted).toBe(true);

      const event = page.getByTestId("event-row").first();
      await expect(event).toHaveAttribute("data-block", "40");
      await expect(live).toContainText("#40");
      await event.getByTitle(newTx).click();
      await expect(page.getByTestId("tx-logs").locator("li")).toHaveCount(1);
      await expect(page.getByTestId("tx-logs")).toContainText(ITEMS_CONTRACT);
      await expect(page.getByTestId("tx-confirmations")).toHaveText("1");

      // Sans transaction ni log, seul newBlock peut déclencher le rafraîchissement.
      await client.query(
        `WITH tip AS (
           UPDATE chain_state SET last_indexed_number = 41, last_indexed_hash = $1, observed_head = 41
            WHERE id = 1 AND last_indexed_hash = $2
            RETURNING last_indexed_number, last_indexed_hash
         )
         INSERT INTO blocks (number, hash, parent_hash, timestamp, miner, gas_limit, gas_used, base_fee_per_gas, transaction_count)
         SELECT last_indexed_number, last_indexed_hash, $2, now(), $3, 30000000, 0, 1000000000, 0 FROM tip`,
        [emptyHash, newHash, ALICE],
      );
      await expect(live).toContainText("#41");
      await expect(page.getByTestId("tx-confirmations")).toHaveText("2");
      await expectNoErrors(errors);
    } finally {
      try {
        if (inserted) {
          await client.query(
            `WITH restored AS (
               UPDATE chain_state SET last_indexed_number = 39, last_indexed_hash = $1, observed_head = 39
                WHERE id = 1 AND last_indexed_hash IN ($2, $3) RETURNING id
             )
             DELETE FROM blocks WHERE hash IN ($2, $3) AND EXISTS (SELECT FROM restored)`,
            [TIP_39, newHash, emptyHash],
          );
        }
      } finally {
        await client.end();
      }
    }
  });
});

test.describe("pages complémentaires", () => {
  test("liste des blocs et pagination", async ({ page }) => {
    await page.goto("/blocks");
    await expect(page.getByTestId("block-table").locator("tbody tr")).toHaveCount(25);
    await page.getByRole("button", { name: "Charger plus" }).click();
    await expect(page.getByTestId("block-table").locator("tbody tr")).toHaveCount(40);
  });

  test("liste des transactions et pagination", async ({ page }) => {
    await page.goto("/transactions");
    await expect(page.getByTestId("tx-table").locator("tbody tr")).toHaveCount(25);
    await page.getByRole("button", { name: "Charger plus" }).click();
    await expect(page.getByTestId("tx-table").locator("tbody tr")).toHaveCount(50);
  });

  test("route inconnue affiche une page 404", async ({ page }) => {
    await page.goto("/does-not-exist");
    await expect(page.locator("h1")).toHaveText("Page introuvable");
  });
});
