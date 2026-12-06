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

export function getCkbClient(): ccc.ClientPublicTestnet {
  const url = process.env.CKB_RPC_URL || CKB_TESTNET_RPC;
  return new ccc.ClientPublicTestnet({ url });
}

export function loadPublicWallets(): PublicWalletInfo[] {
  const walletsPath = path.join(WORKSPACE_ROOT, "fiber-nodes", "wallets.public.json");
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
  const keyPath = path.join(WORKSPACE_ROOT, "fiber-nodes", role, "ckb", "key");
  if (!fs.existsSync(keyPath)) {
    throw new Error(`Missing private key for role "${role}" at ${keyPath}`);
  }
  const rawHex = fs.readFileSync(keyPath, "utf8").trim().replace(/^0x/i, "");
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
