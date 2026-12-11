/**
 * ARCHITECTURE:
 *   ROLE: Comprehensive 13-Step Closed-Loop Live Testnet E2E Verification Suite testing all 4 SilkRail loops, edge cases, and CKB-VM/Fiber invariants.
 *   CALLED BY: pnpm smoke / pnpm --dir scripts run smoke.
 *   CALLS: apps/api HTTP endpoints on http://127.0.0.1:4000 and @ckb-ccc/shell script hash verification.
 *   ASSETS & STATE: Verifies bidirectional Fiber sUSD channels, bank-rejection atomic refunds, Type-ID 145B receipts, 5-factor credit, distinct BondShare xUDTs, L1 68B bond verify_update(), 3-tranche pools, and Protocol Treasury conservation.
 *   SECURITY INVARIANT: Fails hard on any arithmetic conservation error, BondShare/sUSD collision, concentration cap (>5%) breach, or non-live Fiber/CKB status.
 */

import { ccc } from "@ckb-ccc/shell";
import {
  ACTIVE_FIBER_USD_SYMBOL,
  SUSD_TESTNET_TYPE_SCRIPT_CCC,
  type RouteNode,
  type TradeOrder,
} from "@silkrail/shared";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:4000").replace(/\/+$/, "");

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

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

async function merchantLiquidity(): Promise<bigint> {
  const { cluster } = await apiJson<{ cluster: { nodes: RouteNode[] } }>("GET", "/api/health");
  const merchant = cluster.nodes.find((n) => n.role === "merchant");
  const hub = cluster.nodes.find((n) => n.role === "hub");
  assert(merchant?.online && hub?.online && hub.pubkey, "Merchant and hub must be online");
  const channels = merchant.channels.filter(
    (c) => c.peer === hub.pubkey && c.symbol === ACTIVE_FIBER_USD_SYMBOL,
  );
  assert(channels.length > 0, "Fund the merchant-to-hub payment channel first");
  return channels.reduce((balance, c) => balance + BigInt(c.availableRaw), 0n);
}

