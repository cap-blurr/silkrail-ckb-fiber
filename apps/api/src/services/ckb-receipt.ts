/**
 * ARCHITECTURE:
 *   ROLE: Anchors immutable 145-byte TripleEntryReceiptCells on live CKB Public Testnet via @ckb-ccc/shell.
 *   CALLED BY: apps/api/src/routes/trades.ts (Step 9 right after Fiber Hold Invoice preimage settles).
 *   CALLS: @ckb-ccc/shell, @silkrail/shared (encodeTripleEntryReceipt), ckb-env.ts, traceStore.
 *   ASSETS & STATE: Mints 145B receipt cell (~260 CKB capacity) owned by merchant lock; attaches Type ID script & 64B WitnessArgs when deployed.
 *   SECURITY INVARIANT: Strict CCC order (addCellDeps -> completeInputsByCapacity -> build OutPoint-bound attestation -> completeFeeBy -> sendTransaction).
 */

import { ccc } from "@ckb-ccc/shell";
import {
  CKB_TESTNET_EXPLORER,
  bytesToHex,
  encodeTripleEntryReceipt,
  type Hex32,
  type TripleEntryReceiptData,
} from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";
import {
  CKB_PRIORITY_FEE_RATE,
  getCkbClient,
  getNodeSigner,
  getPublicWallet,
  loadDeployedScripts,
  waitTxConfirmed,
} from "./ckb-env.js";

const ATTESTATION_DOMAIN = new TextEncoder().encode("SILKRAIL_RECEIPT_V1");

function encodeOutPoint36Bytes(outPoint: ccc.OutPoint): Uint8Array {
  const txHashBytes = ccc.bytesFrom(outPoint.txHash);
  const indexBytes = ccc.numLeToBytes(outPoint.index, 4);
  const out = new Uint8Array(36);
  out.set(txHashBytes, 0);
  out.set(indexBytes, 32);
  return out;
}

function buildReceiptAttestation64(
  orchestratorLockHash: Hex32,
  firstInputOutPoint: ccc.OutPoint,
  receiptBytes: Uint8Array,
): Uint8Array {
  const outPointHash = ccc.bytesFrom(ccc.hashCkb(encodeOutPoint36Bytes(firstInputOutPoint)));
  const receiptsDigest = ccc.bytesFrom(ccc.hashCkb(receiptBytes));
  const orchBytes = ccc.bytesFrom(orchestratorLockHash);

  const macInput = new Uint8Array(
    ATTESTATION_DOMAIN.length + orchBytes.length + outPointHash.length + receiptsDigest.length,
  );
  let offset = 0;
  macInput.set(ATTESTATION_DOMAIN, offset);
  offset += ATTESTATION_DOMAIN.length;
  macInput.set(orchBytes, offset);
  offset += orchBytes.length;
  macInput.set(outPointHash, offset);
  offset += outPointHash.length;
  macInput.set(receiptsDigest, offset);

  const mac = ccc.bytesFrom(ccc.hashCkb(macInput));
  const payload = new Uint8Array(64);
  payload.set(outPointHash, 0);
  payload.set(mac, 32);
  return payload;
}

export async function mintTripleEntryReceipt(params: {
  tradeId: string;
  merchantLockHash: Hex32;
  supplierIdHash: Hex32;
  invoiceHash: Hex32;
  paymentHash: Hex32;
  usdCents: number;
}): Promise<{
  txHash: Hex32;
  explorerUrl: string;
  cellDataHex: `0x${string}`;
  settledAt: number;
  enforcedByTypeScript: boolean;
}> {
  const client = getCkbClient();
  const hubSigner = getNodeSigner("hub", client);
  const merchantWallet = getPublicWallet("merchant");
  const hubWallet = getPublicWallet("hub");
  const { script: merchantLock } = await ccc.Address.fromString(merchantWallet.address, client);

  const settledAt = Math.floor(Date.now() / 1000);
  const receipt: TripleEntryReceiptData = {
    version: 1,
    merchantLockHash: params.merchantLockHash,
    supplierIdHash: params.supplierIdHash,
    invoiceHash: params.invoiceHash,
    paymentHash: params.paymentHash,
    usdCents: BigInt(params.usdCents),
    settledAt: BigInt(settledAt),
  };

  const receiptBytes = encodeTripleEntryReceipt(receipt);
  const cellDataHex = bytesToHex(receiptBytes);
  const deployed = loadDeployedScripts();

  let enforcedByTypeScript = false;
  let tx: ccc.Transaction;

  if (deployed) {
    enforcedByTypeScript = true;
    const receiptType = ccc.Script.from({
      codeHash: deployed.tripleEntryReceiptType.codeHash,
      hashType: deployed.tripleEntryReceiptType.hashType,
      args: hubWallet.lockHash,
    });
    tx = ccc.Transaction.from({
      cellDeps: [
        ccc.CellDep.from({
          outPoint: deployed.tripleEntryReceiptType.cellDepOutPoint,
          depType: "code",
        }),
      ],
      outputs: [
        {
          capacity: ccc.fixedPointFrom("270"),
          lock: merchantLock,
          type: receiptType,
        },
      ],
      outputsData: [receiptBytes],
    });
    await tx.completeInputsByCapacity(hubSigner);
    const attestation64 = buildReceiptAttestation64(
      hubWallet.lockHash,
      tx.inputs[0].previousOutput,
      receiptBytes,
    );
    tx.setWitnessArgsAt(0, ccc.WitnessArgs.from({ outputType: attestation64 }));
  } else {
    // Anchors the exact 145B TripleEntryReceiptData cell live on CKB Public Testnet
    // even prior to deploying the Type ID script binary (auto-upgrades once deployed-scripts.json exists).
    tx = ccc.Transaction.from({
      outputs: [
        {
          capacity: ccc.fixedPointFrom("220"),
          lock: merchantLock,
        },
      ],
      outputsData: [receiptBytes],
    });
    await tx.completeInputsByCapacity(hubSigner);
  }

  await tx.completeFeeBy(hubSigner, CKB_PRIORITY_FEE_RATE);

  const txHash = (await hubSigner.sendTransaction(tx)) as Hex32;
  await waitTxConfirmed(client, txHash);
  const explorerUrl = `${CKB_TESTNET_EXPLORER}/transaction/${txHash}`;

  traceStore.emitXRay({
    type: "CKB_RECEIPT_ANCHORED",
    badge: "LIVE_TESTNET",
    node: "hub",
    title: `145B TripleEntryReceiptCell Anchored on CKB Testnet`,
    summary: `Immutable 3rd ledger entry minted ($${(params.usdCents / 100).toFixed(2)}) — tx ${txHash.slice(0, 14)}...`,
    txHash,
    explorerUrl,
    paymentHash: params.paymentHash,
    invoiceHash: params.invoiceHash,
    payload: {
      tradeId: params.tradeId,
      txHash,
      explorerUrl,
      dataBytes: receiptBytes.length,
      enforcedByTypeScript,
      usdCents: params.usdCents,
      settledAt,
    },
  });

  return { txHash, explorerUrl, cellDataHex, settledAt, enforcedByTypeScript };
}
