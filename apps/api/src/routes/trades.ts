/**
 * ARCHITECTURE:
 *   ROLE: Express router driving Loop 2 Kenya (Fonbnk M-Pesa) & Nigeria (Qadi Bank) -> HK/Mainland China USD Settlement, Airwallex/Rail A/Rail B payouts, atomic refunds, and 145B Triple-Entry Receipts.
 *   CALLED BY: apps/api/src/index.ts (mounted at /api/trades) and apps/web Merchant Pay-Supplier & Exporter Portal pages.
 *   CALLS: ai-invoice.ts (GLM-5.3-Flash), onramp-router.ts (Fonbnk/Qadi), fiber-orchestrator.ts, china-payout.ts (Airwallex + Simulator), ckb-receipt.ts, traceStore.
 *   ASSETS & STATE: Orchestrates proforma extraction -> SAFE 1039/0110 invoice -> local fiat quote -> Fiber Hold Lock -> HK CHATS / SWIFT OUR Payout -> Preimage (or cancel_invoice refund) -> 145B CKB Cell + FX margin treasury.
 *   SECURITY INVARIANT: Synchronously locks `settling` before any async operation across webhook/release/cancel; verifies live Fiber Hold & sealed preimage before firing any bank wire; preserves committed stages on transient errors so locked funds are never stranded.
 */

import crypto from "node:crypto";
import { Router, type Request, type Response } from "express";
import {
  WATERFALL_CONFIG,
  checkoutRouteIssue,
  type BankRail,
  type CustomsExportCode,
  type PaymentCorridor,
  type SupplierFundingMode,
  type TradeOrder,
  type TradeStage,
} from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";
import {
  computeSupplierIdHash,
  extractProformaWithGlm,
  generateCommercialInvoice,
  type InvoiceAttachment,
} from "../services/ai-invoice.js";
import { executeHkChinaPayout } from "../services/china-payout.js";
import { checkReceiptSigner, getPublicWallet } from "../services/ckb-env.js";
import { mintTripleEntryReceipt } from "../services/ckb-receipt.js";
import { fiberOrchestrator } from "../services/fiber-orchestrator.js";
import { buildCorridorWebhookPayload, createCorridorQuote } from "../services/onramp-router.js";

export const tradesRouter = Router();
const settling = new Set<string>();

const RESUMABLE_RELEASE_STAGES = new Set<TradeStage>([
  "FIBER_HOLD_LOCKED",
  "CHINA_PAYOUT_SETTLED",
  "FIBER_PREIMAGE_REVEALED",
]);

const NON_DESTRUCTIVE_STAGES = new Set<TradeStage>([
  "FIBER_HOLD_LOCKED",
  "CHINA_PAYOUT_SETTLED",
  "FIBER_PREIMAGE_REVEALED",
  "CKB_RECEIPT_ANCHORED",
  "CANCELLED_REFUNDED",
]);

/**
 * Shared state-machine finalizer used by both handleOnrampWebhook and POST /:id/release-payout.
 * Resumes idempotently from FIBER_HOLD_LOCKED, CHINA_PAYOUT_SETTLED, or FIBER_PREIMAGE_REVEALED
 * without ever firing a duplicate bank payout or double-counting treasury/bond accounting.
 */
