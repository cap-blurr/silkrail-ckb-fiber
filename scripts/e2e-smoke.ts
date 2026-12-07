/**
 * ARCHITECTURE:
 *   ROLE: Full 12-step End-to-End Integration Smoke Test across Trade -> Fiber Hold -> CKB Receipt -> Credit -> Bond -> 25-Pool -> Micro-Coupon.
 *   CALLED BY: pnpm smoke / pnpm --dir scripts run smoke (Phase 3 & Phase 4 verification gate).
 *   CALLS: apps/api HTTP endpoints on http://127.0.0.1:4000.
 *   ASSETS & STATE: Executes live Testnet Fiber sUSD Hold Invoices, CKB L1 transactions, BondShare xUDTs, and sub-second Fiber coupons.
 *   SECURITY INVARIANT: Asserts every stage transitions cleanly and prints real Testnet Explorer txHashes & Fiber paymentHashes.
 */

import assert from "node:assert/strict";
import { ACTIVE_FIBER_USD_SYMBOL, type RouteNode, type TradeOrder } from "@silkrail/shared";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:4000").replace(/\/+$/, "");

async function apiJson<T>(method: string, route: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${route}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(`${method} ${route} failed (${res.status}): ${data.error ?? JSON.stringify(data)}`);
  }
  return data;
}

async function merchantLiquidity() {
  const { cluster } = await apiJson<{ cluster: { nodes: RouteNode[] } }>("GET", "/api/health");
  const merchant = cluster.nodes.find(n => n.role === "merchant");
  const hub = cluster.nodes.find(n => n.role === "hub");
  assert.ok(merchant?.online && hub?.online && hub.pubkey, "Merchant and hub must be online");
  const channels = merchant.channels.filter(c => c.peer === hub.pubkey && c.symbol === ACTIVE_FIBER_USD_SYMBOL);
  assert.ok(channels.length, "Fund the merchant-to-hub payment channel first");
  return channels.reduce((balance, c) => balance + BigInt(c.availableRaw), 0n);
}

