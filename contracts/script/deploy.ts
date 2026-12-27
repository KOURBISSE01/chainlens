import { ethers, network, artifacts } from "hardhat";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";

/**
 * Déploie ExplorerDemo et persiste son adresse, sa hauteur de déploiement et son
 * ABI dans contracts/deployments/deployments.json. L'indexeur lit ce fichier pour
 * savoir quel contrat décoder (aucune adresse n'est codée en dur).
 *
 * Si DATABASE_URL est défini, l'ABI est aussi enregistrée dans `contract_abis`
 * (upsert idempotent) pour que l'API et le frontend disposent du décodage.
 *
 *   npm run deploy -w @p33/contracts
 */
async function main() {
  const signers = await ethers.getSigners();
  const deployer = signers[0];
  if (!deployer) throw new Error("aucun compte disponible");
  console.log(`réseau   : ${network.name}`);
  console.log(`déployeur: ${deployer.address}`);

  const factory = await ethers.getContractFactory("ExplorerDemo");
  const contract = await factory.deploy();
  await contract.waitForDeployment();

  const address = (await contract.getAddress()).toLowerCase();
  const receipt = await contract.deploymentTransaction()?.wait();
  const artifact = await artifacts.readArtifact("ExplorerDemo");
  const abi = artifact.abi;

  const record = {
    chainId: Number((await ethers.provider.getNetwork()).chainId),
    address,
    deployer: deployer.address,
    blockNumber: receipt?.blockNumber ?? null,
    txHash: receipt?.hash ?? null,
    abi,
    deployedAt: new Date().toISOString(),
  };

  const dir = join(__dirname, "..", "deployments");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "deployments.json"), JSON.stringify(record, null, 2) + "\n");

  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl !== undefined && databaseUrl.trim() !== "") {
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      await client.query(
        `INSERT INTO contract_abis (address, name, abi, from_block)
         VALUES ($1, $2, $3::jsonb, $4)
         ON CONFLICT (address) DO UPDATE
           SET name = EXCLUDED.name,
               abi = EXCLUDED.abi,
               from_block = LEAST(contract_abis.from_block, EXCLUDED.from_block),
               updated_at = now()`,
        [address, "ExplorerDemo", JSON.stringify(abi), record.blockNumber],
      );
      console.log("ABI enregistrée dans contract_abis");
    } finally {
      await client.end();
    }
  }

  console.log(`contrat  : ${address} (bloc ${record.blockNumber})`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
