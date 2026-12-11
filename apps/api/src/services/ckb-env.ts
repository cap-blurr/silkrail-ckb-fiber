/**
 * ARCHITECTURE:
 *   ROLE: Loads local node wallets/keys and manages live @ckb-ccc/shell Testnet clients & deployed script manifest.
 *   CALLED BY: apps/api/src/services/{ckb-receipt,credit-engine,bond-service,pool-allocator}.ts.
 *   CALLS: @ckb-ccc/shell (ClientPublicTestnet, SignerCkbPrivateKey), node:fs.
 *   ASSETS & STATE: Reads fiber-nodes/wallets.public.json, gitignored fiber-nodes/<role>/ckb/key, and optional deployed-scripts.json.
 *   SECURITY INVARIANT: Private keys remain strictly server-side in memory and are never returned over HTTP routes.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ccc } from "@ckb-ccc/shell";
import {
  CKB_TESTNET_RPC,
  type DeployedScriptsManifest,
  type FiberNodeRole,
  type Hex32,
} from "@silkrail/shared";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const WORKSPACE_ROOT = path.resolve(__dirname, "..", "..", "..", "..");

export interface PublicWalletInfo {
  role: FiberNodeRole;
  announcedName: string;
  address: string;
  lockHash: Hex32;
  rpcUrl: string;
  rpcPort: number;
  p2pPort: number;
}

export const CKB_PRIORITY_FEE_RATE = 2000n;
export const CKB_TX_WAIT_TIMEOUT_MS = 180_000;

export async function waitTxConfirmed(
  client: ccc.ClientPublicTestnet,
  txHash: Hex32,
  timeoutMs = CKB_TX_WAIT_TIMEOUT_MS,
): Promise<void> {
  await client.waitTransaction(txHash, 1, timeoutMs);
}

export function getCkbClient(): ccc.ClientPublicTestnet {
  const url = (process.env.CKB_RPC_URL || "").trim() || CKB_TESTNET_RPC;
  return new ccc.ClientPublicTestnet({ url });
}

export function loadPublicWallets(): PublicWalletInfo[] {
  const walletsPath = process.env.SILKRAIL_WALLETS_FILE || path.join(WORKSPACE_ROOT, "fiber-nodes", "wallets.public.json");
  if (!fs.existsSync(walletsPath)) {
    throw new Error(`Missing ${walletsPath}. Run "pnpm --dir scripts run wallets:generate" first.`);
  }
  return JSON.parse(fs.readFileSync(walletsPath, "utf8")) as PublicWalletInfo[];
}

export function getPublicWallet(role: FiberNodeRole): PublicWalletInfo {
  const found = loadPublicWallets().find((w) => w.role === role);
  if (!found) throw new Error(`Wallet role "${role}" not found in wallets.public.json`);
  return found;
}

export function getNodeSigner(
  role: FiberNodeRole,
  client = getCkbClient(),
): ccc.SignerCkbPrivateKey {
  const keyPath = (role === "hub" && process.env.SILKRAIL_HUB_SIGNING_KEY_FILE) ||
    path.join(WORKSPACE_ROOT, "fiber-nodes", role, "ckb", "key");
  if (!fs.existsSync(keyPath)) {
    throw new Error(`Missing private key for role "${role}" at ${keyPath}`);
  }
  const rawHex = fs.readFileSync(keyPath, "utf8").trim().replace(/^0x/i, "");
  if (!/^[0-9a-f]{64}$/i.test(rawHex)) {
    throw new Error("The API signer requires a server-side raw CKB key file for the configured wallet.");
  }
  return new ccc.SignerCkbPrivateKey(client, `0x${rawHex}`);
}

export function loadDeployedScripts(): DeployedScriptsManifest | null {
  const manifestPath = path.join(
    WORKSPACE_ROOT,
    "packages",
    "shared",
    "src",
    "deployed-scripts.json",
  );
  if (!fs.existsSync(manifestPath)) {
    return null;
  }
  return JSON.parse(fs.readFileSync(manifestPath, "utf8")) as DeployedScriptsManifest;
}


export async function checkReceiptSigner(merchantLockHash: Hex32): Promise<void> {
  if (!loadDeployedScripts()) throw new Error("The receipt deployment manifest is missing.");
  const signer = getNodeSigner("hub");
  const signerLock = (await signer.getRecommendedAddressObj()).script.hash();
  if (signerLock !== getPublicWallet("hub").lockHash) {
    throw new Error("Receipt signing key does not match the configured hub wallet.");
  }
  const merchant = getPublicWallet("merchant");
  const address = await ccc.Address.fromString(merchant.address, signer.client);
  if (merchantLockHash !== merchant.lockHash || address.script.hash() !== merchantLockHash) {
    throw new Error("This quote belongs to a different merchant wallet.");
  }
}