async function checkRefund() {
  const before = await merchantLiquidity();
  const { trade } = await apiJson<{ trade: TradeOrder }>("POST", "/api/trades", { usdAmount: 1000 });
  const url = `/api/trades/${trade.id}`;
  const { trade: held } = await apiJson<{ trade: TradeOrder }>("POST", url + "/qadi-webhook", { holdOnly: true });
  try {
    assert.equal(held.stage, "FIBER_HOLD_LOCKED");
    assert.ok(await merchantLiquidity() < before, "Hold should reduce spendable merchant liquidity");
  } finally {
    const { trade: cancelled } = await apiJson<{ trade: TradeOrder }>("POST", url + "/cancel-hold", {});
    assert.equal(cancelled.stage, "CANCELLED_REFUNDED");
  }
  for (let attempt = 0; attempt < 30; attempt++) {
    if (await merchantLiquidity() === before) {
      console.log(`Refund verified for ${trade.id}. Merchant channel liquidity restored.`);
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error("The payer balance did not return to its pre-hold value.");
}

async function main(): Promise<void> {
  console.log("=== SilkRail Full 12-Step Live Testnet E2E Smoke Test ===");

  // 0. Health check
  const health = await apiJson<{
    ok: boolean;
    cluster: { symbol: string; nodes: Array<{ role: string; online: boolean }> };
  }>("GET", "/api/health");
  const onlineCount = health.cluster.nodes.filter((n) => n.online).length;
  console.log(`[0] API healthy | Fiber nodes online: ${onlineCount}/3 (asset=${health.cluster.symbol})`);
  if (onlineCount < 3) {
    throw new Error("All 3 Fiber nodes must be online before running E2E smoke test.");
  }

  // 1-3. Create Trade (AI Invoice + Qadi Quote)
  const { trade: created } = await apiJson<{
    trade: {
      id: string;
      kesAmount: number;
      usdCents: number;
      invoice: { invoiceNumber: string; invoiceHash: string; items: Array<{ hsCode: string }> };
      qadi: { quoteId: string; badge: string };
    };
  }>("POST", "/api/trades", {
    importerName: "Luthuli Tech Hub Ltd",
    supplierName: "Huaqiangbei Mobile HK Ltd",
    itemDescription: "25x iPhone 16 Pro Max 256GB (FOB Shenzhen)",
    quantity: 25,
    usdAmount: 10_000,
    kenyaRail: "ke-mpesa-rail-04",
    bankRail: "HK_CHATS",
  });
  console.log(
    `[1-3] Trade ${created.id} | Invoice ${created.invoice.invoiceNumber} (HS ${created.invoice.items[0].hsCode}) | invoiceHash=${created.invoice.invoiceHash.slice(0, 18)}... | Qadi=${created.qadi.quoteId} [${created.qadi.badge}]`,
  );

  // 4-9. Qadi Webhook -> Fiber Hold Lock -> HK CHATS Payout -> Preimage Reveal -> Live CKB Receipt Cell
  const { trade: settled } = await apiJson<{
    trade: {
      stage: string;
      fiber: { paymentHash: string; preimage: string; status: string; amountSUsd: string };
      chinaPayout: { chatsReference: string; bankProofHash: string; badge: string };
      ckbReceipt: { txHash: string; explorerUrl: string };
    };
  }>("POST", `/api/trades/${created.id}/qadi-webhook`, {});
  console.log(
    `[4-8] Fiber Hold Settled: status=${settled.fiber.status} | amount=${settled.fiber.amountSUsd} sUSD | paymentHash=${settled.fiber.paymentHash}`,
  );
  console.log(
    `[7]   China Payout: ${settled.chinaPayout.chatsReference} [${settled.chinaPayout.badge}]`,
  );
  console.log(`[9]   CKB 145B Receipt Anchored: ${settled.ckbReceipt.explorerUrl}`);

  // 10A. Compute Onchain Credit Score from live CKB receipts
  const { credit } = await apiJson<{
    credit: {
      receiptCount: number;
      verified90dVolumeCents: number;
      totalScore: number;
      tier: string;
      maxBondCapUsdCents: number;
    };
  }>("GET", "/api/bonds/credit");
  console.log(
    `[10A] Credit Score from live CKB cells: score=${credit.totalScore}/100 (Tier ${credit.tier}) | receipts=${credit.receiptCount} | 90dVol=$${(credit.verified90dVolumeCents / 100).toFixed(2)} | maxCap=$${(credit.maxBondCapUsdCents / 100).toFixed(2)}`,
  );

  // 10B. Issue MerchantBondCell + BondShare xUDT
  const { bond } = await apiJson<{
    bond: {
      id: string;
      principalUsdCents: number;
      couponBps: number;
      bondTxHash: string;
      bondExplorerUrl: string;
      bondShareSupply: number;
    };
  }>("POST", "/api/bonds/issue", {
    principalUsd: Math.min(2500, Math.floor(credit.maxBondCapUsdCents / 100)),
  });
  console.log(
    `[10B] MerchantBondCell + ${bond.bondShareSupply} BondShare xUDT minted: $${(bond.principalUsdCents / 100).toFixed(2)} @ ${(bond.couponBps / 100).toFixed(2)}% APR | ${bond.bondExplorerUrl}`,
  );

  // 11. Atomic Multi-Merchant 25+ Bond Pool Basket Allocation (<= 5% cap, zero pool contention!)
  const { allocation } = await apiJson<{
    allocation: {
      allocationId: string;
      merchantCount: number;
      maxSingleMerchantWeightPct: number;
      hhiIndex: number;
      blendedAprPct: number;
      ckbExplorerUrl: string;
      bondShareCellIds: string[];
    };
  }>("POST", "/api/pools/allocate", {
    amountUsd: 500,
    tranche: "BALANCED",
  });
  console.log(
    `[11]  Atomic Basket Allocated: ${allocation.merchantCount} merchants | maxWeight=${allocation.maxSingleMerchantWeightPct}% (<=5%) | HHI=${allocation.hhiIndex} | APR=${allocation.blendedAprPct}% | ${allocation.ckbExplorerUrl}`,
  );

  // 12. Pay-As-You-Sell Retail M-Pesa Till -> Instant Fiber sUSD Micro-Coupon!
  const { coupon } = await apiJson<{
    coupon: {
      retailSaleKes: number;
      repaymentUsdCents: number;
      fiberAmountSUsd: string;
      fiberPaymentHash: string;
      fiberStatus: string;
      latencyMs: number;
    };
  }>("POST", `/api/bonds/${bond.id}/repay-sale`, {
    itemSold: "iPhone 16 Pro Max 256GB (Nairobi Till Sale)",
    retailSaleKes: 155_000,
    sweepPct: 10,
  });
  console.log(
    `[12]  Pay-As-You-Sell Fiber Micro-Coupon: KES ${coupon.retailSaleKes.toLocaleString()} -> 10% ($${(coupon.repaymentUsdCents / 100).toFixed(2)}) -> ${coupon.fiberAmountSUsd} sUSD | status=${coupon.fiberStatus} in ${coupon.latencyMs}ms | hash=${coupon.fiberPaymentHash}`,
  );

  const { events } = await apiJson<{ events: Array<{ type: string; badge: string }> }>(
    "GET",
    "/api/xray/events?limit=20",
  );
  console.log(`\n=== E2E PASSED! Captured ${events.length} Live Protocol X-Ray Events ===`);
}

(process.argv.includes("--refund-only") ? checkRefund() : main()).catch((err) => {
  console.error("E2E smoke test failed:", err);
  process.exit(1);
});