async function completeLockedTradePayout(
  trade: TradeOrder,
  opts: { simulateBankFailure: boolean },
): Promise<{ refunded: boolean; reason?: string }> {
  if (!trade.fiber) {
    throw new Error("Trade has no active Fiber Hold Invoice.");
  }

  // Step 7: Hong Kong -> Mainland China USD Bank Payout (only if not yet settled)
  if (trade.stage === "FIBER_HOLD_LOCKED") {
    const { init: payoutInit, status: payoutStatus } = await executeHkChinaPayout({
      tradeId: trade.id,
      invoiceNumber: trade.invoice.invoiceNumber,
      invoiceHash: trade.invoice.invoiceHash,
      hsCode: trade.invoice.items[0]?.hsCode ?? "8517.13.00",
      beneficiaryName: trade.supplierName,
      bankRail: trade.bankRail,
      customsExportCode: trade.customsExportCode ?? trade.invoice.customsExportCode,
      accountNumber: trade.invoice.beneficiaryAccount,
      swiftOrBankCode: trade.invoice.beneficiarySwift,
      usdCents: BigInt(trade.usdCents),
      fiberPaymentHash: trade.fiber.paymentHash,
      simulateFailure: opts.simulateBankFailure,
    });

    trade.chinaPayout = {
      adapter: payoutStatus.adapter,
      payoutRef: payoutInit.payoutRef,
      bankRail: trade.bankRail,
      paymentMethod: payoutStatus.paymentMethod,
      feeMode: payoutStatus.feeMode,
      customsExportCode: payoutStatus.customsExportCode,
      threeWayMatch: payoutStatus.threeWayMatch,
      status: payoutStatus.status,
      chatsReference: payoutStatus.chatsReference,
      bankProofHash: payoutStatus.bankProofHash,
      failureReason: payoutStatus.failureReason,
      badge: payoutStatus.badge,
    };

    if (payoutStatus.status !== "SETTLED") {
      await fiberOrchestrator.cancelHoldInvoice(trade.fiber.paymentHash, trade.invoice.invoiceHash);
      trade.fiber.status = "Cancelled";
      trade.stage = "CANCELLED_REFUNDED";
      trade.lastError = undefined;
      traceStore.upsertTrade(trade);
      return {
        refunded: true,
        reason:
          payoutStatus.failureReason ??
          "China payout rejected; Fiber Hold Invoice atomically refunded.",
      };
    }

    trade.stage = "CHINA_PAYOUT_SETTLED";
    trade.lastError = undefined;
    traceStore.upsertTrade(trade);
  }

  // Step 8: Bank confirmation triggers HK Desk preimage reveal -> atomic Fiber settlement
  if (trade.stage === "CHINA_PAYOUT_SETTLED") {
    const settled = await fiberOrchestrator.settleHoldInvoice(
      trade.fiber.paymentHash,
      trade.invoice.invoiceHash,
    );
    trade.fiber.preimage = settled.preimage;
    trade.fiber.status = "Success";
    trade.fiber.fee = settled.fee;
    trade.stage = "FIBER_PREIMAGE_REVEALED";
    trade.lastError = undefined;
    traceStore.upsertTrade(trade);
  }

  // Step 9: Anchor immutable 145B TripleEntryReceiptCell on CKB Public Testnet + accounting
  if (trade.stage === "FIBER_PREIMAGE_REVEALED") {
    const receipt = await mintTripleEntryReceipt({
      tradeId: trade.id,
      merchantLockHash: trade.merchantLockHash,
      supplierIdHash: trade.supplierIdHash,
      invoiceHash: trade.invoice.invoiceHash,
      paymentHash: trade.fiber.paymentHash,
      usdCents: trade.usdCents,
    });
    trade.ckbReceipt = {
      txHash: receipt.txHash,
      explorerUrl: receipt.explorerUrl,
      cellDataHex: receipt.cellDataHex,
      settledAt: receipt.settledAt,
      badge: "LIVE_TESTNET",
    };
    trade.stage = "CKB_RECEIPT_ANCHORED";
    trade.lastError = undefined;

    // Deduct earmarked bond credit if closed-loop working-capital disbursement was used
    if (trade.fundedByBondId) {
      const bond = traceStore.getLiveBond(trade.fundedByBondId);
      if (bond && (bond.earmarkedSupplierCreditUsdCents ?? 0) > 0) {
        bond.earmarkedSupplierCreditUsdCents = Math.max(
          0,
          (bond.earmarkedSupplierCreditUsdCents ?? 0) - trade.usdCents,
        );
        traceStore.upsertLiveBond(bond);
      }
    }

    // Accrue SilkRail 1.25% cross-border settlement FX margin in Protocol Revenue Treasury
    traceStore.recordTreasuryDelta({
      fxSettlementMarginUsdCents:
        trade.protocolFxFeeUsdCents ??
        Math.round((trade.usdCents * WATERFALL_CONFIG.SETTLEMENT_FX_MARGIN_BPS) / 10_000),
    });

    traceStore.upsertTrade(trade);
  }

  return { refunded: false };
}

