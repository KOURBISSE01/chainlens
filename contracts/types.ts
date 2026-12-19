import type { Contract, ContractTransactionResponse } from "ethers";

/**
 * Surface typée minimale d'ExplorerDemo, en attendant TypeChain.
 * Les méthodes explicites évitent le fallback indexé de `Contract`, qui devient
 * `any | undefined` sous `noUncheckedIndexedAccess`.
 */
export type ExplorerDemo = Contract & {
  createItem(name: string, price: bigint): Promise<ContractTransactionResponse>;
  buyItem(id: bigint, overrides: { value: bigint }): Promise<ContractTransactionResponse>;
  note(message: string): Promise<ContractTransactionResponse>;
  fail(reason: string): Promise<ContractTransactionResponse>;
  nextId(): Promise<bigint>;
  ownerOf(id: bigint): Promise<string>;
};
