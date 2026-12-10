/**
 * ARCHITECTURE:
 *   ROLE: Express router driving Steps 1-9 of the Kenya-to-China Trade Settlement & Triple-Entry Receipt flow.
 *   CALLED BY: apps/api/src/index.ts (mounted at /api/trades) and apps/web ImporterCheckoutTab.
 *   CALLS: ai-invoice.ts, qadi.ts, fiber-orchestrator.ts, china-payout.ts, ckb-receipt.ts, traceStore.
 *   ASSETS & STATE: Orchestrates KES quote -> Base USDC webhook -> Fiber Hold Lock -> HK CHATS Payout -> Preimage -> 145B CKB Cell.
 *   SECURITY INVARIANT: Never reveals Hold preimage until ChinaPayoutAdapter returns SETTLED with matching invoiceHash.
 */

import { checkoutRouteIssue } from "@silkrail/shared";
import crypto from "node:crypto";
import { Router } from "express";
import type { BankRail, KenyaRail, TradeOrder } from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";
import { computeSupplierIdHash, generateCommercialInvoice } from "../services/ai-invoice.js";
import { chinaPayoutAdapter } from "../services/china-payout.js";
import { checkReceiptSigner, getPublicWallet } from "../services/ckb-env.js";
import { mintTripleEntryReceipt } from "../services/ckb-receipt.js";
import { fiberOrchestrator } from "../services/fiber-orchestrator.js";
import { buildSimulatedWebhookPayload, createKenyaQuote } from "../services/qadi.js";

export const tradesRouter = Router();
const settling = new Set<string>();

tradesRouter.get("/", (_req, res) => {
  res.json({ trades: traceStore.getTrades() });
});

tradesRouter.get("/:id", (req, res) => {
  const trade = traceStore.getTrade(req.params.id);
  if (!trade) {
    res.status(404).json({ error: "Trade not found" });
    return;
  }
  res.json({ trade });
});

/**
 * Steps 1-3: Create Trade Order -> Generate HS-coded Commercial Invoice + blake2b hash -> Qadi KES Quote.
 */