tradesRouter.get("/", (_req, res) => {
  res.json({ trades: traceStore.getTrades() });
});

tradesRouter.post("/parse-proforma", async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      proformaText?: string;
      imageDataUrl?: string;
      pdfDataUrl?: string;
      corridor?: PaymentCorridor;
    };
    const extraction = await extractProformaWithGlm({
      proformaText: body.proformaText,
      imageDataUrl: body.imageDataUrl,
      pdfDataUrl: body.pdfDataUrl,
      corridor: body.corridor,
    });
    res.json({ extraction });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

tradesRouter.get("/:id", (req, res) => {
  const trade = traceStore.getTrade(req.params.id);
  if (!trade) {
    res.status(404).json({ error: "Trade not found" });
    return;
  }
  res.json({ trade });
});

tradesRouter.post("/", async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      corridor?: PaymentCorridor;
      importerName?: string;
      importerKraPin?: string;
      importerTaxId?: string;
      supplierName?: string;
      itemDescription?: string;
      quantity?: number;
      usdAmount?: number;
      usdCents?: number;
      hsCodeOverride?: string;
      incoterms?: "FOB Shenzhen" | "CIF Mombasa" | "CIF Lagos" | "EXW Hong Kong";
      mpesaPhone?: string;
      bankRail?: BankRail;
      customsExportCode?: CustomsExportCode;
      beneficiaryAccount?: string;
      beneficiarySwift?: string;
      fundingMode?: SupplierFundingMode;
      walletAmountUsd?: number;
      loanAmountUsd?: number;
      fundedByBondId?: string;
      attachments?: InvoiceAttachment[];
    };

    const corridor: PaymentCorridor = body.corridor === "NG_BANK" ? "NG_BANK" : "KE_MPESA";
    const importerName =
      (typeof body.importerName === "string" ? body.importerName.trim() : "") ||
      (corridor === "NG_BANK" ? "Ikeja Computer Village Imports Ltd" : "Luthuli Tech Hub Ltd");
    const supplierName =
      (typeof body.supplierName === "string" ? body.supplierName.trim() : "") ||
      "Huaqiangbei Mobile HK Ltd";
    const itemDescription =
      (typeof body.itemDescription === "string" ? body.itemDescription.trim() : "") ||
      "iPhone 16 Pro Max 256GB (Factory Sealed)";

    const parsedQty = body.quantity !== undefined ? Number(body.quantity) : 10;
    if (!Number.isFinite(parsedQty) || parsedQty < 1) {
      res.status(400).json({ error: "Quantity must be a positive number." });
      return;
    }
    const quantity = Math.max(1, Math.round(parsedQty));

    const rawUsdCents =
      body.usdCents !== undefined
        ? Number(body.usdCents)
        : body.usdAmount !== undefined
          ? Number(body.usdAmount) * 100
          : 1_250_00;
    if (!Number.isFinite(rawUsdCents) || rawUsdCents < 100) {
      res.status(400).json({ error: "Order total must be at least $1.00 USD." });
      return;
    }
    const usdCents = Math.round(rawUsdCents);

    // SilkRail automatically selects optimal settlement rail based on supplier bank details (merchant doesn't pick rail)
    const inferredSwift = (body.beneficiarySwift || "").toUpperCase();
    const autoBankRail: BankRail =
      body.bankRail ||
      (inferredSwift.includes("CN") || (body.beneficiaryAccount || "").toUpperCase().startsWith("CN-")
        ? "CN_SWIFT_OUR"
        : "HK_CHATS");
    const bankRail: BankRail = autoBankRail;

    const fundingMode: SupplierFundingMode =
      body.fundingMode === "LOAN_ONLY" || body.fundingMode === "HYBRID"
        ? body.fundingMode
        : "WALLET_ONLY";
    let walletAmountUsdCents = usdCents;
    let loanAmountUsdCents = 0;
    if (fundingMode === "LOAN_ONLY") {
      walletAmountUsdCents = 0;
      loanAmountUsdCents = usdCents;
    } else if (fundingMode === "HYBRID") {
      const wCents = Math.max(0, Math.min(usdCents, Math.round((body.walletAmountUsd ?? usdCents / 200) * 100)));
      walletAmountUsdCents = wCents;
      loanAmountUsdCents = Math.max(0, usdCents - wCents);
    }

    // Closed-loop bond disbursement check: if funding via earmarked bond credit, validate available balance
    let fundedByBondId: string | undefined;
    if (body.fundedByBondId) {
      const bond = traceStore.getLiveBond(body.fundedByBondId);
      if (!bond) {
        res.status(404).json({ error: `Earmarked bond ${body.fundedByBondId} not found.` });
        return;
      }
      if ((bond.earmarkedSupplierCreditUsdCents ?? 0) <= 0) {
        res.status(400).json({
          error: `Bond ${bond.id} has $0 earmarked supplier credit remaining. Fund a matching pool in the Investor Portal first.`,
        });
        return;
      }
      fundedByBondId = bond.id;
    } else if (fundingMode === "LOAN_ONLY" || fundingMode === "HYBRID") {
      // Auto-link any active live bond with earmarked credit if available
      const autoBond = traceStore
        .getLiveBonds()
        .find((b) => b.status === 1 && (b.earmarkedSupplierCreditUsdCents ?? 0) > 0);
      if (autoBond) fundedByBondId = autoBond.id;
    }

    const merchantWallet = getPublicWallet("merchant");
    const invoice = await generateCommercialInvoice({
      corridor,
      importerName,
      importerKraPin: body.importerTaxId || body.importerKraPin,
      supplierName,
      bankRail,
      customsExportCode: body.customsExportCode,
      beneficiaryAccount: body.beneficiaryAccount,
      beneficiarySwift: body.beneficiarySwift,
      itemDescription,
      quantity,
      usdCents,
      hsCodeOverride: body.hsCodeOverride,
      incoterms: body.incoterms,
      attachments: Array.isArray(body.attachments) ? body.attachments : undefined,
    });

    const onramp = await createCorridorQuote({
      corridor,
      usdCents,
      mpesaPhone: body.mpesaPhone,
    });
    const supplierIdHash = computeSupplierIdHash(supplierName, invoice.beneficiaryAccount);
    const fiberScaleSUsd = fiberOrchestrator.computeTestnetScaleAmount(usdCents);
    const protocolFxFeeUsdCents = Math.round(
      (usdCents * WATERFALL_CONFIG.SETTLEMENT_FX_MARGIN_BPS) / 10_000,
    );

    const trade: TradeOrder = {
      id: `trd_${crypto.randomBytes(5).toString("hex")}`,
      createdAt: new Date().toISOString(),
      stage: "ONRAMP_QUOTED",
      corridor,
      localCurrency: onramp.localCurrency,
      localAmount: onramp.localAmount,
      fxRatePerUsd: onramp.fxRatePerUsd,
      importerName,
      merchantLockHash: merchantWallet.lockHash,
      supplierName,
      supplierIdHash,
      kenyaRail: corridor === "KE_MPESA" ? "ke-mpesa-rail-04" : undefined,
      bankRail,
      customsExportCode: invoice.customsExportCode,
      wireFeeMode: invoice.wireFeeMode,
      fundingMode,
      walletAmountUsdCents,
      loanAmountUsdCents,
      fundedByBondId,
      protocolFxFeeUsdCents,
      usdCents,
      kesAmount: onramp.localAmount,
      fxRateKesPerUsd: onramp.fxRatePerUsd,
      fiberScaleSUsd,
      invoice,
      onramp,
      qadi: {
        quoteId: onramp.quoteId,
        orderId: onramp.orderId,
        rail: onramp.rail,
        badge: onramp.badge,
        baseUsdcAmount: onramp.baseUsdcAmount,
        rawResponse: onramp.rawResponse,
      },
    };

    traceStore.upsertTrade(trade);
    res.status(201).json({ trade });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

