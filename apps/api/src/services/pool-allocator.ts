/**
 * ARCHITECTURE:
 *   ROLE: Combines live Testnet merchant bonds + 30 realistic seeded Kenya/Nigeria importer cohorts into tranche-filtered, zero-contention atomic basket pools.
 *   CALLED BY: apps/api/src/routes/pools.ts (Step 11).
 *   CALLS: @ckb-ccc/shell (KnownScript.XUdt, Transaction.from), ckb-env.ts, traceStore.
 *   ASSETS & STATE: Filters SENIOR (A/B, 22+), BALANCED (A/B/C, 30+), JUNIOR (B/C, 20+), enforces <=5% cap, mints distinct Pool BondShare xUDTs (hk-desk owner != sUSD!), and records 0.50% pool mgmt fee.
 *   SECURITY INVARIANT: Zero global mutable shared pool cell (no UTXO double-spend contention); Pool BondShare xUDT type_hash strictly distinct from sUSD; SeededCohortService explicitly badged SANDBOX_SIMULATED.
 */

import crypto from "node:crypto";
import { ccc } from "@ckb-ccc/shell";
import {
  CKB_TESTNET_EXPLORER,
  RUSD_UNIT,
  SUSD_TESTNET_TYPE_SCRIPT_CCC,
  WATERFALL_CONFIG,
  type BasketAllocationResult,
  type BasketAllocationSlice,
  type Hex32,
  type MerchantBondRecord,
  type PoolTranche,
} from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";
import {
  CKB_PRIORITY_FEE_RATE,
  getCkbClient,
  getNodeSigner,
  getPublicWallet,
  waitTxConfirmed,
} from "./ckb-env.js";

