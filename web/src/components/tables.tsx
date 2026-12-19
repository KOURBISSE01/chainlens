import { Link } from "react-router-dom";
import type { BlockSummary, TxSummary } from "@p33/shared";
import { checksum, formatDate, formatEth, shortHex } from "../lib/format";
import { AddressLink, Empty, StatusBadge } from "./ui";

const tableHead = "text-xs uppercase tracking-wide text-fg-muted";
const cell = "py-2.5 pr-4 align-middle";
const row = "transition-colors duration-150 hover:bg-surface-muted";

export function BlockTable({ blocks }: { blocks: BlockSummary[] }): JSX.Element {
  if (blocks.length === 0) return <Empty label="Aucun bloc indexé." />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm" data-testid="block-table">
        <thead className={tableHead}>
          <tr>
            <th className="py-2 pr-4 font-medium">Bloc</th>
            <th className="py-2 pr-4 font-medium">Hash</th>
            <th className="py-2 pr-4 font-medium">Horodatage</th>
            <th className="py-2 pr-4 text-right font-medium">Tx</th>
            <th className="py-2 text-right font-medium">Gas utilisé</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {blocks.map((block) => (
            <tr key={block.number} className={row}>
              <td className={`${cell} font-medium`}>
                <Link to={`/block/${block.number}`} className="link tabular-nums">
                  #{block.number}
                </Link>
              </td>
              <td className={`${cell} mono`} title={block.hash}>
                {shortHex(block.hash)}
              </td>
              <td className={`${cell} whitespace-nowrap text-fg-muted`}>{formatDate(block.timestamp)}</td>
              <td className={`${cell} text-right tabular-nums`}>{block.transactionCount}</td>
              <td className="py-2.5 text-right tabular-nums">{block.gasUsed}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TxTable({ transactions, showBlock = true }: { transactions: TxSummary[]; showBlock?: boolean }): JSX.Element {
  if (transactions.length === 0) return <Empty label="Aucune transaction." />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm" data-testid="tx-table">
        <thead className={tableHead}>
          <tr>
            <th className="py-2 pr-3 font-medium">Hash</th>
            {showBlock ? <th className="py-2 pr-3 font-medium">Bloc</th> : <th className="py-2 pr-3 font-medium">Index</th>}
            <th className="py-2 pr-3 font-medium">De</th>
            <th className="py-2 pr-3 font-medium">Vers</th>
            <th className="py-2 pr-3 text-right font-medium">Valeur</th>
            <th className="py-2 font-medium">Statut</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {transactions.map((tx) => (
            <tr key={tx.hash} className={row}>
              <td className="whitespace-nowrap py-2.5 pr-3">
                <Link to={`/tx/${tx.hash}`} className="link mono" title={tx.hash}>
                  {shortHex(tx.hash, 10, 8)}
                </Link>
              </td>
              <td className="py-2.5 pr-3 tabular-nums">
                {showBlock ? (
                  <Link to={`/block/${tx.blockNumber}`} className="link">
                    #{tx.blockNumber}
                  </Link>
                ) : (
                  tx.txIndex
                )}
              </td>
              <td className="whitespace-nowrap py-2.5 pr-3" title={checksum(tx.from)}>
                <AddressLink address={tx.from} label={shortHex(tx.from, 8, 6)} />
              </td>
              <td className="whitespace-nowrap py-2.5 pr-3">
                {tx.to !== null ? (
                  <span title={checksum(tx.to)}>
                    <AddressLink address={tx.to} label={shortHex(tx.to, 8, 6)} />
                  </span>
                ) : (
                  <span className="text-fg-muted">Création{tx.contractAddress !== null ? ` ${shortHex(tx.contractAddress, 8, 6)}` : ""}</span>
                )}
              </td>
              <td className="whitespace-nowrap py-2.5 pr-3 text-right tabular-nums">{formatEth(tx.valueWei)}</td>
              <td className="py-2.5">
                <StatusBadge status={tx.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