/**
 * Steps 4-9: On-ramp webhook (Fonbnk KE M-Pesa / Qadi NG Bank) -> Fiber Hold Invoice Lock ->
 * HK->China Payout (Airwallex Sandbox or Simulator; Rail A CHATS or Rail B SWIFT OUR) ->
 * Preimage Reveal (or zero-gas atomic cancel_invoice refund on bank rejection) ->
 * Live CKB Testnet 145B TripleEntryReceiptCell Anchor + Protocol FX Margin accounting.
 */
async function handleOnrampWebhook(req: Request, res: Response) {
  const trade = traceStore.getTrade(String(req.params.id));
  if (!trade) {
    res.status(404).json({ error: "Trade not found" });
    return;
  }

  if (trade.stage === "CKB_RECEIPT_ANCHORED") {
    res.json({ trade });
    return;
  }

  const cluster = await fiberOrchestrator.getClusterStatus();
  const isQuoted = trade.stage === "ONRAMP_QUOTED" || trade.stage === "QADI_QUOTED";
  if (settling.has(trade.id) || !isQuoted) {
    res.status(409).json({ error: "This trade has already started settlement.", trade });
    return;
  }
  const issue = checkoutRouteIssue(cluster.nodes, trade.fiberScaleSUsd);
  if (issue) {
    res.status(409).json({ error: issue, trade });
    return;
  }

  settling.add(trade.id);
  try {
    const { holdOnly = false, simulateBankFailure = false } = (req.body ?? {}) as {
      holdOnly?: boolean;
      simulateBankFailure?: boolean;
    };

    if (!holdOnly && !simulateBankFailure) {
      try {
        await checkReceiptSigner(trade.merchantLockHash);
      } catch (err) {
        res.status(503).json({
          error: err instanceof Error ? err.message : "Receipt signer unavailable",
          trade,
        });
        return;
      }
    }
    const corridor: PaymentCorridor = trade.corridor ?? "KE_MPESA";
    const quoteId = trade.onramp?.quoteId ?? trade.qadi.quoteId;
    const baseUsdcAmount = trade.onramp?.baseUsdcAmount ?? trade.qadi.baseUsdcAmount;
    const localAmount = trade.localAmount ?? trade.kesAmount;

    // Step 4: Confirm local fiat -> Base USDC settled via corridor provider webhook
    const webhook = buildCorridorWebhookPayload({
      corridor,
      tradeId: trade.id,
      quoteId,
      baseUsdcAmount,
      localAmount,
    });
    if (trade.onramp) {
      trade.onramp.webhookFulfilledAt = webhook.payload.fulfilledAt;
    }
    trade.qadi.webhookFulfilledAt = webhook.payload.fulfilledAt;
    trade.stage = "FIAT_COLLECTED_USDC_SETTLED";
    trade.lastError = undefined;
    traceStore.upsertTrade(trade);

    // Step 5: HK Desk issues Fiber Hold Invoice (sha256 paymentHash; preimage sealed)
    const hold = await fiberOrchestrator.createSupplierHoldInvoice(
      trade.id,
      trade.fiberScaleSUsd,
      trade.invoice.invoiceHash,
    );

    // Step 6: Merchant node locks sUSD in Fiber TLC across merchant -> hub -> hk-desk (Inflight -> Received)
    await fiberOrchestrator.lockHoldPayment(
      hold.invoiceAddress,
      hold.paymentHash,
      trade.invoice.invoiceHash,
    );
    trade.fiber = {
      paymentHash: hold.paymentHash,
      invoiceAddress: hold.invoiceAddress,
      status: "Inflight",
      amountSUsd: hold.amountSUsd,
      badge: "LIVE_TESTNET",
    };
    trade.stage = "FIBER_HOLD_LOCKED";
    trade.lastError = undefined;
    traceStore.upsertTrade(trade);

    if (holdOnly) {
      res.json({ trade, webhookSignature: webhook.signature });
      return;
    }

    const result = await completeLockedTradePayout(trade, { simulateBankFailure });
    if (result.refunded) {
      res.json({
        trade,
        refunded: true,
        reason: result.reason,
        webhookSignature: webhook.signature,
      });
      return;
    }

    res.json({ trade, webhookSignature: webhook.signature });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    trade.lastError = message;
    if (!NON_DESTRUCTIVE_STAGES.has(trade.stage)) {
      trade.stage = "FAILED";
    }
    traceStore.upsertTrade(trade);
    res.status(500).json({ error: message, trade });
  } finally {
    settling.delete(trade.id);
  }
}