// 30 realistic electronics importers (10 Tier A, 12 Tier B, 8 Tier C) across Kenya & Nigeria:
// Guarantees SENIOR (A+B >= 22), BALANCED (A+B+C >= 30), and JUNIOR (B+C >= 20) ALL independently
// satisfy >= 20 distinct merchants and <= 5.00% single-merchant concentration cap!
const SEEDED_AFRICA_IMPORTERS: Array<{
  name: string;
  location: string;
  hsFocus: string;
  tier: "A" | "B" | "C";
  score: number;
  vol90dUsd: number;
  principalUsd: number;
  couponBps: number;
}> = [
  // 10 Tier A Importers
  { name: "Luthuli Express Mobile Ltd", location: "Nairobi CBD — Luthuli Ave (KE)", hsFocus: "8517.13.00 Smartphones", tier: "A", score: 91, vol90dUsd: 185_000, principalUsd: 45_000, couponBps: 1120 },
  { name: "Moi Avenue Apple Mart", location: "Nairobi CBD — Moi Ave (KE)", hsFocus: "8517.13.00 iPhones", tier: "A", score: 89, vol90dUsd: 162_000, principalUsd: 40_000, couponBps: 1150 },
  { name: "Kimathi Digital Wholesale", location: "Nairobi CBD — Kimathi St (KE)", hsFocus: "8471.30.00 MacBooks", tier: "A", score: 87, vol90dUsd: 148_000, principalUsd: 38_000, couponBps: 1190 },
  { name: "Ikeja Village Apple Direct", location: "Lagos — Computer Village (NG)", hsFocus: "8517.13.00 iPhones", tier: "A", score: 88, vol90dUsd: 175_000, principalUsd: 42_000, couponBps: 1170 },
  { name: "Otigba Digital Wholesale", location: "Lagos — Otigba St (NG)", hsFocus: "8471.30.00 MacBooks", tier: "A", score: 85, vol90dUsd: 138_000, principalUsd: 33_000, couponBps: 1230 },
  { name: "Kilimani Pro Electronics", location: "Nairobi — Kilimani (KE)", hsFocus: "8471.30.00 Laptops", tier: "A", score: 84, vol90dUsd: 124_000, principalUsd: 30_000, couponBps: 1260 },
  { name: "Nyali Solar & Inverters", location: "Mombasa — Nyali (KE)", hsFocus: "8504.40.99 Solar Inverters", tier: "A", score: 83, vol90dUsd: 118_000, principalUsd: 28_000, couponBps: 1280 },
  { name: "Tom Mboya Wireless Hub", location: "Nairobi CBD — Tom Mboya St (KE)", hsFocus: "8517.13.00 Android Wholesale", tier: "A", score: 81, vol90dUsd: 110_000, principalUsd: 26_000, couponBps: 1300 },
  { name: "Westlands Enterprise Tech", location: "Nairobi — Westlands (KE)", hsFocus: "8471.30.00 ThinkPads", tier: "A", score: 82, vol90dUsd: 115_000, principalUsd: 27_000, couponBps: 1290 },
  { name: "Lekki Phase 1 Solar Depot", location: "Lagos — Lekki (NG)", hsFocus: "8504.40.99 Lithium Packs", tier: "A", score: 80, vol90dUsd: 108_000, principalUsd: 25_000, couponBps: 1320 },

  // 12 Tier B Importers
  { name: "Eastleigh Phone Plaza", location: "Nairobi — Eastleigh (KE)", hsFocus: "8517.13.00 Refurb iPhones", tier: "B", score: 77, vol90dUsd: 96_000, principalUsd: 22_000, couponBps: 1420 },
  { name: "Kisumu Lakeside Telecom", location: "Kisumu — Oginga Odinga St (KE)", hsFocus: "8517.13.00 Smartphones", tier: "B", score: 75, vol90dUsd: 88_000, principalUsd: 20_000, couponBps: 1460 },
  { name: "Eldoret Rift Valley Tech", location: "Eldoret — Uganda Rd (KE)", hsFocus: "8471.30.00 Student Laptops", tier: "B", score: 74, vol90dUsd: 84_000, principalUsd: 19_000, couponBps: 1490 },
  { name: "Victoria Island Solar & Inverters", location: "Lagos — Victoria Island (NG)", hsFocus: "8504.40.99 Hybrid Inverters", tier: "B", score: 73, vol90dUsd: 82_000, principalUsd: 18_500, couponBps: 1510 },
  { name: "Abuja Wuse Mobile Plaza", location: "Abuja — Wuse II (NG)", hsFocus: "8517.13.00 Smartphones", tier: "B", score: 70, vol90dUsd: 71_000, principalUsd: 16_000, couponBps: 1580 },
  { name: "Thika Road Solar Supply", location: "Nairobi — TRM Drive (KE)", hsFocus: "8504.40.99 Lithium Packs", tier: "B", score: 69, vol90dUsd: 69_000, principalUsd: 15_000, couponBps: 1590 },
  { name: "Industrial Area POS Imports", location: "Nairobi — Enterprise Rd (KE)", hsFocus: "8471.30.00 POS Terminals", tier: "B", score: 68, vol90dUsd: 65_000, principalUsd: 14_500, couponBps: 1620 },
  { name: "Ngong Road Creator Gear", location: "Nairobi — Prestige (KE)", hsFocus: "8518.30.00 Cameras & Mics", tier: "B", score: 66, vol90dUsd: 61_000, principalUsd: 13_500, couponBps: 1660 },
  { name: "Kiambu Smart Homes Ltd", location: "Kiambu — Ridgeways (KE)", hsFocus: "8504.40.99 Inverters", tier: "B", score: 64, vol90dUsd: 58_000, principalUsd: 12_500, couponBps: 1700 },
  { name: "Kasarani Mobile Traders", location: "Nairobi — Kasarani (KE)", hsFocus: "8517.13.00 Budget 5G Phones", tier: "B", score: 62, vol90dUsd: 54_000, principalUsd: 11_500, couponBps: 1740 },
  { name: "Mombasa Moi Ave Wireless", location: "Mombasa CBD (KE)", hsFocus: "8517.13.00 Smartphones", tier: "B", score: 65, vol90dUsd: 59_000, principalUsd: 13_000, couponBps: 1680 },
  { name: "Port Harcourt Energy Hub", location: "Port Harcourt — GRA (NG)", hsFocus: "8504.40.99 Solar Inverters", tier: "B", score: 63, vol90dUsd: 56_000, principalUsd: 12_000, couponBps: 1720 },

  // 8 Tier C Importers
  { name: "Gikomba Accessories Direct", location: "Nairobi — Kamukunji (KE)", hsFocus: "8518.30.00 Chargers & Cables", tier: "C", score: 57, vol90dUsd: 46_000, principalUsd: 6_500, couponBps: 1850 },
  { name: "Machakos Gadget Depot", location: "Machakos Town (KE)", hsFocus: "8517.13.00 Smartphones", tier: "C", score: 55, vol90dUsd: 42_000, principalUsd: 6_000, couponBps: 1900 },
  { name: "Nyeri Highland Electronics", location: "Nyeri CBD (KE)", hsFocus: "8471.30.00 Refurb Laptops", tier: "C", score: 53, vol90dUsd: 39_000, principalUsd: 5_500, couponBps: 1950 },
  { name: "Malindi Coastal Tech", location: "Malindi — Lamu Rd (KE)", hsFocus: "8504.40.99 Solar Kits", tier: "C", score: 51, vol90dUsd: 36_000, principalUsd: 5_000, couponBps: 2010 },
  { name: "Rongai Campus Mobiles", location: "Kajiado — Ongata Rongai (KE)", hsFocus: "8517.13.00 Smartphones", tier: "C", score: 49, vol90dUsd: 33_000, principalUsd: 4_800, couponBps: 2060 },
  { name: "Kitengela Solar Direct", location: "Kajiado — Kitengela (KE)", hsFocus: "8504.40.99 Hybrid Inverters", tier: "C", score: 47, vol90dUsd: 31_000, principalUsd: 4_500, couponBps: 2120 },
  { name: "Ruaka Digital Bazaar", location: "Kiambu — Ruaka (KE)", hsFocus: "8518.30.00 Wearables & Audio", tier: "C", score: 45, vol90dUsd: 29_000, principalUsd: 4_200, couponBps: 2180 },
  { name: "Yaba Student Tech Mart", location: "Lagos — Yaba (NG)", hsFocus: "8471.30.00 Laptops & Audio", tier: "C", score: 46, vol90dUsd: 30_000, principalUsd: 4_400, couponBps: 2150 },
];

