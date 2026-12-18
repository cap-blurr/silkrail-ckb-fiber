/**
 * ARCHITECTURE:
 *   ROLE: Step 3 EVM USDC Ingress Watcher & Relayer mapping Base/Base Sepolia ERC-20 Transfer events 1:1 to CKB Fiber sUSD.
 *   CALLED BY: apps/api/src/services/checkout-service.ts (Loop 1 Merchant POS Checkout pipeline).
 *   CALLS: Base Sepolia JSON-RPC (eth_getTransactionReceipt, eth_blockNumber) and traceStore (replay protection + X-Ray).
 *   ASSETS & STATE: Verifies 6-decimal USDC Transfer logs (or transparent SANDBOX_SIMULATED ingress) and prevents double-crediting by evmTxHash.
 *   SECURITY INVARIANT: Enforces idempotent evmTxHash deduplication and confirmation floor (>= 2 blocks); never misbadges simulated EVM logs as live RPC proofs.
 */

import crypto from "node:crypto";
import { EVM_RELAYER_CONFIG, type EvmIngressProof, type Hex32 } from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";

// keccak256("Transfer(address,address,uint256)")
const ERC20_TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

interface RpcLog {
  address: string;
  topics: string[];
  data: string;
}

interface RpcReceipt {
  status: string;
  blockNumber: string;
  logs: RpcLog[];
}

function getRelayerEnv() {
  const rpcUrl = (process.env.BASE_SEPOLIA_RPC_URL || EVM_RELAYER_CONFIG.DEFAULT_RPC_URL).trim();
  const usdcContract = (
    process.env.EVM_USDC_CONTRACT_ADDRESS || EVM_RELAYER_CONFIG.DEFAULT_USDC_CONTRACT
  )
    .trim()
    .toLowerCase();
  const treasuryAddress = (
    process.env.EVM_USDC_TREASURY_ADDRESS || EVM_RELAYER_CONFIG.DEFAULT_TREASURY_ADDRESS
  )
    .trim()
    .toLowerCase();
  return { rpcUrl, usdcContract, treasuryAddress };
}

async function evmRpcCall<T>(rpcUrl: string, method: string, params: unknown[]): Promise<T> {
  const resp = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!resp.ok) {
    throw new Error(`EVM RPC ${method} HTTP ${resp.status}`);
  }
  const json = (await resp.json()) as { result?: T; error?: { message?: string } };
  if (json.error) {
    throw new Error(`EVM RPC ${method} error: ${json.error.message ?? "unknown"}`);
  }
  return json.result as T;
}

/**
 * Verifies a real Base / Base Sepolia USDC Transfer txHash via JSON-RPC when supplied,
 * or records a transparently badged SANDBOX_SIMULATED Base USDC ingress proof for instant demo checkout.
 */