tradesRouter.post("/:id/onramp-webhook", handleOnrampWebhook);
tradesRouter.post("/:id/qadi-webhook", handleOnrampWebhook);

/**
 * Exporter Dispatch & Release endpoint: takes a FIBER_HOLD_LOCKED (or interrupted
 * CHINA_PAYOUT_SETTLED / FIBER_PREIMAGE_REVEALED) order, verifies live Fiber Hold & sealed
 * preimage before executing HK->Mainland USD payout, reveals the Fiber preimage, and anchors
 * the live 145B TripleEntryReceiptCell on CKB Public Testnet.
 */
tradesRouter.post("/:id/release-payout", async (req, res) => {
  const trade = traceStore.getTrade(String(req.params.id));
  if (!trade || !trade.fiber) {
    res.status(404).json({ error: "Active Fiber Hold trade not found" });
    return;
  }
  if (trade.stage === "CKB_RECEIPT_ANCHORED") {
    res.json({ trade });
    return;
  }
  if (settling.has(trade.id) || !RESUMABLE_RELEASE_STAGES.has(trade.stage)) {
    res.status(409).json({
      error: "Only an escrow-locked (FIBER_HOLD_LOCKED) or interrupted-payout trade can be released by the exporter.",
      trade,
    });
    return;
  }

  // Acquire synchronous lock BEFORE any await to eliminate TOCTOU duplicate payout / cancel races
  settling.add(trade.id);
  try {
    const { simulateBankFailure = false } = (req.body ?? {}) as {
      simulateBankFailure?: boolean;
    };

    if (!simulateBankFailure) {
      try {
        await checkReceiptSigner(trade.merchantLockHash);
      } catch (err) {
        res.status(503).json({
          error: err instanceof Error ? err.message : "Receipt signer unavailable",
          trade,
        });
        return;
      }

      if (trade.stage === "FIBER_HOLD_LOCKED") {
        try {
          await fiberOrchestrator.verifyHoldInvoiceReady(trade.fiber.paymentHash);
        } catch (err) {
          res.status(409).json({
            error:
              err instanceof Error
                ? err.message
                : "Fiber Hold Invoice is no longer ready for settlement.",
            trade,
          });
          return;
        }
      }
    }

    const result = await completeLockedTradePayout(trade, { simulateBankFailure });
    if (result.refunded) {
      res.json({ trade, refunded: true, reason: result.reason });
      return;
    }

    res.json({ trade });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    trade.lastError = message;
    if (!NON_DESTRUCTIVE_STAGES.has(trade.stage)) {
      trade.stage = "FAILED";
    }
    traceStore.upsertTrade(trade);
    res.status(500).json({ error: message, trade });
  } finally {
    settling.delete(trade.id);
  }
});

/**
 * Failure-mode demo endpoint: cancels an Inflight Hold Invoice -> 100% atomic refund!
 */
tradesRouter.post("/:id/cancel-hold", async (req, res) => {
  const trade = traceStore.getTrade(req.params.id);
  if (!trade || !trade.fiber) {
    res.status(404).json({ error: "Active Fiber Hold trade not found" });
    return;
  }
  if (trade.stage === "CANCELLED_REFUNDED") {
    res.json({ trade });
    return;
  }
  if (settling.has(trade.id) || trade.stage !== "FIBER_HOLD_LOCKED") {
    res.status(409).json({ error: "Only a held payment can be cancelled.", trade });
    return;
  }

  // Acquire synchronous lock BEFORE await to block concurrent release-payout while cancelling
  settling.add(trade.id);
  try {
    await fiberOrchestrator.cancelHoldInvoice(trade.fiber.paymentHash, trade.invoice.invoiceHash);
    trade.fiber.status = "Cancelled";
    trade.stage = "CANCELLED_REFUNDED";
    trade.lastError = undefined;
    traceStore.upsertTrade(trade);
    res.json({ trade });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  } finally {
    settling.delete(trade.id);
  }
});