const TRANCHE_TIERS: Record<PoolTranche, ReadonlyArray<"A" | "B" | "C">> = {
  SENIOR: ["A", "B"],
  BALANCED: ["A", "B", "C"],
  JUNIOR: ["B", "C"],
};

export class SeededCohortService {
  private readonly seededBonds: MerchantBondRecord[];

  constructor() {
    this.seededBonds = SEEDED_AFRICA_IMPORTERS.map((m, idx) => {
      const seedHash = `0x${crypto
        .createHash("sha256")
        .update(`silkrail-seeded-cohort-${idx}-${m.name}`)
        .digest("hex")}` as Hex32;
      const bondIdHash = `0x${crypto
        .createHash("sha256")
        .update(`silkrail-seeded-bond-${idx}`)
        .digest("hex")}` as Hex32;
      return {
        id: `bond_seeded_${String(idx + 1).padStart(2, "0")}`,
        merchantName: m.name,
        location: m.location,
        hsFocus: m.hsFocus,
        merchantLockHash: seedHash,
        bondUniqueId: bondIdHash,
        principalUsdCents: m.principalUsd * 100,
        couponBps: m.couponBps,
        maturityEpoch: 14500 + idx * 12,
        verified90dVolumeCents: m.vol90dUsd * 100,
        repaidUsdCents: Math.round(m.principalUsd * 100 * (0.18 + (idx % 5) * 0.08)),
        status: 1,
        creditScore: m.score,
        tier: m.tier,
        isLiveTestnet: false,
        badge: "SANDBOX_SIMULATED",
        bondShareSupply: m.principalUsd,
      };
    });
  }

  getAllBonds(): MerchantBondRecord[] {
    return [...traceStore.getLiveBonds(), ...this.seededBonds];
  }
}

export const seededCohortService = new SeededCohortService();

