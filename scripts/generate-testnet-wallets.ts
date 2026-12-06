/**
 * ARCHITECTURE:
 *   ROLE: Generates 3 Testnet secp256k1 wallets and fnn v0.10.1 config.yml files (merchant, hub, hk-desk).
 *   CALLED BY: pnpm --dir scripts run wallets:generate (Phase 1 setup).
 *   CALLS: @ckb-ccc/shell (ClientPublicTestnet, SignerCkbPrivateKey), node:fs, node:crypto.
 *   ASSETS & STATE: Writes gitignored raw 64-hex keys to fiber-nodes/<role>/ckb/key and public info to fiber-nodes/wallets.public.json.
 *   SECURITY INVARIANT: Never writes private keys to public JSON or stdout; key files contain 64 lowercase hex chars without 0x.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ccc } from "@ckb-ccc/shell";
import {
  ACTIVE_FIBER_USD_SYMBOL,
  CKB_TESTNET_RPC,
  FIBER_NODES,
  FIBER_TESTNET_BOOTNODES,
  RUSD_CELL_DEP_TYPE_ID,
  RUSD_TESTNET_TYPE_SCRIPT,
  SUSD_TESTNET_TYPE_SCRIPT,
  XUDT_TESTNET_CELL_DEP_TYPE_ID,
  type FiberNodeRole,
} from "@silkrail/shared";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const FIBER_NODES_DIR = path.join(ROOT_DIR, "fiber-nodes");

interface PublicWalletRecord {
  role: FiberNodeRole;
  announcedName: string;
  address: string;
  lockHash: string;
  rpcUrl: string;
  rpcPort: number;
  p2pPort: number;
}

function buildFnnConfigYaml(role: FiberNodeRole): string {
  const meta = FIBER_NODES[role];
  const bootnodesYaml = FIBER_TESTNET_BOOTNODES.map((addr) => `    - "${addr}"`).join("\n");

  return `fiber:
  listening_addr: "/ip4/127.0.0.1/tcp/${meta.p2pPort}"
  announced_node_name: "${meta.announcedName}"
  bootnode_addrs:
${bootnodesYaml}
  announce_listening_addr: true
  chain: testnet
  scripts:
    - name: FundingLock
      script:
        code_hash: 0x6c67887fe201ee0c7853f1682c0b77c0e6214044c156c7558269390a8afa6d7c
        hash_type: type
        args: 0x
      cell_deps:
        - type_id:
            code_hash: 0x00000000000000000000000000000000000000000000000000545950455f4944
            hash_type: type
            args: 0x3cb7c0304fe53f75bb5727e2484d0beae4bd99d979813c6fc97c3cca569f10f6
        - cell_dep:
            out_point:
              tx_hash: 0x12c569a258dd9c5bd99f632bb8314b1263b90921ba31496467580d6b79dd14a7
              index: 0x0
            dep_type: code
    - name: CommitmentLock
      script:
        code_hash: 0x740dee83f87c6f309824d8fd3fbdd3c8380ee6fc9acc90b1a748438afcdf81d8
        hash_type: type
        args: 0x
      cell_deps:
        - type_id:
            code_hash: 0x00000000000000000000000000000000000000000000000000545950455f4944
            hash_type: type
            args: 0xf7e458887495cf70dd30d1543cad47dc1dfe9d874177bf19291e4db478d5751b
        - cell_dep:
            out_point:
              tx_hash: 0x12c569a258dd9c5bd99f632bb8314b1263b90921ba31496467580d6b79dd14a7
              index: 0x0
            dep_type: code
rpc:
  listening_addr: "127.0.0.1:${meta.rpcPort}"
ckb:
  rpc_url: "${CKB_TESTNET_RPC}"
  udt_whitelist:
    - name: ${ACTIVE_FIBER_USD_SYMBOL}
      script:
        code_hash: ${SUSD_TESTNET_TYPE_SCRIPT.code_hash}
        hash_type: ${SUSD_TESTNET_TYPE_SCRIPT.hash_type}
        args: ${SUSD_TESTNET_TYPE_SCRIPT.args}
      cell_deps:
        - type_id:
            code_hash: ${XUDT_TESTNET_CELL_DEP_TYPE_ID.code_hash}
            hash_type: ${XUDT_TESTNET_CELL_DEP_TYPE_ID.hash_type}
            args: ${XUDT_TESTNET_CELL_DEP_TYPE_ID.args}
      auto_accept_amount: 1000000000
    - name: RUSD
      script:
        code_hash: ${RUSD_TESTNET_TYPE_SCRIPT.code_hash}
        hash_type: ${RUSD_TESTNET_TYPE_SCRIPT.hash_type}
        args: ${RUSD_TESTNET_TYPE_SCRIPT.args}
      cell_deps:
        - type_id:
            code_hash: ${RUSD_CELL_DEP_TYPE_ID.code_hash}
            hash_type: ${RUSD_CELL_DEP_TYPE_ID.hash_type}
            args: ${RUSD_CELL_DEP_TYPE_ID.args}
      auto_accept_amount: 1000000000
services:
  - fiber
  - rpc
  - ckb
`;
}

async function main(): Promise<void> {
  const force = process.argv.includes("--force");
  const client = new ccc.ClientPublicTestnet({ url: CKB_TESTNET_RPC });
  const roles: FiberNodeRole[] = ["merchant", "hub", "hk-desk"];
  const publicRecords: PublicWalletRecord[] = [];

  fs.mkdirSync(FIBER_NODES_DIR, { recursive: true });

  for (const role of roles) {
    const meta = FIBER_NODES[role];
    const nodeDir = path.join(FIBER_NODES_DIR, role);
    const ckbDir = path.join(nodeDir, "ckb");
    const keyPath = path.join(ckbDir, "key");
    const configPath = path.join(nodeDir, "config.yml");

    fs.mkdirSync(ckbDir, { recursive: true });

    let rawHexKey: string;
    if (!force && fs.existsSync(keyPath)) {
      rawHexKey = fs.readFileSync(keyPath, "utf8").trim().replace(/^0x/i, "").toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(rawHexKey)) {
        throw new Error(`Invalid existing key format in ${keyPath}; expected 64 hex chars.`);
      }
    } else {
      rawHexKey = crypto.randomBytes(32).toString("hex");
      fs.writeFileSync(keyPath, rawHexKey, { encoding: "utf8", mode: 0o600 });
    }

    fs.writeFileSync(configPath, buildFnnConfigYaml(role), "utf8");

    const signer = new ccc.SignerCkbPrivateKey(client, `0x${rawHexKey}`);
    const addressObj = await signer.getRecommendedAddressObj();
    const address = addressObj.toString();
    const lockHash = addressObj.script.hash();

    publicRecords.push({
      role,
      announcedName: meta.announcedName,
      address,
      lockHash,
      rpcUrl: `http://127.0.0.1:${meta.rpcPort}`,
      rpcPort: meta.rpcPort,
      p2pPort: meta.p2pPort,
    });
  }

  const publicOutPath = path.join(FIBER_NODES_DIR, "wallets.public.json");
  fs.writeFileSync(publicOutPath, `${JSON.stringify(publicRecords, null, 2)}\n`, "utf8");

  console.log("=== SilkRail CKB Testnet Wallets & fnn v0.10.1 Configs ===");
  for (const rec of publicRecords) {
    const meta = FIBER_NODES[rec.role];
    console.log(`\n[${rec.role.toUpperCase()}] (${rec.announcedName})`);
    console.log(`  Address   : ${rec.address}`);
    console.log(`  LockHash  : ${rec.lockHash}`);
    console.log(`  RPC / P2P : ${rec.rpcUrl} | 127.0.0.1:${rec.p2pPort}`);
    console.log(`  Target    : >= ${meta.minCkb} CKB (claim 10,000 CKB) & >= ${meta.minRusd} RUSD`);
  }

  console.log(`\nPublic manifest written to: ${publicOutPath}`);
  console.log("Private keys stored safely in gitignored fiber-nodes/*/ckb/key (64-hex, no 0x).");
}

main().catch((err) => {
  console.error("Wallet generation failed:", err);
  process.exit(1);
});
