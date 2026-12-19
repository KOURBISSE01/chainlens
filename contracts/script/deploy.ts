import { ethers, network } from "hardhat";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Déploie ExplorerDemo et persiste son adresse dans contracts/deployments.json.
 * L'indexeur lit ce fichier pour connaître le contrat dont il décode les logs.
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

  const address = await contract.getAddress();
  const receipt = await contract.deploymentTransaction()?.wait();

  const record = {
    chainId: Number((await ethers.provider.getNetwork()).chainId),
    address,
    deployer: deployer.address,
    blockNumber: receipt?.blockNumber ?? null,
    txHash: receipt?.hash ?? null,
    deployedAt: new Date().toISOString(),
  };

  const dir = join(__dirname, "..", "deployments");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "deployments.json"), JSON.stringify(record, null, 2) + "\n");

  console.log(`contrat  : ${address} (bloc ${record.blockNumber})`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