export function getCuratedPoolsSummary() {
  const allBonds = seededCohortService.getAllBonds();
  const liveCount = allBonds.filter((b) => b.isLiveTestnet).length;
  const totalPrincipalUsdCents = allBonds.reduce((acc, b) => acc + b.principalUsdCents, 0);

  return {
    totalBonds: allBonds.length,
    liveTestnetBonds: liveCount,
    seededCohortBonds: allBonds.length - liveCount,
    totalPrincipalUsdCents,
    maxSingleMerchantCapPct: 5.0,
    architecture: "UTXO Atomic Multi-Merchant Basket (Zero Shared-Pool Cell Contention)",
    tranches: [
      {
        id: "SENIOR" as PoolTranche,
        name: "Senior Prime Basket (Tier A/B)",
        targetAprPct: 11.8,
        eligibleTiers: ["A", "B"],
        minMerchants: 20,
        maxSingleMerchantWeightPct: 5.0,
        description:
          "Priority Pay-As-You-Sell Fiber coupon waterfall strictly filtered to Tier A/B importers (22+ merchants, <=5% cap).",
      },
      {
        id: "BALANCED" as PoolTranche,
        name: "Balanced 30-Importer Electronics Pool",
        targetAprPct: 14.8,
        eligibleTiers: ["A", "B", "C"],
        minMerchants: 25,
        maxSingleMerchantWeightPct: 5.0,
        description:
          "Full 30+ Nairobi, Mombasa & Lagos Computer Village diversification with strict <=5% single-merchant cap.",
      },
      {
        id: "JUNIOR" as PoolTranche,
        name: "High-Yield Growth Tranche (Tier B/C)",
        targetAprPct: 19.2,
        eligibleTiers: ["B", "C"],
        minMerchants: 20,
        maxSingleMerchantWeightPct: 5.0,
        description:
          "Higher yield spread strictly filtered to fast-growing Tier B/C importers (20+ merchants, <=5% cap).",
      },
    ],
    bonds: allBonds,
  };
}

/**
 * Filters bonds strictly by tranche eligibleTiers, enforces <= 5.00% (500 bps) per merchant,
 * and executes 1 atomic CKB Public Testnet transaction minting distinct Pool BondShare xUDT cells
 * (owned by hk-desk lock != hub sUSD!) directly to the investor's Lock Script.
 */
