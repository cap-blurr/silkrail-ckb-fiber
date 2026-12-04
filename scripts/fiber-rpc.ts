/**
 * ARCHITECTURE:
 *   ROLE: Typed Fiber v0.10.1 JSON-RPC client wrapping @ckb-ccc/fiber SDK + Hold Invoice RPC.
 *   CALLED BY: scripts/setup-fiber-channels.ts and scripts/e2e-smoke.ts.
 *   CALLS: @ckb-ccc/fiber (FiberSDK + FiberClient) over HTTP JSON-RPC 2.0 to 127.0.0.1:8227/8229/8231.
 *   ASSETS & STATE: Reads/updates Fiber peers, RUSD channels, Hold Invoices, and TLC payments.
 *   SECURITY INVARIANT: Binds strictly to 127.0.0.1; bypasses canary NewInvoiceParams preimage check only for Hold Invoices.
 */

import { FiberClient, FiberSDK, type fiber } from "@ckb-ccc/fiber";
import { ccc } from "@ckb-ccc/shell";
import { FIBER_TESTNET_CURRENCY, RUSD_TESTNET_TYPE_SCRIPT_CCC } from "@silkrail/shared";

export interface HoldInvoiceParams {
  amount: bigint | number | string;
  paymentHash: `0x${string}`;
  description?: string;
  expirySeconds?: number;
  udtTypeScript?: ccc.ScriptLike;
}

export class FiberNodeClient {
  public readonly sdk: FiberSDK;
  public readonly rpc: FiberClient;
  public readonly endpoint: string;

  constructor(endpoint: string, timeoutMs = 15_000) {
    this.endpoint = endpoint;
    this.sdk = new FiberSDK({ endpoint, timeout: timeoutMs });
    this.rpc = new FiberClient({ endpoint, timeout: timeoutMs });
  }

  getNodeInfo(): Promise<fiber.NodeInfo> {
    return this.sdk.getNodeInfo();
  }

  connectPeer(address: string, save = true): Promise<void> {
    return this.sdk.connectPeer({ address, save });
  }

  listPeers(): Promise<fiber.PeerInfo[]> {
    return this.sdk.listPeers();
  }

  listChannels(peerId?: string, includeClosed = false): Promise<fiber.Channel[]> {
    return this.sdk.listChannels({ peerId, includeClosed });
  }

  openRusdChannel(peerId: string, fundingAmountRaw: bigint, isPublic = false): Promise<ccc.Hex> {
    return this.sdk.openChannel({
      peerId,
      fundingAmount: fundingAmountRaw,
      public: isPublic,
      fundingUdtTypeScript: RUSD_TESTNET_TYPE_SCRIPT_CCC,
    });
  }

  /**
   * Creates a Fiber Hold Invoice using payment_hash WITHOUT payment_preimage.
   * Calls FiberClient directly because @ckb-ccc/fiber canary NewInvoiceParams.from requires paymentPreimage.
   */
  async newHoldInvoice(params: HoldInvoiceParams): Promise<fiber.NewInvoiceResult> {
    const amountHex =
      typeof params.amount === "string" && params.amount.startsWith("0x")
        ? params.amount
        : ccc.numToHex(params.amount);

    const payload: Record<string, unknown> = {
      amount: amountHex,
      currency: FIBER_TESTNET_CURRENCY,
      paymentHash: ccc.hexFrom(params.paymentHash),
      description: params.description,
      expiry: params.expirySeconds ?? 3600,
      udtTypeScript: ccc.Script.from(params.udtTypeScript ?? RUSD_TESTNET_TYPE_SCRIPT_CCC),
    };

    return this.rpc.call<fiber.NewInvoiceResult>("new_invoice", [payload]);
  }

  sendPayment(invoice: string): Promise<fiber.PaymentResult> {
    return this.sdk.sendPayment({ invoice });
  }

  getPayment(paymentHash: `0x${string}`): Promise<fiber.PaymentResult> {
    return this.sdk.getPayment(paymentHash);
  }

  getInvoice(paymentHash: `0x${string}`): Promise<fiber.GetInvoiceResult> {
    return this.sdk.getInvoice(paymentHash);
  }

  settleInvoice(paymentHash: `0x${string}`, paymentPreimage: `0x${string}`): Promise<void> {
    return this.sdk.invoice.settleInvoice({
      paymentHash,
      paymentPreimage,
    });
  }

  cancelInvoice(paymentHash: `0x${string}`): Promise<fiber.GetInvoiceResult> {
    return this.sdk.cancelInvoice(paymentHash);
  }
}
