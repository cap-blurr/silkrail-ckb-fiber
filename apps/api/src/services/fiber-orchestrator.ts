/**
 * ARCHITECTURE:
 *   ROLE: Dual-direction Fiber Network v0.10.1 orchestrator powering (a) Loop 1 checkout sUSD ingress (hub->merchant), (b) Loop 2 Hold Invoice escrow (merchant->hub->hk-desk), and (c) micro-coupons (merchant->hub).
 *   CALLED BY: apps/api/src/routes/trades.ts, checkout-service.ts, repayment-streamer.ts, and /api/health.
 *   CALLS: @ckb-ccc/fiber (FiberClient) over localhost JSON-RPC to merchant (:8227), hub (:8229), hk-desk (:8231).
 *   ASSETS & STATE: Persists sealed Hold preimages in gitignored apps/api/data/preimage-vault.json; executes live Testnet sUSD payments.
 *   SECURITY INVARIANT: Polls hk-desk get_invoice until "Received" before settle_invoice; never leaks preimage over HTTP before bank proof.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FiberClient } from "@ckb-ccc/fiber";
import { ccc } from "@ckb-ccc/shell";
import {
  ACTIVE_FIBER_USD_SCRIPT,
  ACTIVE_FIBER_USD_SYMBOL,
  FIBER_TESTNET_CURRENCY,
  fiberRpcUrl,
  formatRusd,
  isPaymentAsset,
  parseRusd,
  type Hex32,
} from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PREIMAGE_VAULT_FILE = path.resolve(__dirname, "..", "..", "data", "preimage-vault.json");

interface RpcChannel {
  channelId: string;
  pubkey: string;
  state: { stateName: string };
  localBalance: string;
  remoteBalance: string;
  offeredTlcBalance?: string;
  tlcFeeProportionalMillionths?: string;
  fundingUdtTypeScript?: { codeHash: string; hashType: string; args: string };
  isOneWay?: boolean;
  isAcceptor?: boolean;
  enabled: boolean;
}

interface RpcPayment {
  paymentHash: string;
  status: "Created" | "Inflight" | "Success" | "Failed";
  fee: string;
  failedError?: string;
}

class LiveFiberRpc {
  private readonly rpc: FiberClient;
  public readonly endpoint: string;

  constructor(endpoint: string) {
    this.endpoint = endpoint;
    this.rpc = new FiberClient({ endpoint, timeout: 15_000 });
  }

  getNodeInfo(): Promise<{ pubkey: string; nodeName?: string; version: string; peersCount: string }> {
    return this.rpc.call("node_info", []);
  }

  async listChannels(): Promise<RpcChannel[]> {
    const res = await this.rpc.call<{ channels: RpcChannel[] }>("list_channels", [
      { includeClosed: false },
    ]);
    return res.channels ?? [];
  }

  newHoldInvoice(
    amountRaw: bigint,
    paymentHash: Hex32,
    description: string,
  ): Promise<{ invoiceAddress: string }> {
    return this.rpc.call("new_invoice", [
      {
        amount: ccc.numToHex(amountRaw),
        currency: FIBER_TESTNET_CURRENCY,
        paymentHash: ccc.hexFrom(paymentHash),
        hashAlgorithm: "sha256",
        description,
        expiry: ccc.numToHex(3600),
        udtTypeScript: { ...ACTIVE_FIBER_USD_SCRIPT },
      },
    ]);
  }

  newRegularInvoice(
    amountRaw: bigint,
    description: string,
  ): Promise<{ invoiceAddress: string; invoice: { data?: { paymentHash?: Hex32 } } }> {
    return this.rpc.call("new_invoice", [
      {
        amount: ccc.numToHex(amountRaw),
        currency: FIBER_TESTNET_CURRENCY,
        hashAlgorithm: "sha256",
        description,
        expiry: ccc.numToHex(3600),
        udtTypeScript: { ...ACTIVE_FIBER_USD_SCRIPT },
      },
    ]);
  }

  sendPayment(invoice: string): Promise<RpcPayment> {
    return this.rpc.call("send_payment", [{ invoice }]);
  }

  getPayment(paymentHash: Hex32): Promise<RpcPayment> {
    return this.rpc.call("get_payment", [{ paymentHash: ccc.hexFrom(paymentHash) }]);
  }

  getInvoice(
    paymentHash: Hex32,
  ): Promise<{ status: "Open" | "Received" | "Paid" | "Cancelled" | "Expired" }> {
    return this.rpc.call("get_invoice", [{ paymentHash: ccc.hexFrom(paymentHash) }]);
  }

  async settleInvoice(paymentHash: Hex32, paymentPreimage: Hex32): Promise<void> {
    await this.rpc.call("settle_invoice", [
      { paymentHash: ccc.hexFrom(paymentHash), paymentPreimage: ccc.hexFrom(paymentPreimage) },
    ]);
  }

  async cancelInvoice(paymentHash: Hex32): Promise<void> {
    await this.rpc.call("cancel_invoice", [{ paymentHash: ccc.hexFrom(paymentHash) }]);
  }
}

export class FiberOrchestrator {
  private readonly merchant: LiveFiberRpc;
  private readonly hub: LiveFiberRpc;
  private readonly hkDesk: LiveFiberRpc;
  private preimageVault = new Map<Hex32, Hex32>();

  constructor() {
    this.merchant = new LiveFiberRpc(fiberRpcUrl("merchant", process.env));
    this.hub = new LiveFiberRpc(fiberRpcUrl("hub", process.env));
    this.hkDesk = new LiveFiberRpc(fiberRpcUrl("hk-desk", process.env));
    this.loadPreimageVault();
  }

  private loadPreimageVault(): void {
    try {
      if (fs.existsSync(PREIMAGE_VAULT_FILE)) {
        const raw = JSON.parse(fs.readFileSync(PREIMAGE_VAULT_FILE, "utf8")) as Record<string, Hex32>;
        for (const [k, v] of Object.entries(raw)) {
          this.preimageVault.set(k as Hex32, v);
        }
      }
    } catch {
      // Ignore corrupt vault file
    }
  }

  private savePreimageVault(): void {
    try {
      fs.mkdirSync(path.dirname(PREIMAGE_VAULT_FILE), { recursive: true });
      const obj = Object.fromEntries(this.preimageVault.entries());
      const content = `${JSON.stringify(obj, null, 2)}\n`;
      const tmpFile = `${PREIMAGE_VAULT_FILE}.tmp`;
      fs.writeFileSync(tmpFile, content, "utf8");
      try {
        fs.renameSync(tmpFile, PREIMAGE_VAULT_FILE);
      } catch {
        fs.writeFileSync(PREIMAGE_VAULT_FILE, content, "utf8");
        try {
          fs.unlinkSync(tmpFile);
        } catch {
          // Ignore cleanup failure
        }
      }
    } catch {
      // Best-effort persistence
    }
  }

  async getClusterStatus() {
    const entries = [
      { role: "merchant" as const, client: this.merchant },
      { role: "hub" as const, client: this.hub },
      { role: "hk-desk" as const, client: this.hkDesk },
    ];
    const nodes = await Promise.all(
      entries.map(async ({ role, client }) => {
        try {
          const [info, channels] = await Promise.all([
            client.getNodeInfo(),
            client.listChannels(),
          ]);
          const totalLocalRaw = channels.reduce((sum, c) => sum + BigInt(c.localBalance), 0n);
          const totalRemoteRaw = channels.reduce((sum, c) => sum + BigInt(c.remoteBalance), 0n);
          return {
            role,
            online: true,
            endpoint: client.endpoint,
            version: info.version,
            pubkey: info.pubkey,
            totalLocalBalance: formatRusd(totalLocalRaw),
            totalRemoteBalance: formatRusd(totalRemoteRaw),
            channels: channels.map((c) => ({
              channelId: c.channelId,
              peer: c.pubkey,
              peerPubkey: c.pubkey,
              state: c.state.stateName,
              localBalance: formatRusd(BigInt(c.localBalance)),
              remoteBalance: formatRusd(BigInt(c.remoteBalance)),
              outgoing:
                c.enabled &&
                c.state.stateName.replace(/_/g, "").toLowerCase() === "channelready" &&
                !(c.isOneWay && c.isAcceptor),
              availableRaw: (
                BigInt(c.localBalance) - BigInt(c.offeredTlcBalance ?? "0")
              ).toString(),
              feeMillionths: c.tlcFeeProportionalMillionths ?? "0",
              symbol: isPaymentAsset(c.fundingUdtTypeScript)
                ? ACTIVE_FIBER_USD_SYMBOL
                : c.fundingUdtTypeScript
                  ? "UDT"
                  : "CKB",
            })),
          };
        } catch (err) {
          return {
            role,
            online: false,
            endpoint: client.endpoint,
            error: err instanceof Error ? err.message : String(err),
            totalLocalBalance: "0",
            totalRemoteBalance: "0",
            channels: [],
          };
        }
      }),
    );
    return { symbol: ACTIVE_FIBER_USD_SYMBOL, nodes };
  }

  /**
   * Scales trade USD amounts cleanly to Testnet channel units (e.g. $1,250 -> "1.25" sUSD, clamped 0.25..5.00 sUSD)
   * so repeated live hackathon demos never exhaust channel liquidity.
   */
  computeTestnetScaleAmount(usdCents: number): string {
    const scaled = Math.min(5, Math.max(0.25, usdCents / 100_000));
    return scaled.toFixed(2);
  }

  /**
   * Scales retail checkout USD amounts to Testnet Fiber sUSD units ($1,200 -> "1.20" sUSD, clamped 0.10..5.00 sUSD).
   */
  computeCheckoutScaleAmount(usdCents: number): string {
    const scaled = Math.min(5, Math.max(0.1, usdCents / 100_000));
    return scaled.toFixed(2);
  }

  /**
   * Loop 1 Step 4B: Relayer hub (:8229) delivers net sUSD checkout proceeds onto merchant (:8227) Fiber channel in <250ms.
   */
  async deliverCheckoutProceedsToMerchant(
    amountSUsd: string,
    description: string,
  ): Promise<{ paymentHash: Hex32; status: "Success"; latencyMs: number; fee: string }> {
    const start = Date.now();
    const amountRaw = parseRusd(amountSUsd);
    const inv = await this.merchant.newRegularInvoice(amountRaw, description);
    const payRes = await this.hub.sendPayment(inv.invoiceAddress);
    const paymentHash = (payRes.paymentHash || inv.invoice?.data?.paymentHash) as Hex32;

    for (let i = 0; i < 40; i++) {
      const status = await this.hub.getPayment(paymentHash);
      if (status.status === "Success") {
        return {
          paymentHash,
          status: "Success",
          latencyMs: Date.now() - start,
          fee: status.fee,
        };
      }
      if (status.status === "Failed") {
        throw new Error(
          `Fiber checkout ingress (hub->merchant) failed: ${status.failedError ?? "insufficient hub->merchant channel liquidity"}`,
        );
      }
      await sleep(150);
    }
    throw new Error("Timed out waiting for Fiber checkout ingress settlement (hub->merchant).");
  }

  async createSupplierHoldInvoice(
    tradeId: string,
    amountSUsd: string,
    invoiceHash: Hex32,
  ): Promise<{ paymentHash: Hex32; invoiceAddress: string; amountSUsd: string }> {
    const preimageBytes = crypto.randomBytes(32);
    const preimage = `0x${preimageBytes.toString("hex")}` as Hex32;
    const paymentHash = `0x${crypto.createHash("sha256").update(preimageBytes).digest("hex")}` as Hex32;
    this.preimageVault.set(paymentHash, preimage);
    this.savePreimageVault();

    const amountRaw = parseRusd(amountSUsd);
    const res = await this.hkDesk.newHoldInvoice(
      amountRaw,
      paymentHash,
      `silkrail:${tradeId}:${invoiceHash.slice(0, 18)}`,
    );

    traceStore.emitXRay({
      type: "FIBER_HOLD_CREATED",
      badge: "LIVE_TESTNET",
      node: "hk-desk",
      title: `Fiber Hold Invoice Created (${amountSUsd} ${ACTIVE_FIBER_USD_SYMBOL})`,
      summary: `HK Desk locked sha256 payment_hash (preimage sealed until HK bank payout proof)`,
      paymentHash,
      invoiceHash,
      payload: {
        tradeId,
        amountSUsd,
        symbol: ACTIVE_FIBER_USD_SYMBOL,
        currency: FIBER_TESTNET_CURRENCY,
        paymentHash,
        invoiceAddress: res.invoiceAddress,
      },
    });

    return { paymentHash, invoiceAddress: res.invoiceAddress, amountSUsd };
  }

  async lockHoldPayment(
    invoiceAddress: string,
    paymentHash: Hex32,
    invoiceHash: Hex32,
  ): Promise<{ status: "Inflight" }> {
    await this.merchant.sendPayment(invoiceAddress);

    let inflight = false;
    for (let i = 0; i < 30; i++) {
      const pay = await this.merchant.getPayment(paymentHash);
      if (pay.status === "Inflight") {
        inflight = true;
        break;
      }
      if (pay.status === "Failed") {
        throw new Error(`Fiber Hold payment failed: ${pay.failedError ?? "route error"}`);
      }
      await sleep(350);
    }
    if (!inflight) throw new Error("Fiber payment did not enter Inflight TLC state.");

    let received = false;
    for (let i = 0; i < 40; i++) {
      const inv = await this.hkDesk.getInvoice(paymentHash);
      if (inv.status === "Received") {
        received = true;
        break;
      }
      await sleep(300);
    }
    if (!received) throw new Error("HK Desk Hold Invoice did not reach Received state.");

    traceStore.emitXRay({
      type: "FIBER_PAYMENT_INFLIGHT",
      badge: "LIVE_TESTNET",
      node: "merchant",
      title: `Fiber Multi-Hop TLC Locked (Inflight -> Received)`,
      summary: `Funds locked conditionally across merchant -> hub -> hk-desk; NOT settled until bank proof arrives`,
      paymentHash,
      invoiceHash,
      payload: {
        route: "merchant -> hub -> hk-desk",
        merchantPaymentStatus: "Inflight",
        hkDeskInvoiceStatus: "Received",
        paymentHash,
      },
    });

    return { status: "Inflight" };
  }

  /**
   * Pre-flight check executed BEFORE firing any irreversible HK->China bank payout:
   * verifies the HK Desk still holds the sealed preimage and live Fiber invoice in "Received" state.
   */
  async verifyHoldInvoiceReady(paymentHash: Hex32): Promise<void> {
    if (!this.preimageVault.has(paymentHash)) {
      throw new Error(
        `Sealed Fiber preimage missing from HK Desk vault for paymentHash ${paymentHash.slice(0, 14)}...`,
      );
    }
    const invoice = await this.hkDesk.getInvoice(paymentHash);
    if (invoice.status !== "Received") {
      throw new Error(
        `HK Desk Fiber Hold Invoice is "${invoice.status}" (must be "Received" before releasing bank wire).`,
      );
    }
  }

  async settleHoldInvoice(
    paymentHash: Hex32,
    invoiceHash: Hex32,
  ): Promise<{ preimage: Hex32; status: "Success"; fee: string }> {
    const preimage = this.preimageVault.get(paymentHash);
    if (!preimage) {
      throw new Error(`Preimage not found in HK Desk vault for paymentHash ${paymentHash}`);
    }

    await this.hkDesk.settleInvoice(paymentHash, preimage);

    for (let i = 0; i < 40; i++) {
      const pay = await this.merchant.getPayment(paymentHash);
      if (pay.status === "Success") {
        this.preimageVault.delete(paymentHash);
        this.savePreimageVault();
        traceStore.emitXRay({
          type: "FIBER_PREIMAGE_REVEALED",
          badge: "LIVE_TESTNET",
          node: "hk-desk",
          title: `Preimage Revealed — Fiber Hold Settled Atomically`,
          summary: `HK Desk released preimage; multi-hop ${ACTIVE_FIBER_USD_SYMBOL} TLC finalized to Success`,
          paymentHash,
          invoiceHash,
          payload: {
            paymentHash,
            preimage,
            status: pay.status,
            feeRaw: pay.fee,
          },
        });
        return { preimage, status: "Success", fee: pay.fee };
      }
      if (pay.status === "Failed") {
        throw new Error(`Fiber payment failed after settle_invoice: ${pay.failedError ?? "unknown"}`);
      }
      await sleep(300);
    }
    throw new Error("Timed out waiting for Fiber payment Success after settle_invoice.");
  }

  async cancelHoldInvoice(paymentHash: Hex32, invoiceHash: Hex32): Promise<void> {
    const invoice = await this.hkDesk.getInvoice(paymentHash);
    if (invoice.status !== "Cancelled") {
      await this.hkDesk.cancelInvoice(paymentHash);
    }

    let confirmed = false;
    for (let i = 0; i < 40; i++) {
      const [invoiceState, payment] = await Promise.all([
        this.hkDesk.getInvoice(paymentHash),
        this.merchant.getPayment(paymentHash),
      ]);
      if (payment.status === "Success") {
        throw new Error("This payment already settled.");
      }
      if (invoiceState.status === "Cancelled" && payment.status === "Failed") {
        confirmed = true;
        break;
      }
      await sleep(300);
    }
    if (!confirmed) {
      throw new Error("Refund confirmation is pending. Check again shortly.");
    }

    this.preimageVault.delete(paymentHash);
    this.savePreimageVault();

    traceStore.emitXRay({
      type: "FIBER_HOLD_CANCELLED",
      badge: "LIVE_TESTNET",
      node: "hk-desk",
      title: `Fiber Hold Cancelled — Zero-Gas Atomic Refund`,
      summary: `Hold invoice cancelled prior to preimage reveal; 100% of ${ACTIVE_FIBER_USD_SYMBOL} returned to merchant channel`,
      paymentHash,
      invoiceHash,
      payload: { paymentHash, refunded: true },
    });
  }

  /**
   * Direct Pay-As-You-Sell Micro-Coupon Stream:
   * Fires an instant single-hop Fiber sUSD repayment from merchant -> hub in <250ms.
   */
  async sendMicroCouponPayment(
    amountSUsd: string,
    description: string,
  ): Promise<{ paymentHash: Hex32; status: "Success"; latencyMs: number; fee: string }> {
    const start = Date.now();
    const amountRaw = parseRusd(amountSUsd);
    const inv = await this.hub.newRegularInvoice(amountRaw, description);
    const payRes = await this.merchant.sendPayment(inv.invoiceAddress);
    const paymentHash = (payRes.paymentHash || inv.invoice?.data?.paymentHash) as Hex32;

    for (let i = 0; i < 40; i++) {
      const status = await this.merchant.getPayment(paymentHash);
      if (status.status === "Success") {
        return {
          paymentHash,
          status: "Success",
          latencyMs: Date.now() - start,
          fee: status.fee,
        };
      }
      if (status.status === "Failed") {
        throw new Error(`Fiber micro-coupon failed: ${status.failedError ?? "unknown"}`);
      }
      await sleep(150);
    }
    throw new Error("Timed out waiting for Fiber micro-coupon settlement.");
  }
}

export const fiberOrchestrator = new FiberOrchestrator();
