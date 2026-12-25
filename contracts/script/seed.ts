import { ethers, network } from "hardhat";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ExplorerDemo } from "../types";

/**
 * Génère du trafic indexable : créations d'articles, ventes, notes, et quelques
 * transactions en échec. Chaque transaction attend son receipt pour que
 * l'indexeur voie des blocs complets.
 *
 *   npm run seed -w @p33/contracts
 *
 * Options (env) : SEED_ITEMS (défaut 8), SEED_NOTES (défaut 10), SEED_FAILS (défaut 2).
 */
const ITEMS = Number(process.env.SEED_ITEMS ?? 8);
const NOTES = Number(process.env.SEED_NOTES ?? 10);
const FAILS = Number(process.env.SEED_FAILS ?? 2);

async function main() {
  const deploymentsPath = join(__dirname, "..", "deployments", "deployments.json");
  const { address, chainId } = JSON.parse(readFileSync(deploymentsPath, "utf8")) as {
    address: string;
    chainId: number;
  };

  const currentChainId = Number((await ethers.provider.getNetwork()).chainId);
  if (currentChainId !== chainId) {
    throw new Error(`chaîne ${currentChainId} ≠ déploiement ${chainId} : relancer deploy`);
  }

  const signers = await ethers.getSigners();
  const alice = signers[0];
  const bob = signers[1];
  if (!alice || !bob) throw new Error("deux comptes requis");
  const demo = (await ethers.getContractAt("ExplorerDemo", address)) as ExplorerDemo;
  const as = (signer: typeof alice) => demo.connect(signer) as ExplorerDemo;
  console.log(`contrat ${address} sur ${network.name} (chainId ${chainId})`);

  let sent = 0;
  const wait = async (tx: { wait: () => Promise<unknown> }) => {
    await tx.wait();
    sent += 1;
    process.stdout.write(`\r${sent} transactions confirmées`);
  };

  // Les articles d'un passage précédent existent déjà : on part du prochain numéro.
  const firstId = await demo.nextId();
  for (let i = 0; i < ITEMS; i++) {
    const price = ethers.parseEther("0.01") * BigInt(i + 1);
    await wait(await as(i % 2 === 0 ? alice : bob).createItem(`article-${i}`, price));
  }

  for (let i = 0; i < ITEMS; i += 2) {
    const price = ethers.parseEther("0.01") * BigInt(i + 1);
    await wait(await as(bob).buyItem(firstId + BigInt(i), { value: price }));
  }

  for (let i = 0; i < NOTES; i++) {
    await wait(await as(alice).note(`note-${i}`));
  }

  for (let i = 0; i < FAILS; i++) {
    // fail() est `pure` : l'appeler directement ne ferait que la simuler, donc on l'envoie.
    // La limite de gas fixe évite l'estimation, qui refuserait l'envoi.
    const data = demo.interface.encodeFunctionData("fail", [`échec volontaire ${i}`]);
    try {
      await (await bob.sendTransaction({ to: address, data, gasLimit: 100_000n })).wait();
    } catch {
      // attendu : le receipt est `reverted`, mais la transaction est bien minée.
      sent += 1;
    }
  }

  // Quelques transferts simples, pour l'historique par adresse.
  for (let i = 0; i < 3; i++) {
    await wait(await alice.sendTransaction({ to: bob.address, value: ethers.parseEther("0.001") }));
  }

  const block = await ethers.provider.getBlockNumber();
  process.stdout.write("\n");
  console.log(`seed terminé : ${sent} transactions, tête au bloc ${block}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
