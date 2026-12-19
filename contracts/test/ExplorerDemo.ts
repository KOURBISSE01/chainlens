import { expect } from "chai";
import type { Contract } from "ethers";
import { ethers } from "hardhat";
import type { ExplorerDemo } from "../types";

/**
 * Vérifie le contrat de démonstration sur une chaîne en mémoire Hardhat :
 * pas besoin d'Anvil pour ces tests.
 */
describe("ExplorerDemo", () => {
  async function deploy() {
    const signers = await ethers.getSigners();
    const alice = signers[0];
    const bob = signers[1];
    if (!alice || !bob) throw new Error("deux comptes requis");

    const factory = await ethers.getContractFactory("ExplorerDemo");
    const contract = (await factory.deploy()) as ExplorerDemo;
    await contract.waitForDeployment();
    return { contract, alice, bob };
  }

  const connect = (contract: ExplorerDemo, signer: Parameters<Contract["connect"]>[0]) =>
    contract.connect(signer) as ExplorerDemo;

  it("émet ItemCreated avec id indexé et propriétaire", async () => {
    const { contract, alice } = await deploy();
    await expect(connect(contract, alice).createItem("chaise", 100n))
      .to.emit(contract, "ItemCreated")
      .withArgs(1n, alice.address, "chaise", 100n);
    expect(await contract.nextId()).to.equal(2n);
  });

  it("refuse un prix incorrect et remonte les valeurs", async () => {
    const { contract, alice, bob } = await deploy();
    const asAlice = connect(contract, alice);
    const asBob = connect(contract, bob);
    await asAlice.createItem("table", 100n);
    await expect(asBob.buyItem(1n, { value: 99n }))
      .to.be.revertedWithCustomError(contract, "WrongPrice")
      .withArgs(100n, 99n);
  });

  it("transfère la propriété et le paiement lors d'une vente", async () => {
    const { contract, alice, bob } = await deploy();
    const asAlice = connect(contract, alice);
    const asBob = connect(contract, bob);
    await asAlice.createItem("lampe", 1000n);
    await expect(asBob.buyItem(1n, { value: 1000n }))
      .to.emit(contract, "ItemSold")
      .withArgs(1n, bob.address, 1000n);
    expect(await contract.ownerOf(1n)).to.equal(bob.address);
  });

  it("émet Note sans effet de bord", async () => {
    const { contract, alice } = await deploy();
    await expect(connect(contract, alice).note("bonjour"))
      .to.emit(contract, "Note")
      .withArgs("bonjour");
  });

  it("revert sur fail() : receipt en échec mais frais payés", async () => {
    const { contract, bob } = await deploy();
    await expect(connect(contract, bob).fail("raison")).to.be.revertedWith("raison");
  });
});