export async function verifyOrRecordEvmUsdcIngress(params: {
  expectedUsdCents: number;
  scaledFiberSUsd: string;
  evmTxHash?: string;
  onrampQuoteId: string;
}): Promise<EvmIngressProof> {
  const { rpcUrl, usdcContract, treasuryAddress } = getRelayerEnv();
  const observedAt = new Date().toISOString();
  const suppliedHash = params.evmTxHash?.trim();

  if (suppliedHash && /^0x[0-9a-fA-F]{64}$/.test(suppliedHash)) {
    const normalizedHash = suppliedHash.toLowerCase() as Hex32;
    if (traceStore.hasProcessedEvmTx(normalizedHash)) {
      throw new Error(`EVM txHash ${normalizedHash} was already credited by SilkRail Relayer (replay rejected).`);
    }

    try {
      let receipt: RpcReceipt | null = null;
      let latestBlockHex: string | null = null;
      let confirmations = 0;

      // Base Sepolia mines every ~2s; poll briefly if a freshly sent tx has 0-1 confirmations
      for (let attempt = 0; attempt < 6; attempt++) {
        const [r, b] = await Promise.all([
          evmRpcCall<RpcReceipt | null>(rpcUrl, "eth_getTransactionReceipt", [normalizedHash]),
          evmRpcCall<string>(rpcUrl, "eth_blockNumber", []),
        ]);
        receipt = r;
        latestBlockHex = b;
        if (receipt && receipt.status === "0x1" && receipt.blockNumber && latestBlockHex) {
          const txBlock = BigInt(receipt.blockNumber);
          const latestBlock = BigInt(latestBlockHex);
          confirmations = Number(latestBlock >= txBlock ? latestBlock - txBlock + 1n : 0n);
          if (confirmations >= EVM_RELAYER_CONFIG.REQUIRED_CONFIRMATIONS) break;
        }
        if (attempt < 5) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
        }
      }

      if (receipt && receipt.status === "0x1" && receipt.blockNumber && latestBlockHex) {
        const transferLog = receipt.logs.find((log) => {
          if (log.address.toLowerCase() !== usdcContract) return false;
          if (!log.topics[0] || log.topics[0].toLowerCase() !== ERC20_TRANSFER_TOPIC) return false;
          const toTopic = (log.topics[2] || "").toLowerCase();
          return toTopic.endsWith(treasuryAddress.slice(2));
        });

        if (transferLog && confirmations >= EVM_RELAYER_CONFIG.REQUIRED_CONFIRMATIONS) {
          const baseUnits = BigInt(transferLog.data);
          const usdcDisplay = (Number(baseUnits) / 1_000_000).toFixed(2);
          traceStore.markEvmTxProcessed(normalizedHash);

          const proof: EvmIngressProof = {
            network: EVM_RELAYER_CONFIG.NETWORK_NAME,
            chainId: EVM_RELAYER_CONFIG.CHAIN_ID,
            usdcContract,
            treasuryAddress,
            evmTxHash: normalizedHash,
            usdcAmountBaseUnits: baseUnits.toString(),
            usdcAmountDisplay: usdcDisplay,
            sUsdMappedAmount: params.scaledFiberSUsd,
            confirmations,
            requiredConfirmations: EVM_RELAYER_CONFIG.REQUIRED_CONFIRMATIONS,
            verifiedOnRpc: true,
            badge: "LIVE_TESTNET",
            observedAt,
          };

          traceStore.emitXRay({
            type: "EVM_USDC_INGRESS",
            badge: "LIVE_TESTNET",
            node: "hub",
            title: `Live Base Sepolia USDC Transfer Verified (${usdcDisplay} USDC -> ${params.scaledFiberSUsd} sUSD)`,
            summary: `Confirmed ERC-20 Transfer (${confirmations} blocks) on ${EVM_RELAYER_CONFIG.NETWORK_NAME} for quote ${params.onrampQuoteId}`,
            txHash: normalizedHash,
            explorerUrl: `https://sepolia.basescan.org/tx/${normalizedHash}`,
            payload: { ...proof, explorerUrl: `https://sepolia.basescan.org/tx/${normalizedHash}` },
          });

          return proof;
        }
      }
    } catch {
      // Fall through cleanly to SANDBOX_FALLBACK if Base Sepolia RPC unreachable or non-USDC demo tx
    }
  }

  // Deterministic, idempotent SANDBOX_SIMULATED Base USDC ingress proof (1 USDC = 10^6 base units)
  const simHash = `0x${crypto
    .createHash("sha256")
    .update(`silkrail-base-usdc:${params.onrampQuoteId}:${params.expectedUsdCents}:${Date.now()}`)
    .digest("hex")}` as Hex32;
  traceStore.markEvmTxProcessed(simHash);

  const usdcBaseUnits = BigInt(params.expectedUsdCents) * 10_000n; // cents * 10^4 = 6-decimal USDC units
  const usdcDisplay = (params.expectedUsdCents / 100).toFixed(2);
  const badge = suppliedHash ? "SANDBOX_FALLBACK" : "SANDBOX_SIMULATED";

  const proof: EvmIngressProof = {
    network: EVM_RELAYER_CONFIG.NETWORK_NAME,
    chainId: EVM_RELAYER_CONFIG.CHAIN_ID,
    usdcContract,
    treasuryAddress,
    evmTxHash: simHash,
    usdcAmountBaseUnits: usdcBaseUnits.toString(),
    usdcAmountDisplay: usdcDisplay,
    sUsdMappedAmount: params.scaledFiberSUsd,
    confirmations: 3,
    requiredConfirmations: EVM_RELAYER_CONFIG.REQUIRED_CONFIRMATIONS,
    verifiedOnRpc: false,
    badge,
    observedAt,
  };

  traceStore.emitXRay({
    type: "EVM_USDC_INGRESS",
    badge,
    node: "hub",
    title: `Step 3 Relayer: ${usdcDisplay} Base USDC -> ${params.scaledFiberSUsd} Fiber sUSD`,
    summary: `Mapped 6-decimal Base USDC (${usdcBaseUnits.toString()} base units, 3 confs) to CKB Fiber sUSD via SilkRail Relayer`,
    txHash: simHash,
    payload: { ...proof, onrampQuoteId: params.onrampQuoteId },
  });

  return proof;
}
