/**
 * ARCHITECTURE:
 *   ROLE: Regression tests for Exporter POST /api/trades/:id/release-payout and POST /api/trades/:id/cancel-hold covering concurrency locks, pre-flight Fiber hold checks, bank-failure refunds, and non-destructive CKB receipt resume.
 *   CALLED BY: pnpm --dir apps/api run test (node --import tsx --test tests/*.test.mjs).
 *   CALLS: apps/api/src/routes/trades.ts, fiber-orchestrator.ts, ckb-env.ts, trace-log.ts, @ckb-ccc/shell (mocked).
 *   ASSETS & STATE: Uses mocked traceStore & Fiber/CKB calls so tests run offline without mutating state.json or broadcasting Testnet transactions.
 *   SECURITY INVARIANT: Proves simultaneous release/cancel calls cannot double-wire funds, expired holds never trigger bank wires, and post-payout errors never clobber FIBER_PREIMAGE_REVEALED to FAILED.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { ccc } from "@ckb-ccc/shell";
import { getPublicWallet } from "../src/services/ckb-env.ts";
import { fiberOrchestrator } from "../src/services/fiber-orchestrator.ts";
import { tradesRouter } from "../src/routes/trades.ts";
import { traceStore } from "../src/store/trace-log.ts";

function getHandler(path) {
  const layer = tradesRouter.stack.find((l) => l.route?.path === path);
  assert.ok(layer, `Route ${path} should exist`);
  return layer.route.stack[0].handle;
}

function makeRes() {
  return {
    code: 200,
    body: undefined,
    status(c) {
      this.code = c;
      return this;
    },
    json(b) {
      this.body = b;
      return this;
    },
  };
}

function makeHeldTrade(id) {
  const merchant = getPublicWallet("merchant");
  return {
    id,
    createdAt: new Date().toISOString(),
    stage: "FIBER_HOLD_LOCKED",
    corridor: "KE_MPESA",
    localCurrency: "KES",
    localAmount: 161875,
    fxRatePerUsd: 129.5,
    importerName: "Luthuli Tech Hub Ltd",
    merchantLockHash: merchant.lockHash,
    supplierName: "Huaqiangbei Mobile HK Ltd",
    supplierIdHash: `0x${"22".repeat(32)}`,
    bankRail: "HK_CHATS",
    customsExportCode: "1039",
    wireFeeMode: "LOCAL_CHATS",
    protocolFxFeeUsdCents: 1563,
    usdCents: 125_000,
    kesAmount: 161875,
    fxRateKesPerUsd: 129.5,
    fiberScaleSUsd: "1.25",
    invoice: {
      invoiceNumber: `INV-${id}`,
      issuedAt: new Date().toISOString(),
      incoterms: "FOB Shenzhen",
      importerName: "Luthuli Tech Hub Ltd",
      importerKraPin: "P051948271K",
      supplierName: "Huaqiangbei Mobile HK Ltd",
      supplierRegistration: "HK-CR-9981203",
      beneficiaryBankRail: "HK_CHATS",
      beneficiaryAccount: "XT-USD-880291402",
      beneficiarySwift: "DHBKHKHHXXX",
      customsExportCode: "1039",
      wireFeeMode: "LOCAL_CHATS",
      items: [
        {
          description: "iPhone 16 Pro Max 256GB",
          hsCode: "8517.13.00",
          quantity: 10,
          unitUsdCents: 12500,
        },
      ],
      totalUsdCents: 125_000,
      generatorMode: "DETERMINISTIC_FALLBACK",
      canonicalJson: "{}",
      invoiceHash: `0x${"33".repeat(32)}`,
    },
    qadi: {
      quoteId: "q_1",
      rail: "ke_safaricom_mpesa",
      badge: "SANDBOX_SIMULATED",
      baseUsdcAmount: "1250.00",
    },
    fiber: {
      paymentHash: `0x${"44".repeat(32)}`,
      invoiceAddress: "fibt1hold",
      status: "Inflight",
      amountSUsd: "1.25",
      badge: "LIVE_TESTNET",
    },
  };
}

test("release-payout aborts with 409 before bank wire if Fiber Hold Invoice is expired or preimage missing", async (t) => {
  const trade = makeHeldTrade("expired-hold");
  t.mock.method(traceStore, "getTrade", () => trade);
  const upsert = t.mock.method(traceStore, "upsertTrade", () => trade);
  const emit = t.mock.method(traceStore, "emitXRay", () => {});
  t.mock.method(fiberOrchestrator, "verifyHoldInvoiceReady", async () => {
    throw new Error('HK Desk Fiber Hold Invoice is "Expired" (must be "Received").');
  });

  const release = getHandler("/:id/release-payout");
  const res = makeRes();
  await release({ params: { id: trade.id }, body: {} }, res);

  assert.equal(res.code, 409);
  assert.match(res.body.error, /Expired/);
  assert.equal(trade.stage, "FIBER_HOLD_LOCKED");
  assert.equal(trade.chinaPayout, undefined);
  assert.equal(upsert.mock.callCount(), 0);
  assert.equal(emit.mock.callCount(), 0);
});

test("concurrent release-payout and cancel-hold are mutually exclusive via synchronous settling lock", async (t) => {
  const trade = makeHeldTrade("race-guard");
  t.mock.method(traceStore, "getTrade", () => trade);
  t.mock.method(traceStore, "upsertTrade", () => trade);
  t.mock.method(traceStore, "emitXRay", () => {});

  let unlockCancel;
  const cancelStarted = new Promise((resolve) => {
    t.mock.method(fiberOrchestrator, "cancelHoldInvoice", async () => {
      resolve();
      await new Promise((done) => {
        unlockCancel = done;
      });
    });
  });

  const cancel = getHandler("/:id/cancel-hold");
  const release = getHandler("/:id/release-payout");

  const cancelRes = makeRes();
  const cancelPromise = cancel({ params: { id: trade.id }, body: {} }, cancelRes);
  await cancelStarted;

  // While cancel-hold is awaiting Fiber cancellation, release-payout MUST get 409 immediately
  const releaseRes = makeRes();
  await release({ params: { id: trade.id }, body: {} }, releaseRes);
  assert.equal(releaseRes.code, 409);
  assert.equal(trade.chinaPayout, undefined);

  unlockCancel();
  await cancelPromise;
  assert.equal(cancelRes.code, 200);
  assert.equal(trade.stage, "CANCELLED_REFUNDED");
});

test("release-payout refunds atomically on bank failure without touching CKB", async (t) => {
  const trade = makeHeldTrade("bank-fail-refund");
  t.mock.method(traceStore, "getTrade", () => trade);
  t.mock.method(traceStore, "upsertTrade", () => trade);
  t.mock.method(traceStore, "emitXRay", () => {});
  const cancelMock = t.mock.method(fiberOrchestrator, "cancelHoldInvoice", async () => {});
  const settleMock = t.mock.method(fiberOrchestrator, "settleHoldInvoice", () => assert.fail());

  const release = getHandler("/:id/release-payout");
  const res = makeRes();
  await release({ params: { id: trade.id }, body: { simulateBankFailure: true } }, res);

  assert.equal(res.code, 200);
  assert.equal(res.body.refunded, true);
  assert.equal(trade.stage, "CANCELLED_REFUNDED");
  assert.equal(trade.fiber.status, "Cancelled");
  assert.equal(cancelMock.mock.callCount(), 1);
  assert.equal(settleMock.mock.callCount(), 0);
});

test("CKB receipt failure after preimage reveal preserves FIBER_PREIMAGE_REVEALED and supports idempotent resume", async (t) => {
  const trade = makeHeldTrade("resume-receipt");
  t.mock.method(traceStore, "getTrade", () => trade);
  t.mock.method(traceStore, "upsertTrade", () => trade);
  const treasuryMock = t.mock.method(traceStore, "recordTreasuryDelta", () => {});
  t.mock.method(traceStore, "emitXRay", () => {});
  t.mock.method(fiberOrchestrator, "verifyHoldInvoiceReady", async () => {});
  const settleMock = t.mock.method(fiberOrchestrator, "settleHoldInvoice", async () => ({
    preimage: `0x${"55".repeat(32)}`,
    status: "Success",
    fee: "0x0",
  }));

  let failCkbOnce = true;
  t.mock.method(ccc.Transaction.prototype, "completeInputsByCapacity", async function () {
    if (failCkbOnce) {
      failCkbOnce = false;
      throw new Error("Simulated CKB RPC timeout");
    }
    this.inputs = [
      ccc.CellInput.from({
        previousOutput: { txHash: `0x${"66".repeat(32)}`, index: 0 },
      }),
    ];
    return 1;
  });
  t.mock.method(ccc.Transaction.prototype, "completeFeeBy", async () => [0, true]);
  t.mock.method(ccc.SignerCkbPrivateKey.prototype, "sendTransaction", async () => `0x${"77".repeat(32)}`);
  t.mock.method(ccc.ClientPublicTestnet.prototype, "waitTransaction", async () => {});

  const release = getHandler("/:id/release-payout");

  // First call: bank payout + Fiber preimage succeed, CKB RPC times out
  const firstRes = makeRes();
  await release({ params: { id: trade.id }, body: {} }, firstRes);
  assert.equal(firstRes.code, 500);
  assert.equal(trade.stage, "FIBER_PREIMAGE_REVEALED");
  assert.match(trade.lastError, /Simulated CKB RPC timeout/);
  assert.equal(settleMock.mock.callCount(), 1);
  assert.equal(treasuryMock.mock.callCount(), 0);

  // Second call: resumes directly at CKB receipt mint without re-settling Fiber or double-wiring bank!
  const secondRes = makeRes();
  await release({ params: { id: trade.id }, body: {} }, secondRes);
  assert.equal(secondRes.code, 200);
  assert.equal(trade.stage, "CKB_RECEIPT_ANCHORED");
  assert.equal(trade.lastError, undefined);
  assert.equal(trade.ckbReceipt.txHash, `0x${"77".repeat(32)}`);
  assert.equal(settleMock.mock.callCount(), 1);
  assert.equal(treasuryMock.mock.callCount(), 1);
});
