import type { Client } from "pg";
import type { GetBlockReturnType, PublicClient, TransactionReceipt } from "viem";

interface BlockData {
  block: GetBlockReturnType<undefined, true>;
  receipts: TransactionReceipt[];
}

// Une réorganisation entre deux lectures RPC doit faire reprendre au dernier commit.
export class ChainChanged extends Error {}

export async function fetchBlock(rpc: PublicClient, number: number, parent: string | null): Promise<BlockData> {
  const blockNumber = BigInt(number);
  const block = await rpc.getBlock({ blockNumber, includeTransactions: true });
  if (block.number !== blockNumber || (parent !== null && block.parentHash !== parent)) {
    throw new ChainChanged(`Parent incohérent au bloc ${number}`);
  }
  const receipts: TransactionReceipt[] = block.transactions.length
    ? await rpc.getBlockReceipts({ blockNumber })
    : [];
  if (receipts.length !== block.transactions.length) {
    throw new ChainChanged(`Reçus incomplets au bloc ${number}`);
  }
  for (const [index, receipt] of receipts.entries()) {
    if (receipt.blockHash !== block.hash || receipt.blockNumber !== blockNumber ||
        receipt.transactionIndex !== index || receipt.transactionHash !== block.transactions[index]?.hash) {
      throw new ChainChanged(`Reçu incohérent au bloc ${number}, transaction ${index}`);
    }
    for (const log of receipt.logs) {
      if (log.removed || log.blockHash !== block.hash || log.transactionHash !== receipt.transactionHash) {
        throw new ChainChanged(`Log incohérent au bloc ${number}, transaction ${index}`);
      }
    }
  }
  return { block, receipts };
}

export async function atomic(db: Client, write: () => Promise<void>): Promise<void> {
  await db.query("BEGIN");
  try {
    await write();
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}

export async function insertBlock(db: Client, { block, receipts }: BlockData): Promise<void> {
  await db.query(
    `INSERT INTO blocks (number, hash, parent_hash, timestamp, miner, gas_limit, gas_used,
                         base_fee_per_gas, transaction_count)
     VALUES ($1, $2, $3, to_timestamp($4), $5, $6, $7, $8, $9)`,
    [block.number, block.hash, block.parentHash, block.timestamp, block.miner.toLowerCase(),
      block.gasLimit, block.gasUsed, block.baseFeePerGas, receipts.length],
  );
  for (const [index, tx] of block.transactions.entries()) {
    const receipt = receipts[index]!;
    await db.query(
      `INSERT INTO transactions (hash, block_number, block_hash, tx_index, from_address, to_address,
         value_wei, nonce, type, gas_limit, max_fee_per_gas, max_priority_fee_per_gas, gas_used,
         effective_gas_price, blob_gas_used, blob_gas_price, status, contract_address, input)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
      [tx.hash, block.number, block.hash, index, tx.from.toLowerCase(), tx.to?.toLowerCase(),
        tx.value, tx.nonce, Number(tx.typeHex ?? 0), tx.gas, tx.maxFeePerGas, tx.maxPriorityFeePerGas,
        receipt.gasUsed, receipt.effectiveGasPrice, receipt.blobGasUsed, receipt.blobGasPrice,
        receipt.status, receipt.status === "success" ? receipt.contractAddress?.toLowerCase() : null, tx.input],
    );
    for (const log of receipt.logs) {
      await db.query(
        `INSERT INTO logs (block_number, block_hash, log_index, tx_hash, tx_index, address, topics, data)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [block.number, block.hash, log.logIndex, tx.hash, index, log.address.toLowerCase(), log.topics, log.data],
      );
    }
  }
}
