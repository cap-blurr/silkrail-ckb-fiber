/**
 * ARCHITECTURE:
 *   ROLE: Exact fnn v0.10.1 JSON-RPC client built on @ckb-ccc/fiber FiberClient for pubkey/Hold-Invoice/multi-hop support.
 *   CALLED BY: scripts/setup-fiber-channels.ts and apps/api/src/services/fiber-orchestrator.ts (via shared pattern).
 *   CALLS: @ckb-ccc/fiber (FiberClient) over HTTP JSON-RPC 2.0 to 127.0.0.1:8227/8229/8231.
 *   ASSETS & STATE: Manages peers, public sUSD/RUSD channels, Hold Invoices (sha256), and TLC payments.
 *   SECURITY INVARIANT: Binds strictly to 127.0.0.1; passes explicit hash_algorithm="sha256" & omits preimage on Hold Invoices.
 */

import { FiberClient } from "@ckb-ccc/fiber";
import { ccc } from "@ckb-ccc/shell";
import {
  ACTIVE_FIBER_USD_SCRIPT,
  FIBER_TESTNET_CURRENCY,
  type SnakeCaseScript,
} from "@silkrail/shared";

export interface FiberNodeInfo {
  version: string;
  commitHash: string;
  pubkey: string;
  nodeName?: string;
  addresses: string[];
  chainHash: string;
  channelCount: string;
  pendingChannelCount: string;
  peersCount: string;
}

export interface FiberChannel {
  channelId: string;
  isPublic: boolean;
  channelOutpoint?: string;
  pubkey: string;
  fundingUdtTypeScript?: {
    codeHash: string;
    hashType: string;
    args: string;
  };
  state: {
    stateName: string;
    stateFlags?: string;
  };
  localBalance: string;
  offeredTlcBalance: string;
  remoteBalance: string;
  receivedTlcBalance: string;
  enabled: boolean;
}

export interface FiberPaymentResult {
  paymentHash: string;
  status: "Created" | "Inflight" | "Success" | "Failed";
  createdAt: string;
  lastUpdatedAt: string;
  failedError?: string;
  fee: string;
}

export interface HoldInvoiceParams {
  amount: bigint | number | string;
  paymentHash: `0x${string}`;
  description?: string;
  expirySeconds?: number;
  udtTypeScript?: SnakeCaseScript;
}

export interface RegularInvoiceParams {
  amount: bigint | number | string;
  description?: string;
  expirySeconds?: number;
  udtTypeScript?: SnakeCaseScript;
}

export class FiberNodeClient {
  public readonly rpc: FiberClient;
  public readonly endpoint: string;

  constructor(endpoint: string, timeoutMs = 20_000) {
    this.endpoint = endpoint;
    this.rpc = new FiberClient({ endpoint, timeout: timeoutMs });
  }

  getNodeInfo(): Promise<FiberNodeInfo> {
    return this.rpc.call<FiberNodeInfo>("node_info", []);
  }

  async connectPeer(address: string, save = true): Promise<void> {
    await this.rpc.call<null>("connect_peer", [{ address, save }]);
  }

  async listPeers(): Promise<Array<{ pubkey: string; address: string }>> {
    const res = await this.rpc.call<{ peers: Array<{ pubkey: string; address: string }> }>(
      "list_peers",
      [],
    );
    return res.peers ?? [];
  }

  async listChannels(pubkey?: string, includeClosed = false): Promise<FiberChannel[]> {
    const params: Record<string, unknown> = { includeClosed };
    if (pubkey) params.pubkey = pubkey;
    const res = await this.rpc.call<{ channels: FiberChannel[] }>("list_channels", [params]);
    return res.channels ?? [];
  }

  async openUsdChannel(
    pubkey: string,
    fundingAmountRaw: bigint,
    isPublic = true,
  ): Promise<{ temporaryChannelId: string }> {
    return this.rpc.call<{ temporaryChannelId: string }>("open_channel", [
      {
        pubkey,
        fundingAmount: ccc.numToHex(fundingAmountRaw),
        public: isPublic,
        fundingUdtTypeScript: { ...ACTIVE_FIBER_USD_SCRIPT },
      },
    ]);
  }

  async newHoldInvoice(
    params: HoldInvoiceParams,
  ): Promise<{ invoiceAddress: string; invoice: Record<string, unknown> }> {
    const amountHex =
      typeof params.amount === "string" && params.amount.startsWith("0x")
        ? params.amount
        : ccc.numToHex(params.amount);

    const payload: Record<string, unknown> = {
      amount: amountHex,
      currency: FIBER_TESTNET_CURRENCY,
      paymentHash: ccc.hexFrom(params.paymentHash),
      hashAlgorithm: "sha256",
      description: params.description,
      expiry: ccc.numToHex(params.expirySeconds ?? 3600),
      udtTypeScript: { ...(params.udtTypeScript ?? ACTIVE_FIBER_USD_SCRIPT) },
    };

    return this.rpc.call<{ invoiceAddress: string; invoice: Record<string, unknown> }>(
      "new_invoice",
      [payload],
    );
  }

  async newInvoice(
    params: RegularInvoiceParams,
  ): Promise<{ invoiceAddress: string; invoice: Record<string, unknown> }> {
    const amountHex =
      typeof params.amount === "string" && params.amount.startsWith("0x")
        ? params.amount
        : ccc.numToHex(params.amount);

    const payload: Record<string, unknown> = {
      amount: amountHex,
      currency: FIBER_TESTNET_CURRENCY,
      hashAlgorithm: "sha256",
      description: params.description,
      expiry: ccc.numToHex(params.expirySeconds ?? 3600),
      udtTypeScript: { ...(params.udtTypeScript ?? ACTIVE_FIBER_USD_SCRIPT) },
    };

    return this.rpc.call<{ invoiceAddress: string; invoice: Record<string, unknown> }>(
      "new_invoice",
      [payload],
    );
  }

  sendPayment(invoice: string): Promise<FiberPaymentResult> {
    return this.rpc.call<FiberPaymentResult>("send_payment", [{ invoice }]);
  }

  getPayment(paymentHash: `0x${string}`): Promise<FiberPaymentResult> {
    return this.rpc.call<FiberPaymentResult>("get_payment", [
      { paymentHash: ccc.hexFrom(paymentHash) },
    ]);
  }

  getInvoice(
    paymentHash: `0x${string}`,
  ): Promise<{ invoiceAddress: string; status: "Open" | "Received" | "Paid" | "Cancelled" | "Expired" }> {
    return this.rpc.call("get_invoice", [{ paymentHash: ccc.hexFrom(paymentHash) }]);
  }

  async settleInvoice(paymentHash: `0x${string}`, paymentPreimage: `0x${string}`): Promise<void> {
    await this.rpc.call<null>("settle_invoice", [
      {
        paymentHash: ccc.hexFrom(paymentHash),
        paymentPreimage: ccc.hexFrom(paymentPreimage),
      },
    ]);
  }

  cancelInvoice(paymentHash: `0x${string}`): Promise<Record<string, unknown>> {
    return this.rpc.call<Record<string, unknown>>("cancel_invoice", [
      { paymentHash: ccc.hexFrom(paymentHash) },
    ]);
  }
}