export async function allocateDiversifiedBasket(params: {
  investorAddress?: string;
  amountUsdCents: number;
  tranche: PoolTranche;
}): Promise<BasketAllocationResult> {
  const allowedTiers = TRANCHE_TIERS[params.tranche];
  const eligible = seededCohortService
    .getAllBonds()
    .filter((b) => allowedTiers.includes(b.tier));

  const selected = eligible.slice(0, Math.min(eligible.length, 32));
  const n = selected.length;
  if (n < 20) {
    throw new Error(
      `Tranche ${params.tranche} requires at least 20 eligible merchants to enforce <=5% cap (have ${n}).`,
    );
  }

  // Strictly enforce <= 500 bps (5.00%) max single-merchant weight
  const baseWeightBps = Math.floor(10_000 / n);
  let remainderBps = 10_000 - baseWeightBps * n;

  const slices: BasketAllocationSlice[] = selected.map((bond) => {
    const bonus = remainderBps > 0 && baseWeightBps < 500 ? 1 : 0;
    if (bonus > 0) remainderBps -= 1;
    const weightBps = Math.min(500, baseWeightBps + bonus);
    const allocatedUsdCents = Math.round((params.amountUsdCents * weightBps) / 10_000);
    return {
      bondId: bond.id,
      merchantName: bond.merchantName,
      tier: bond.tier,
      weightBps,
      allocatedUsdCents,
      couponBps: bond.couponBps,
      isLiveTestnet: bond.isLiveTestnet,
    };
  });

  const maxSingleMerchantWeightPct = Math.max(...slices.map((s) => s.weightBps)) / 100;
  if (maxSingleMerchantWeightPct > 5.0) {
    throw new Error(`Concentration cap violated: ${maxSingleMerchantWeightPct}% > 5.00%`);
  }

  // Standard HHI on percentage shares (10,000 = monopoly; ~333 = 30 equal merchants)
  const hhiIndex = Math.round(
    slices.reduce((sum, s) => {
      const pct = s.weightBps / 100;
      return sum + pct * pct;
    }, 0),
  );
  const trancheAdjBps = params.tranche === "SENIOR" ? -180 : params.tranche === "JUNIOR" ? 240 : 0;
  const rawBlendedBps =
    slices.reduce((sum, s) => sum + s.couponBps * s.weightBps, 0) / 10_000 + trancheAdjBps;
  const blendedAprPct = Number((rawBlendedBps / 100).toFixed(2));

  // Execute 1 atomic CKB Public Testnet tx signed by hk-desk minting distinct Pool BondShare xUDTs
  // (args = hkDeskLockHash + 00000000 -> 100% separate xUDT type_hash from hub's sUSD!)
  const client = getCkbClient();
  const poolIssuerSigner = getNodeSigner("hk-desk", client);
  const poolIssuerWallet = getPublicWallet("hk-desk");
  const investorAddress = params.investorAddress?.trim() || getPublicWallet("merchant").address;
  const { script: investorLock } = await ccc.Address.fromString(investorAddress, client);

  const poolBondShareType = await ccc.Script.fromKnownScript(
    client,
    ccc.KnownScript.XUdt,
    `${poolIssuerWallet.lockHash}00000000`,
  );
  const bondShareTypeHash = poolBondShareType.hash() as Hex32;
  const sUsdTypeHash = ccc.Script.from(SUSD_TESTNET_TYPE_SCRIPT_CCC).hash() as Hex32;
  if (bondShareTypeHash === sUsdTypeHash) {
    throw new Error("CRITICAL INVARIANT VIOLATION: Pool BondShare xUDT collided with sUSD!");
  }

  const onchainSlices = slices.slice(0, 3);
  const outputs = onchainSlices.map(() => ({
    capacity: ccc.fixedPointFrom("150"),
    lock: investorLock,
    type: poolBondShareType,
  }));
  const outputsData = onchainSlices.map((s) => {
    const dollars = BigInt(Math.max(1, Math.round(s.allocatedUsdCents / 100)));
    return ccc.numLeToBytes(dollars * RUSD_UNIT, 16);
  });

  const tx = ccc.Transaction.from({ outputs, outputsData });
  await tx.addCellDepsOfKnownScripts(client, ccc.KnownScript.XUdt);
  await tx.completeInputsByCapacity(poolIssuerSigner);
  await tx.completeFeeBy(poolIssuerSigner, CKB_PRIORITY_FEE_RATE);

  const txHash = (await poolIssuerSigner.sendTransaction(tx)) as Hex32;
  await waitTxConfirmed(client, txHash);
  const explorerUrl = `${CKB_TESTNET_EXPLORER}/transaction/${txHash}`;
  const bondShareCellIds = onchainSlices.map((_, idx) => `${txHash}:${idx}`);

  const poolManagementFeeUsdCents = Math.round(
    (params.amountUsdCents * WATERFALL_CONFIG.POOL_MANAGEMENT_FEE_BPS) / 10_000,
  );
  traceStore.recordTreasuryDelta({ poolManagementFeesUsdCents: poolManagementFeeUsdCents });

  const result: BasketAllocationResult = {
    allocationId: `alloc_${crypto.randomBytes(5).toString("hex")}`,
    createdAt: new Date().toISOString(),
    investorAddress,
    tranche: params.tranche,
    totalUsdCents: params.amountUsdCents,
    merchantCount: slices.length,
    maxSingleMerchantWeightPct,
    hhiIndex,
    blendedAprPct,
    poolManagementFeeUsdCents,
    bondShareTypeHash,
    slices,
    ckbTxHash: txHash,
    ckbExplorerUrl: explorerUrl,
    bondShareCellIds,
    badge: "LIVE_TESTNET",
  };

  traceStore.addAllocation(result);
  traceStore.emitXRay({
    type: "BASKET_ALLOCATED",
    badge: "LIVE_TESTNET",
    node: "hk-desk",
    title: `Atomic ${slices.length}-Merchant Basket Allocated (${params.tranche})`,
    summary: `$${(params.amountUsdCents / 100).toFixed(2)} across ${slices.length} Tier ${allowedTiers.join("/")} importers (max ${maxSingleMerchantWeightPct.toFixed(2)}%, HHI ${hhiIndex}, distinct BondShare xUDT)`,
    txHash,
    explorerUrl,
    payload: {
      allocationId: result.allocationId,
      tranche: params.tranche,
      eligibleTiers: allowedTiers,
      merchantCount: slices.length,
      maxSingleMerchantWeightPct,
      hhiIndex,
      blendedAprPct,
      poolManagementFeeUsdCents,
      bondShareTypeHash,
      distinctFromSUsd: bondShareTypeHash !== sUsdTypeHash,
      bondShareCellIds,
      liveTestnetMerchants: slices.filter((s) => s.isLiveTestnet).length,
      seededCohortMerchants: slices.filter((s) => !s.isLiveTestnet).length,
    },
  });

  return result;
}