tradesRouter.post("/", async (req, res) => {
  try {
    const body = req.body as {
      importerName?: string;
      importerKraPin?: string;
      supplierName?: string;
      itemDescription?: string;
      quantity?: number;
      usdAmount?: number;
      usdCents?: number;
      kenyaRail?: KenyaRail;
      bankRail?: BankRail;
      beneficiaryAccount?: string;
      beneficiarySwift?: string;
      attachments?: Array<{ kind: "image" | "pdf"; mimeType: string; dataBase64: string }>;
    };

    const importerName = body.importerName?.trim() || "Luthuli Tech Hub Ltd";
    const supplierName = body.supplierName?.trim() || "Huaqiangbei Mobile HK Ltd";
    const itemDescription = body.itemDescription?.trim() || "iPhone 16 Pro Max 256GB (Factory Sealed)";
    const quantity = Math.max(1, Number(body.quantity ?? 10));
    const usdCents = Math.max(
      100,
      Math.round(body.usdCents ?? (body.usdAmount ? Number(body.usdAmount) * 100 : 1_250_00)),
    );
    const kenyaRail: KenyaRail = body.kenyaRail || "ke-mpesa-rail-04";
    const bankRail: BankRail = body.bankRail || "HK_CHATS";

    const merchantWallet = getPublicWallet("merchant");
    const invoice = await generateCommercialInvoice({
      importerName,
      importerKraPin: body.importerKraPin,
      supplierName,
      bankRail,
      beneficiaryAccount: body.beneficiaryAccount,
      beneficiarySwift: body.beneficiarySwift,
      itemDescription,
      quantity,
      usdCents,
      attachments: Array.isArray(body.attachments) ? body.attachments : undefined,
    });

    const quote = await createKenyaQuote(usdCents, kenyaRail);
    const supplierIdHash = computeSupplierIdHash(supplierName, invoice.beneficiaryAccount);
    const fiberScaleSUsd = fiberOrchestrator.computeTestnetScaleAmount(usdCents);

    const trade: TradeOrder = {
      id: `trd_${crypto.randomBytes(5).toString("hex")}`,
      createdAt: new Date().toISOString(),
      stage: "QADI_QUOTED",
      importerName,
      merchantLockHash: merchantWallet.lockHash,
      supplierName,
      supplierIdHash,
      kenyaRail,
      bankRail,
      usdCents,
      kesAmount: quote.kesAmount,
      fxRateKesPerUsd: quote.fxRateKesPerUsd,
      fiberScaleSUsd,
      invoice,
      qadi: {
        quoteId: quote.quoteId,
        orderId: quote.orderId,
        rail: kenyaRail,
        badge: quote.badge,
        baseUsdcAmount: quote.baseUsdcAmount,
        rawResponse: quote.rawResponse,
      },
    };

    traceStore.upsertTrade(trade);
    res.status(201).json({ trade });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

/**
 * Steps 4-9: Qadi fiat_order.fulfilled webhook -> Fiber Hold Invoice Lock -> HK CHATS Payout ->
 * Preimage Reveal -> Live CKB Testnet 145B TripleEntryReceiptCell Anchor!
 * Optional body flag { holdOnly: true } stops right after Step 6 (Inflight) to demonstrate cancel/refund.
 */
tradesRouter.post("/:id/qadi-webhook", async (req, res) => {
  const trade = traceStore.getTrade(req.params.id);
  if (!trade) {
    res.status(404).json({ error: "Trade not found" });
    return;
  }

  if (trade.stage === "CKB_RECEIPT_ANCHORED") {
    res.json({ trade });
    return;
  }
  const cluster = await fiberOrchestrator.getClusterStatus();
  if (settling.has(trade.id) || trade.stage !== "QADI_QUOTED") {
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
    const { holdOnly = false } = (req.body ?? {}) as { holdOnly?: boolean };

    if (!holdOnly) {
      try {
        await checkReceiptSigner(trade.merchantLockHash);
      } catch (err) {
        res.status(503).json({ error: err instanceof Error ? err.message : "Receipt signer unavailable", trade });
        return;
      }
    }

    // Step 4: Confirm KES -> Base USDC settled via Qadi webhook
    const webhook = buildSimulatedWebhookPayload(
      trade.id,
      trade.qadi.quoteId,
      trade.qadi.baseUsdcAmount,
    );
    trade.qadi.webhookFulfilledAt = webhook.payload.fulfilledAt;
    trade.stage = "KES_COLLECTED_USDC_SETTLED";
    traceStore.upsertTrade(trade);

    // Step 5: HK Desk issues Fiber Hold Invoice (sha256 paymentHash; preimage sealed)
    const hold = await fiberOrchestrator.createSupplierHoldInvoice(
      trade.id,
      trade.fiberScaleSUsd,
      trade.invoice.invoiceHash,
    );

    // Step 6: Merchant node locks sUSD in Fiber TLC across merchant -> hub -> hk-desk (Inflight)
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
    traceStore.upsertTrade(trade);

    if (holdOnly) {
      res.json({ trade, webhookSignature: webhook.signature });
      return;
    }

    // Step 7: China / HK USD Bank Payout tagged with CKB blake2b invoiceHash
    const payoutInit = await chinaPayoutAdapter.initiateUsdPayout({
      tradeId: trade.id,
      invoiceHash: trade.invoice.invoiceHash,
      beneficiaryName: trade.supplierName,
      bankRail: trade.bankRail,
      accountNumber: trade.invoice.beneficiaryAccount,
      swiftOrBankCode: trade.invoice.beneficiarySwift,
      usdCents: BigInt(trade.usdCents),
      fiberPaymentHash: hold.paymentHash,
    });
    const payoutStatus = await chinaPayoutAdapter.getPayoutStatus(payoutInit.payoutRef);
    if (payoutStatus.status !== "SETTLED") {
      await fiberOrchestrator.cancelHoldInvoice(hold.paymentHash, trade.invoice.invoiceHash);
      trade.fiber.status = "Cancelled";
      trade.stage = "CANCELLED_REFUNDED";
      traceStore.upsertTrade(trade);
      res.status(502).json({ error: "China payout failed; Fiber Hold Invoice atomically refunded.", trade });
      return;
    }

    trade.chinaPayout = {
      adapter: payoutStatus.adapter,
      payoutRef: payoutInit.payoutRef,
      bankRail: trade.bankRail,
      status: payoutStatus.status,
      chatsReference: payoutStatus.chatsReference,
      bankProofHash: payoutStatus.bankProofHash,
      badge: payoutStatus.badge,
    };
    trade.stage = "CHINA_PAYOUT_SETTLED";
    traceStore.upsertTrade(trade);

    // Step 8: Bank confirmation triggers HK Desk preimage reveal -> atomic Fiber settlement!
    const settled = await fiberOrchestrator.settleHoldInvoice(
      hold.paymentHash,
      trade.invoice.invoiceHash,
    );
    trade.fiber.preimage = settled.preimage;
    trade.fiber.status = "Success";
    trade.fiber.fee = settled.fee;
    trade.stage = "FIBER_PREIMAGE_REVEALED";
    traceStore.upsertTrade(trade);

    // Step 9: Anchor immutable 145B TripleEntryReceiptCell on CKB Public Testnet
    const receipt = await mintTripleEntryReceipt({
      tradeId: trade.id,
      merchantLockHash: trade.merchantLockHash,
      supplierIdHash: trade.supplierIdHash,
      invoiceHash: trade.invoice.invoiceHash,
      paymentHash: hold.paymentHash,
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
    traceStore.upsertTrade(trade);

    res.json({ trade, webhookSignature: webhook.signature });
  } catch (err) {
    trade.stage = "FAILED";
    traceStore.upsertTrade(trade);
    res.status(500).json({
      error: err instanceof Error ? err.message : String(err),
      trade,
    });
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
  try {
    await fiberOrchestrator.cancelHoldInvoice(trade.fiber.paymentHash, trade.invoice.invoiceHash);
    trade.fiber.status = "Cancelled";
    trade.stage = "CANCELLED_REFUNDED";
    traceStore.upsertTrade(trade);
    res.json({ trade });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});