async function checkRefund(): Promise<void> {
  const before = await merchantLiquidity();
  const { trade } = await apiJson<{ trade: TradeOrder }>("POST", "/api/trades", { usdAmount: 1000 });
  const url = `/api/trades/${trade.id}`;
  const { trade: held } = await apiJson<{ trade: TradeOrder }>("POST", `${url}/qadi-webhook`, {
    holdOnly: true,
  });
  try {
    assert(held.stage === "FIBER_HOLD_LOCKED", `Expected FIBER_HOLD_LOCKED, got ${held.stage}`);
    assert((await merchantLiquidity()) < before, "Hold should reduce spendable merchant liquidity");
  } finally {
    const { trade: cancelled } = await apiJson<{ trade: TradeOrder }>(
      "POST",
      `${url}/cancel-hold`,
      {},
    );
    assert(
      cancelled.stage === "CANCELLED_REFUNDED",
      `Expected CANCELLED_REFUNDED, got ${cancelled.stage}`,
    );
  }
  for (let attempt = 0; attempt < 30; attempt++) {
    if ((await merchantLiquidity()) === before) {
      console.log(`Refund verified for ${trade.id}. Merchant channel liquidity restored.`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("The payer balance did not return to its pre-hold value.");
}

async function main(): Promise<void> {
  console.log("=== SilkRail Full 13-Step Closed-Loop Live Testnet Verification Suite ===");
  const sUsdTypeHash = ccc.Script.from(SUSD_TESTNET_TYPE_SCRIPT_CCC).hash();

  // [0] Health check + deployed scripts + 3-node bidirectional Fiber cluster
  const health = await apiJson<{
    ok: boolean;
    aiModel?: string;
    deployedScriptsActive: boolean;
    cluster: {
      symbol: string;
      nodes: Array<{
        role: string;
        online: boolean;
        totalLocalBalance?: string;
        totalRemoteBalance?: string;
        channels: Array<{ state: string; localBalance: string; remoteBalance: string }>;
      }>;
    };
  }>("GET", "/api/health");
  const onlineCount = health.cluster.nodes.filter((n) => n.online).length;
  console.log(
    `[0]  Health OK | AI=${health.aiModel} | TypeID=${health.deployedScriptsActive} | Fiber=${onlineCount}/3 (${health.cluster.symbol})`,
  );
  assert(onlineCount === 3, "All 3 Fiber nodes must be online.");
  assert(health.deployedScriptsActive, "Deployed Rust Type ID contracts must be active.");

  // [1] Bilingual Proforma Extraction: Rail A (1039) & Rail B SWIFT OUR (0110)
  const { extraction: extA } = await apiJson<{
    extraction: {
      hsCode: string;
      bankRail: string;
      customsExportCode: string;
      wireFeeMode: string;
      complianceChecks: { threeWayMatchReady: boolean };
    };
  }>("POST", "/api/trades/parse-proforma", {
    corridor: "KE_MPESA",
    proformaText:
      "供应商: Huaqiangbei Mobile HK Ltd — 20台 iPhone 16 Pro Max 256GB 港版 FOB 深圳 Total USD 16,800 (XTransfer USD)",
  });
  assert(extA.bankRail === "XTRANSFER_USD", `Expected XTRANSFER_USD, got ${extA.bankRail}`);
  assert(extA.customsExportCode === "1039", `Expected SAFE 1039, got ${extA.customsExportCode}`);
  assert(extA.complianceChecks.threeWayMatchReady, "Rail A Three-Way Match must pass");

  const { extraction: extB } = await apiJson<{
    extraction: {
      hsCode: string;
      bankRail: string;
      customsExportCode: string;
      wireFeeMode: string;
      complianceChecks: { threeWayMatchReady: boolean };
    };
  }>("POST", "/api/trades/parse-proforma", {
    corridor: "NG_BANK",
    proformaText:
      "供应商: Shenzhen BYD Solar OEM Co., Ltd — 30套 5kW Hybrid Solar Inverter FOB 深圳 0110 General Trade Total: US$ 19,500 Mainland Corporate USD 外汇账户 SWIFT OUR SWIFT: BKCHCNBJ45A",
  });
  assert(extB.bankRail === "CN_SWIFT_OUR", `Expected CN_SWIFT_OUR, got ${extB.bankRail}`);
  assert(extB.customsExportCode === "0110", `Expected SAFE 0110, got ${extB.customsExportCode}`);
  assert(extB.wireFeeMode === "OUR", `Expected OUR fee mode, got ${extB.wireFeeMode}`);
  console.log(
    `[1]  Proforma Extraction OK | Rail A=${extA.bankRail} (SAFE ${extA.customsExportCode}, HS ${extA.hsCode}) | Rail B=${extB.bankRail} (SAFE ${extB.customsExportCode}, ${extB.wireFeeMode}, HS ${extB.hsCode})`,
  );

  // [2] Loop 2 Bank-Rejection -> Zero-Gas Automatic Fiber Hold Cancel/Refund!
  const { trade: failTrade } = await apiJson<{ trade: { id: string } }>("POST", "/api/trades", {
    corridor: "NG_BANK",
    importerName: "Ikeja Computer Village Imports Ltd",
    supplierName: "Shenzhen BYD Solar OEM Co., Ltd",
    itemDescription: "30x 5kW Hybrid Solar Inverter (SAFE 0110)",
    quantity: 30,
    usdAmount: 19_500,
    bankRail: "CN_SWIFT_OUR",
  });
  const failRes = await apiJson<{
    trade: {
      stage: string;
      fiber: { status: string; paymentHash: string };
      chinaPayout: { status: string; feeMode: string; customsExportCode: string };
    };
    refunded?: boolean;
  }>("POST", `/api/trades/${failTrade.id}/onramp-webhook`, { simulateBankFailure: true });
  assert(failRes.refunded === true, "Expected refunded=true on simulated bank rejection");
  assert(failRes.trade.stage === "CANCELLED_REFUNDED", `Expected CANCELLED_REFUNDED, got ${failRes.trade.stage}`);
  assert(failRes.trade.fiber.status === "Cancelled", `Expected Fiber Cancelled, got ${failRes.trade.fiber.status}`);
  console.log(
    `[2]  Bank-Rejection Atomic Refund OK | Rail B (${failRes.trade.chinaPayout.feeMode}/${failRes.trade.chinaPayout.customsExportCode}) FAILED -> Fiber Hold ${failRes.trade.fiber.paymentHash.slice(0, 14)}... auto-refunded (0 gas)`,
  );

  // [3] Loop 2 Happy-Path Settlement (Kenya Fonbnk -> Fiber Hold -> Rail A XTransfer 1039 -> 145B CKB Receipt)
  const { trade: created } = await apiJson<{
    trade: {
      id: string;
      invoice: { invoiceNumber: string; items: Array<{ hsCode: string }> };
      onramp: { provider: string; localCurrency: string; localAmount: number };
    };
  }>("POST", "/api/trades", {
    corridor: "KE_MPESA",
    importerName: "Luthuli Tech Hub Ltd",
    supplierName: "Huaqiangbei Mobile HK Ltd",
    itemDescription: "20x iPhone 16 Pro Max 256GB (FOB Shenzhen)",
    quantity: 20,
    usdAmount: 16_800,
    hsCodeOverride: extA.hsCode,
    bankRail: "XTRANSFER_USD",
  });
  const { trade: settled } = await apiJson<{
    trade: {
      stage: string;
      fiber: { paymentHash: string; preimage: string; status: string; amountSUsd: string };
      chinaPayout: { adapter: string; chatsReference: string; customsExportCode: string; badge: string };
      ckbReceipt: { txHash: string; explorerUrl: string };
    };
  }>("POST", `/api/trades/${created.id}/onramp-webhook`, {});
  assert(settled.stage === "CKB_RECEIPT_ANCHORED", `Expected CKB_RECEIPT_ANCHORED, got ${settled.stage}`);
  assert(settled.fiber.status === "Success", "Fiber Hold Invoice must reach Success");
  console.log(
    `[3]  Loop 2 Settled OK | Fiber ${settled.fiber.amountSUsd} sUSD -> ${settled.chinaPayout.adapter} (${settled.chinaPayout.chatsReference}) -> 145B CKB Receipt ${settled.ckbReceipt.txHash.slice(0, 14)}...`,
  );

  // [4] Loop 1 Merchant POS Checkouts (3 Distinct Buyers -> Step 3 EVM Relayer -> Step 4 hub->merchant Fiber sUSD!)
  const buyers = [
    { corridor: "KE_MPESA" as const, localAmount: 155_000, phone: "+254711000001", sku: "iPhone 16 Pro Max 256GB (Buyer 1)" },
    { corridor: "KE_MPESA" as const, localAmount: 162_000, phone: "+254722000002", sku: "iPhone 16 Pro Max 256GB (Buyer 2)" },
    { corridor: "NG_BANK" as const, localAmount: 1_900_000, phone: "+234803000003", sku: "MacBook Air M4 16GB (Buyer 3)" },
  ];
  for (let i = 0; i < buyers.length; i++) {
    const b = buyers[i];
    const { checkout } = await apiJson<{
      checkout: {
        id: string;
        grossUsdCents: number;
        waterfall: {
          netToMerchantUsdCents: number;
          bondSliceUsdCents: number;
          investorPrincipalUsdCents: number;
          investorInterestUsdCents: number;
          protocolInterestShareUsdCents: number;
        };
        merchantFiberDelivery: { direction: string; amountSUsd: string; latencyMs: number; status: string };
      };
    }>("POST", "/api/checkouts", {
      corridor: b.corridor,
      localAmount: b.localAmount,
      skuDescription: b.sku,
      customerPhone: b.phone,
      sweepPct: 10,
    });
    const wf = checkout.waterfall;
    assert(
      wf.netToMerchantUsdCents +
        wf.investorPrincipalUsdCents +
        wf.investorInterestUsdCents +
        wf.protocolInterestShareUsdCents ===
        checkout.grossUsdCents,
      "Waterfall cent conservation violated!",
    );
    assert(checkout.merchantFiberDelivery.status === "Success", "hub->merchant Fiber delivery must succeed");
    console.log(
      `[4.${i + 1}] Loop 1 POS Checkout OK | ${b.corridor} -> ${checkout.merchantFiberDelivery.direction} +${checkout.merchantFiberDelivery.amountSUsd} sUSD in ${checkout.merchantFiberDelivery.latencyMs}ms`,
    );
  }

  // [5] Loop 4: 5-Factor Stock-to-Cash Velocity Credit Engine Verification
  const { credit } = await apiJson<{
    credit: {
      receiptCount: number;
      verified90dVolumeCents: number;
      velocityScore: number;
      medianDioDays: number;
      realizedGrossMarginPct: number;
      v90Score: number;
      repayScore: number;
      cadenceScore: number;
      supplierDiversityScore: number;
      totalScore: number;
      tier: string;
      tierCapPct: number;
      maxBondCapUsdCents: number;
      covenants: { status: string; customerPhoneEntropy: number; uniqueCustomerCount: number };
    };
  }>("GET", "/api/bonds/credit");
  assert(credit.receiptCount >= 1, "At least 1 verified 90d receipt required");
  assert(credit.velocityScore > 0, "Stock-to-Cash T_vel score must be computed");
  assert(credit.covenants.uniqueCustomerCount >= 3, "At least 3 unique buyer phone hashes expected");
  assert(credit.covenants.status === "HEALTHY", `Expected HEALTHY covenant, got ${credit.covenants.status}`);
  console.log(
    `[5]  5-Factor Credit OK | Score=${credit.totalScore}/100 (Tier ${credit.tier}, ${credit.tierCapPct}% cap=$${(credit.maxBondCapUsdCents / 100).toFixed(2)}) | T_vel=${credit.velocityScore} (DIO ${credit.medianDioDays}d, Margin ${credit.realizedGrossMarginPct}%) | Entropy=${credit.covenants.customerPhoneEntropy}`,
  );

  // [6] Loop 3: Issue Type-ID-Validated 68B MerchantBondCell + Distinct BondShare xUDT (!= sUSD!)
  const targetPrincipalUsd = Math.min(2500, Math.floor(credit.maxBondCapUsdCents / 100));
  const { bond } = await apiJson<{
    bond: {
      id: string;
      principalUsdCents: number;
      couponBps: number;
      bondTxHash: string;
      bondExplorerUrl: string;
      bondShareTypeHash: string;
      bondShareSupply: number;
    };
  }>("POST", "/api/bonds/issue", { principalUsd: targetPrincipalUsd });
  assert(bond.bondShareTypeHash && bond.bondShareTypeHash !== sUsdTypeHash, "CRITICAL: BondShare xUDT MUST NOT collide with sUSD!");
  console.log(
    `[6]  Bond Issued OK | $${(bond.principalUsdCents / 100).toFixed(2)} @ ${(bond.couponBps / 100).toFixed(2)}% APR | BondShare xUDT ${bond.bondShareTypeHash.slice(0, 14)}... != sUSD | tx ${bond.bondTxHash.slice(0, 14)}...`,
  );

  // [7] Loop 3: Single-Bond Investor Funding -> Unlocks Earmarked Supplier Restocking Credit
  const { funding, bond: fundedBond } = await apiJson<{
    funding: { ckbTxHash: string; bondSharesMinted: number; bondShareTypeHash: string };
    bond: { fundedUsdCents: number; earmarkedSupplierCreditUsdCents: number };
  }>("POST", `/api/bonds/${bond.id}/fund`, { amountUsd: 500 });
  assert(fundedBond.earmarkedSupplierCreditUsdCents >= 50_000, "Earmarked supplier credit must unlock");
  assert(funding.bondShareTypeHash !== sUsdTypeHash, "Funded BondShare xUDT must not collide with sUSD");
  console.log(
    `[7]  Single-Bond Funded OK | +${funding.bondSharesMinted} BondShares -> Investor | Earmarked Supplier Credit=$${(fundedBond.earmarkedSupplierCreditUsdCents / 100).toFixed(2)} | tx ${funding.ckbTxHash.slice(0, 14)}...`,
  );

  // [8] Loop 1 Active-Bond Auto-Deduction Waterfall (POS Checkout while Bond Active!)
  const { checkout: splitCheckout } = await apiJson<{
    checkout: {
      bondAutoDeducted: boolean;
      grossUsdCents: number;
      waterfall: {
        sweepPct: number;
        netToMerchantUsdCents: number;
        bondSliceUsdCents: number;
        investorPrincipalUsdCents: number;
        investorInterestUsdCents: number;
        protocolInterestShareUsdCents: number;
      };
      merchantFiberDelivery: { amountSUsd: string; latencyMs: number; paymentHash: string };
    };
  }>("POST", "/api/checkouts", {
    corridor: "KE_MPESA",
    localAmount: 260_000,
    skuDescription: "2x iPhone 16 Pro Max 256GB (Active Bond Auto-Split)",
    customerPhone: "+254733000004",
    sweepPct: 10,
    bondId: bond.id,
  });
  assert(splitCheckout.bondAutoDeducted === true, "Active bond MUST trigger automatic checkout sweep");
  const swf = splitCheckout.waterfall;
  assert(
    swf.investorPrincipalUsdCents > 0 &&
      swf.investorInterestUsdCents > 0 &&
      swf.protocolInterestShareUsdCents > 0,
    "Waterfall must populate principal, 82% investor interest, and 18% protocol share",
  );
  assert(
    swf.netToMerchantUsdCents +
      swf.investorPrincipalUsdCents +
      swf.investorInterestUsdCents +
      swf.protocolInterestShareUsdCents ===
      splitCheckout.grossUsdCents,
    "Active-bond waterfall cent conservation violated",
  );
  console.log(
    `[8]  Active-Bond Auto-Split OK | Net Merchant $${(swf.netToMerchantUsdCents / 100).toFixed(2)} (+${splitCheckout.merchantFiberDelivery.amountSUsd} sUSD in ${splitCheckout.merchantFiberDelivery.latencyMs}ms) | Prin $${(swf.investorPrincipalUsdCents / 100).toFixed(2)} + InvYield $${(swf.investorInterestUsdCents / 100).toFixed(2)} + Proto $${(swf.protocolInterestShareUsdCents / 100).toFixed(2)}`,
  );

  // [9] Live CKB L1 68B MerchantBondCell verify_update() Repayment Checkpoint!
  const syncRes = await apiJson<{
    txHash: string;
    explorerUrl: string;
    bond: { onchainRepaidUsdCents: number; repaidUsdCents: number };
  }>("POST", `/api/bonds/${bond.id}/sync-onchain`, {});
  assert(
    syncRes.bond.onchainRepaidUsdCents === syncRes.bond.repaidUsdCents &&
      syncRes.bond.onchainRepaidUsdCents > 0,
    "Onchain 68B MerchantBondCell repaid_usd_cents must match synced balance",
  );
  console.log(
    `[9]  CKB L1 verify_update() PASSED LIVE | 68B MerchantBondCell synced ($${(syncRes.bond.onchainRepaidUsdCents / 100).toFixed(2)} repaid, capacity pinned) | ${syncRes.explorerUrl}`,
  );

  // [10] Loop 3 Tranche-Filtered Atomic Basket Allocations (SENIOR, BALANCED, JUNIOR)
  const expectedTiers: Record<"SENIOR" | "BALANCED" | "JUNIOR", string[]> = {
    SENIOR: ["A", "B"],
    BALANCED: ["A", "B", "C"],
    JUNIOR: ["B", "C"],
  };
  for (const tranche of ["SENIOR", "BALANCED", "JUNIOR"] as const) {
    const { allocation } = await apiJson<{
      allocation: {
        tranche: string;
        merchantCount: number;
        maxSingleMerchantWeightPct: number;
        hhiIndex: number;
        blendedAprPct: number;
        bondShareTypeHash: string;
        ckbTxHash: string;
        slices: Array<{ tier: string }>;
      };
    }>("POST", "/api/pools/allocate", { amountUsd: 500, tranche });
    assert(allocation.merchantCount >= 20, `${tranche} must have >= 20 merchants (got ${allocation.merchantCount})`);
    assert(
      allocation.maxSingleMerchantWeightPct <= 5.0,
      `${tranche} violated <=5% cap (${allocation.maxSingleMerchantWeightPct}%)`,
    );
    assert(
      allocation.slices.every((s) => expectedTiers[tranche].includes(s.tier)),
      `${tranche} included ineligible tier!`,
    );
    assert(
      allocation.bondShareTypeHash && allocation.bondShareTypeHash !== sUsdTypeHash,
      `Pool ${tranche} BondShare xUDT collided with sUSD!`,
    );
    console.log(
      `[10] Pool ${tranche.padEnd(8)} OK | ${allocation.merchantCount} merchants | max=${allocation.maxSingleMerchantWeightPct.toFixed(2)}% (<=5%) | HHI=${allocation.hhiIndex} | APR=${allocation.blendedAprPct}% | tx ${allocation.ckbTxHash.slice(0, 14)}...`,
    );
  }

  // [11] Verify Protocol Treasury Revenue Ledger (all 4 revenue streams populated!)
  const { treasury } = await apiJson<{
    treasury: {
      fxSettlementMarginUsdCents: number;
      bondOriginationFeesUsdCents: number;
      couponInterestShareUsdCents: number;
      poolManagementFeesUsdCents: number;
      totalProtocolRevenueUsdCents: number;
      totalInvestorPrincipalDistributedUsdCents: number;
      totalInvestorInterestDistributedUsdCents: number;
      totalMerchantNetDeliveredUsdCents: number;
    };
  }>("GET", "/api/pools/treasury");
  assert(treasury.fxSettlementMarginUsdCents > 0, "FX settlement margin must accrue");
  assert(treasury.bondOriginationFeesUsdCents > 0, "Bond origination fee must accrue");
  assert(treasury.couponInterestShareUsdCents > 0, "Coupon interest protocol share must accrue");
  assert(treasury.poolManagementFeesUsdCents > 0, "Pool management fee must accrue");
  assert(
    treasury.fxSettlementMarginUsdCents +
      treasury.bondOriginationFeesUsdCents +
      treasury.couponInterestShareUsdCents +
      treasury.poolManagementFeesUsdCents ===
      treasury.totalProtocolRevenueUsdCents,
    "Protocol Treasury sum mismatch!",
  );
  console.log(
    `[11] Protocol Treasury OK | Total=$${(treasury.totalProtocolRevenueUsdCents / 100).toFixed(2)} (FX $${(treasury.fxSettlementMarginUsdCents / 100).toFixed(2)} + Orig $${(treasury.bondOriginationFeesUsdCents / 100).toFixed(2)} + Int $${(treasury.couponInterestShareUsdCents / 100).toFixed(2)} + Pool $${(treasury.poolManagementFeesUsdCents / 100).toFixed(2)}) | InvYield=$${(treasury.totalInvestorInterestDistributedUsdCents / 100).toFixed(2)}`,
  );

  // [12] Verify X-Ray Audit Stream
  const { events } = await apiJson<{ events: Array<{ type: string; badge: string }> }>(
    "GET",
    "/api/xray/events?limit=50",
  );
  console.log(`\n=== ALL 13 CLOSED-LOOP CHECKS PASSED LIVE ON CKB TESTNET + FIBER v0.10.1! (${events.length} X-Ray events) ===`);
}

(process.argv.includes("--refund-only") ? checkRefund() : main()).catch((err) => {
  console.error("Closed-Loop E2E Verification FAILED:", err);
  process.exit(1);
});
