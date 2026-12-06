/**
 * ARCHITECTURE:
 *   ROLE: Deploys compiled RISC-V CKB scripts (triple-entry-receipt-type & merchant-bond-type) to CKB Testnet with Type ID.
 *   CALLED BY: pnpm --dir scripts run contracts:deploy (Phase 2 deployment step).
 *   CALLS: @ckb-ccc/shell (KnownScript.TypeId, hashTypeId, Transaction.from, completeInputsByCapacity, completeFeeBy, sendTransaction).
 *   ASSETS & STATE: Locks CKB capacity equal to stripped binary size + cell overhead in Type ID cells; writes packages/shared/src/deployed-scripts.json.
 *   SECURITY INVARIANT: Uses hash_type="type" (Type ID = blake2b(Inputs[0] || outputIndex)) so upgrades preserve script identity.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ccc } from "@ckb-ccc/shell";
import {
  CKB_TESTNET_EXPLORER,
  CKB_TESTNET_RPC,
  type DeployedScriptsManifest,
  type Hex32,
} from "@silkrail/shared";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

interface DeployResult {
  codeHash: Hex32;
  hashType: "type";
  typeIdArgs: Hex32;
  cellDepOutPoint: { txHash: Hex32; index: number };
  deployTxHash: Hex32;
  explorerUrl: string;
  binarySizeBytes: number;
}

async function deployWithTypeId(
  client: ccc.ClientPublicTestnet,
  signer: ccc.SignerCkbPrivateKey,
  binaryPath: string,
  label: string,
): Promise<DeployResult> {
  if (!fs.existsSync(binaryPath)) {
    throw new Error(`Missing compiled binary: ${binaryPath}. Run "pnpm contracts:build" first.`);
  }
  const binary = new Uint8Array(fs.readFileSync(binaryPath));
  if (binary.length > 500_000) {
    throw new Error(`${label} binary size ${binary.length} exceeds 500 KB limit.`);
  }

  const { script: lock } = await signer.getRecommendedAddressObj();
  // Placeholder 32-byte Type ID args so CCC computes exact cell capacity before finalizing args
  const placeholderTypeId = await ccc.Script.fromKnownScript(
    client,
    ccc.KnownScript.TypeId,
    `0x${"00".repeat(32)}`,
  );

  const tx = ccc.Transaction.from({
    outputs: [{ lock, type: placeholderTypeId }],
    outputsData: [binary],
  });

  await tx.completeInputsByCapacity(signer);
  if (tx.inputs.length === 0) {
    throw new Error(`No inputs collected when deploying ${label}`);
  }

  const realTypeIdArgs = ccc.hashTypeId(tx.inputs[0], 0);
  const realTypeIdScript = await ccc.Script.fromKnownScript(
    client,
    ccc.KnownScript.TypeId,
    realTypeIdArgs,
  );
  tx.outputs[0].type = realTypeIdScript;
  const codeHash = realTypeIdScript.hash() as Hex32;

  await tx.completeFeeBy(signer, 2000n);

  const txHash = (await signer.sendTransaction(tx)) as Hex32;
  const explorerUrl = `${CKB_TESTNET_EXPLORER}/transaction/${txHash}`;
  console.log(`[${label}] Deployed with Type ID (${binary.length} bytes):`);
  console.log(`  code_hash : ${codeHash}`);
  console.log(`  type_id   : ${realTypeIdArgs}`);
  console.log(`  txHash    : ${txHash}`);
  console.log(`  explorer  : ${explorerUrl}`);
  console.log(`  Waiting for 1 confirmation (up to 180s)...`);
  await client.waitTransaction(txHash, 1, 180_000);
  console.log(`[${label}] Confirmed on CKB Testnet!`);

  return {
    codeHash,
    hashType: "type",
    typeIdArgs: realTypeIdArgs as Hex32,
    cellDepOutPoint: { txHash, index: 0 },
    deployTxHash: txHash,
    explorerUrl,
    binarySizeBytes: binary.length,
  };
}

async function main(): Promise<void> {
  const wallets = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, "fiber-nodes", "wallets.public.json"), "utf8"),
  ) as Array<{ role: string; address: string; lockHash: string }>;
  const hubWallet = wallets.find((w) => w.role === "hub");
  if (!hubWallet) throw new Error("Missing hub wallet in fiber-nodes/wallets.public.json");

  const receiptBin = path.join(ROOT_DIR, "contracts", "build", "release", "triple-entry-receipt-type");
  const bondBin = path.join(ROOT_DIR, "contracts", "build", "release", "merchant-bond-type");

  const client = new ccc.ClientPublicTestnet({ url: CKB_TESTNET_RPC });
  // Deploy contract 1 from hk-desk and contract 2 from merchant to use free CKB cleanly
  const hkKey = fs.readFileSync(path.join(ROOT_DIR, "fiber-nodes", "hk-desk", "ckb", "key"), "utf8").trim();
  const merchKey = fs.readFileSync(path.join(ROOT_DIR, "fiber-nodes", "merchant", "ckb", "key"), "utf8").trim();

  const hkSigner = new ccc.SignerCkbPrivateKey(client, `0x${hkKey}`);
  const merchSigner = new ccc.SignerCkbPrivateKey(client, `0x${merchKey}`);

  const [hkBal, merchBal] = await Promise.all([hkSigner.getBalance(), merchSigner.getBalance()]);
  console.log(`hk-desk CKB  : ${ccc.fixedPointToString(hkBal)}`);
  console.log(`merchant CKB : ${ccc.fixedPointToString(merchBal)}`);

  // Reuse already-committed triple-entry-receipt-type if passed via env, else deploy fresh
  const existingReceiptTx = process.env.EXISTING_RECEIPT_TX as Hex32 | undefined;
  let receiptRes: DeployResult;
  if (existingReceiptTx) {
    const receiptTx = await client.getTransaction(existingReceiptTx);
    if (!receiptTx || receiptTx.status !== "committed" || !receiptTx.transaction.outputs[0]?.type) {
      throw new Error(`EXISTING_RECEIPT_TX ${existingReceiptTx} is not committed with a Type ID output.`);
    }
    const typeScript = receiptTx.transaction.outputs[0].type;
    const binLen = fs.statSync(receiptBin).size;
    receiptRes = {
      codeHash: typeScript.hash() as Hex32,
      hashType: "type",
      typeIdArgs: typeScript.args as Hex32,
      cellDepOutPoint: { txHash: existingReceiptTx, index: 0 },
      deployTxHash: existingReceiptTx,
      explorerUrl: `${CKB_TESTNET_EXPLORER}/transaction/${existingReceiptTx}`,
      binarySizeBytes: binLen,
    };
    console.log(`[triple-entry-receipt-type] Reusing committed Type ID deploy: ${existingReceiptTx}`);
    console.log(`  code_hash : ${receiptRes.codeHash}`);
  } else {
    receiptRes = await deployWithTypeId(client, hkSigner, receiptBin, "triple-entry-receipt-type");
  }
  const bondRes = await deployWithTypeId(client, merchSigner, bondBin, "merchant-bond-type");

  const manifest: DeployedScriptsManifest = {
    network: "testnet",
    deployedAt: new Date().toISOString(),
    deployerAddress: await hkSigner.getRecommendedAddress(),
    orchestratorLockHash: hubWallet.lockHash as Hex32,
    tripleEntryReceiptType: receiptRes,
    merchantBondType: bondRes,
  };

  const outPath = path.join(ROOT_DIR, "packages", "shared", "src", "deployed-scripts.json");
  fs.writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  console.log(`\nWrote deployed manifest: ${outPath}`);
}

main().catch((err) => {
  console.error("Contract deployment failed:", err);
  process.exit(1);
});
