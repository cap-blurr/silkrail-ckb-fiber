/**
 * ARCHITECTURE:
 *   ROLE: Legal China/Hong Kong USD supplier payout adapter interface, production LianLian+BVNK spec, and Sandbox simulator.
 *   CALLED BY: apps/api/src/routes/trades.ts (Step 7 between Fiber Hold lock and preimage reveal).
 *   CALLS: node:crypto, traceStore.
 *   ASSETS & STATE: Validates 32B CKB invoiceHash compliance proof and emits deterministic HK CHATS MT103 settlement proof.
 *   SECURITY INVARIANT: Never sends unverified crypto to Mainland personal accounts; transparently badges simulator as SANDBOX_SIMULATED.
 */

import crypto from "node:crypto";
import type { BankRail, Hex32, VerificationBadge } from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";

export interface ChinaPayoutRequest {
  tradeId: string;
  invoiceHash: Hex32;
  beneficiaryName: string;
  bankRail: BankRail;
  accountNumber: string;
  swiftOrBankCode: string;
  usdCents: bigint;
  fiberPaymentHash: Hex32;
}

export interface ChinaPayoutInitResult {
  adapter: "SandboxChinaBankSimulator" | "LianLianBvnkAdapter";
  payoutRef: string;
  status: "PENDING" | "PROCESSING";
  badge: VerificationBadge;
}

export interface ChinaPayoutStatusResult {
  adapter: "SandboxChinaBankSimulator" | "LianLianBvnkAdapter";
  status: "PENDING" | "SETTLED" | "FAILED";
  chatsReference?: string;
  bankProofHash?: Hex32;
  badge: VerificationBadge;
}

export interface ChinaPayoutAdapter {
  readonly name: "SandboxChinaBankSimulator" | "LianLianBvnkAdapter";
  initiateUsdPayout(req: ChinaPayoutRequest): Promise<ChinaPayoutInitResult>;
  getPayoutStatus(payoutRef: string): Promise<ChinaPayoutStatusResult>;
}

/**
 * Production Rail Specification:
 * Routes Base USDC -> BVNK USD off-ramp -> LianLian Global HK licensed MSO -> HK CHATS / SAFE invoice-matched payout.
 * Uses the AI Commercial Invoice + CKB TripleEntryReceiptCell invoiceHash as bank compliance provenance.
 */
export class LianLianBvnkAdapter implements ChinaPayoutAdapter {
  public readonly name = "LianLianBvnkAdapter" as const;

  async initiateUsdPayout(_req: ChinaPayoutRequest): Promise<ChinaPayoutInitResult> {
    throw new Error(
      "LianLianBvnkAdapter requires production BVNK + LianLian Global KYB credentials. Use SandboxChinaBankSimulator for Testnet demo.",
    );
  }

  async getPayoutStatus(_payoutRef: string): Promise<ChinaPayoutStatusResult> {
    throw new Error("LianLianBvnkAdapter requires production credentials.");
  }
}

export class SandboxChinaBankSimulator implements ChinaPayoutAdapter {
  public readonly name = "SandboxChinaBankSimulator" as const;
  private payouts = new Map<
    string,
    { req: ChinaPayoutRequest; chatsReference: string; bankProofHash: Hex32 }
  >();

  async initiateUsdPayout(req: ChinaPayoutRequest): Promise<ChinaPayoutInitResult> {
    if (!/^0x[0-9a-fA-F]{64}$/.test(req.invoiceHash)) {
      throw new Error("ChinaPayout compliance reject: valid 32-byte blake2b invoiceHash is mandatory.");
    }
    const payoutRef = `CHATS-SIM-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    const chatsReference = `MT103-HK-${Date.now().toString().slice(-6)}-${req.bankRail}`;
    const bankProofHash = `0x${crypto
      .createHash("sha256")
      .update(`${payoutRef}:${chatsReference}:${req.invoiceHash}:${req.usdCents.toString()}:${req.fiberPaymentHash}`)
      .digest("hex")}` as Hex32;

    this.payouts.set(payoutRef, { req, chatsReference, bankProofHash });
    return {
      adapter: this.name,
      payoutRef,
      status: "PROCESSING",
      badge: "SANDBOX_SIMULATED",
    };
  }

  async getPayoutStatus(payoutRef: string): Promise<ChinaPayoutStatusResult> {
    const entry = this.payouts.get(payoutRef);
    if (!entry) {
      return {
        adapter: this.name,
        status: "FAILED",
        badge: "SANDBOX_SIMULATED",
      };
    }

    traceStore.emitXRay({
      type: "CHINA_PAYOUT_SETTLED",
      badge: "SANDBOX_SIMULATED",
      node: "hk-desk",
      title: `HK/China Bank Payout Settled (${entry.req.bankRail})`,
      summary: `SandboxChinaBankSimulator cleared $${(Number(entry.req.usdCents) / 100).toFixed(2)} to ${entry.req.beneficiaryName} (${entry.chatsReference})`,
      invoiceHash: entry.req.invoiceHash,
      paymentHash: entry.req.fiberPaymentHash,
      payload: {
        adapter: this.name,
        payoutRef,
        bankRail: entry.req.bankRail,
        swiftOrBankCode: entry.req.swiftOrBankCode,
        chatsReference: entry.chatsReference,
        bankProofHash: entry.bankProofHash,
        complianceInvoiceHash: entry.req.invoiceHash,
      },
    });

    return {
      adapter: this.name,
      status: "SETTLED",
      chatsReference: entry.chatsReference,
      bankProofHash: entry.bankProofHash,
      badge: "SANDBOX_SIMULATED",
    };
  }
}

export const chinaPayoutAdapter: ChinaPayoutAdapter = new SandboxChinaBankSimulator();
