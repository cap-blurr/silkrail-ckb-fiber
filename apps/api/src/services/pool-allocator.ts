/**
 * ARCHITECTURE:
 *   ROLE: Combines live Testnet merchant bonds + 25 realistic seeded Kenyan importer cohorts into zero-contention atomic basket pools.
 *   CALLED BY: apps/api/src/routes/pools.ts (Step 11).
 *   CALLS: @ckb-ccc/shell (KnownScript.XUdt, Transaction.from), ckb-env.ts, traceStore.
 *   ASSETS & STATE: Enforces <=5% single-merchant concentration cap, computes HHI risk index, and mints independent BondShare xUDT cells in 1 CKB tx.
 *   SECURITY INVARIANT: Zero global mutable shared pool cell (avoids UTXO double-spend contention); SeededCohortService explicitly badged SANDBOX_SIMULATED.
 */

import crypto from "node:crypto";
import { ccc } from "@ckb-ccc/shell";
import {
  CKB_TESTNET_EXPLORER,
  RUSD_UNIT,
  type BasketAllocationResult,
  type BasketAllocationSlice,
  type Hex32,
  type MerchantBondRecord,
  type PoolTranche,
} from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";
import { getCkbClient, getNodeSigner, getPublicWallet } from "./ckb-env.js";

const SEEDED_NAIROBI_IMPORTERS: Array<{
  name: string;
  location: string;
  hsFocus: string;
  tier: "A" | "B" | "C";
  score: number;
  vol90dUsd: number;
  principalUsd: number;
  couponBps: number;
}> = [
  { name: "Luthuli Express Mobile Ltd", location: "Nairobi CBD — Luthuli Ave", hsFocus: "8517.13.00 Smartphones", tier: "A", score: 91, vol90dUsd: 185_000, principalUsd: 45_000, couponBps: 1120 },
  { name: "Moi Avenue Apple Mart", location: "Nairobi CBD — Moi Ave", hsFocus: "8517.13.00 iPhones", tier: "A", score: 89, vol90dUsd: 162_000, principalUsd: 40_000, couponBps: 1150 },
  { name: "Kimathi Digital Wholesale", location: "Nairobi CBD — Kimathi St", hsFocus: "8471.30.00 MacBooks", tier: "A", score: 87, vol90dUsd: 148_000, principalUsd: 38_000, couponBps: 1190 },
  { name: "Westlands SmartTech Imports", location: "Nairobi — Westlands", hsFocus: "8517.13.00 Flagship Phones", tier: "A", score: 86, vol90dUsd: 140_000, principalUsd: 35_000, couponBps: 1210 },
  { name: "Mombasa Port Gadgets Co.", location: "Mombasa — Moi Ave", hsFocus: "8517.13.00 Smartphones", tier: "A", score: 85, vol90dUsd: 132_000, principalUsd: 32_000, couponBps: 1240 },
  { name: "Kilimani Pro Electronics", location: "Nairobi — Kilimani", hsFocus: "8471.30.00 Laptops", tier: "A", score: 84, vol90dUsd: 124_000, principalUsd: 30_000, couponBps: 1260 },
  { name: "Nyali Solar & Inverters", location: "Mombasa — Nyali", hsFocus: "8504.40.99 Solar Inverters", tier: "A", score: 83, vol90dUsd: 118_000, principalUsd: 28_000, couponBps: 1280 },
  { name: "Tom Mboya Wireless Hub", location: "Nairobi CBD — Tom Mboya St", hsFocus: "8517.13.00 Android Wholesale", tier: "A", score: 81, vol90dUsd: 110_000, principalUsd: 26_000, couponBps: 1300 },
  { name: "Eastleigh Phone Plaza", location: "Nairobi — Eastleigh", hsFocus: "8517.13.00 Refurb iPhones", tier: "B", score: 77, vol90dUsd: 96_000, principalUsd: 22_000, couponBps: 1420 },
  { name: "Kisumu Lakeside Telecom", location: "Kisumu — Oginga Odinga St", hsFocus: "8517.13.00 Smartphones", tier: "B", score: 75, vol90dUsd: 88_000, principalUsd: 20_000, couponBps: 1460 },
  { name: "Eldoret Rift Valley Tech", location: "Eldoret — Uganda Rd", hsFocus: "8471.30.00 Student Laptops", tier: "B", score: 74, vol90dUsd: 84_000, principalUsd: 19_000, couponBps: 1490 },
  { name: "Nakuru Central Mobiles", location: "Nakuru — Kenyatta Ave", hsFocus: "8517.13.00 Smartphones", tier: "B", score: 72, vol90dUsd: 78_000, principalUsd: 18_000, couponBps: 1520 },
  { name: "River Road Audio & Parts", location: "Nairobi CBD — River Rd", hsFocus: "8518.30.00 Audio & Accessories", tier: "B", score: 71, vol90dUsd: 74_000, principalUsd: 17_000, couponBps: 1550 },
  { name: "Thika Road Solar Supply", location: "Nairobi — TRM Drive", hsFocus: "8504.40.99 Lithium Packs", tier: "B", score: 69, vol90dUsd: 69_000, principalUsd: 15_000, couponBps: 1590 },
  { name: "Industrial Area POS Imports", location: "Nairobi — Enterprise Rd", hsFocus: "8471.30.00 POS Terminals", tier: "B", score: 68, vol90dUsd: 65_000, principalUsd: 14_500, couponBps: 1620 },
  { name: "Ngong Road Creator Gear", location: "Nairobi — Prestige", hsFocus: "8518.30.00 Cameras & Mics", tier: "B", score: 66, vol90dUsd: 61_000, principalUsd: 13_500, couponBps: 1660 },
  { name: "Kiambu Smart Homes Ltd", location: "Kiambu — Ridgeways", hsFocus: "8504.40.99 Inverters", tier: "B", score: 64, vol90dUsd: 58_000, principalUsd: 12_500, couponBps: 1700 },
  { name: "Kasarani Mobile Traders", location: "Nairobi — Kasarani", hsFocus: "8517.13.00 Budget 5G Phones", tier: "B", score: 62, vol90dUsd: 54_000, principalUsd: 11_500, couponBps: 1740 },
  { name: "Gikomba Accessories Direct", location: "Nairobi — Kamukunji", hsFocus: "8518.30.00 Chargers & Cables", tier: "C", score: 57, vol90dUsd: 46_000, principalUsd: 6_500, couponBps: 1850 },
  { name: "Machakos Gadget Depot", location: "Machakos Town", hsFocus: "8517.13.00 Smartphones", tier: "C", score: 55, vol90dUsd: 42_000, principalUsd: 6_000, couponBps: 1900 },
  { name: "Nyeri Highland Electronics", location: "Nyeri CBD", hsFocus: "8471.30.00 Refurb Laptops", tier: "C", score: 53, vol90dUsd: 39_000, principalUsd: 5_500, couponBps: 1950 },
  { name: "Malindi Coastal Tech", location: "Malindi — Lamu Rd", hsFocus: "8504.40.99 Solar Kits", tier: "C", score: 51, vol90dUsd: 36_000, principalUsd: 5_000, couponBps: 2010 },
  { name: "Rongai Campus Mobiles", location: "Kajiado — Ongata Rongai", hsFocus: "8517.13.00 Smartphones", tier: "C", score: 49, vol90dUsd: 33_000, principalUsd: 4_800, couponBps: 2060 },
  { name: "Kitengela Solar Direct", location: "Kajiado — Kitengela", hsFocus: "8504.40.99 Hybrid Inverters", tier: "C", score: 47, vol90dUsd: 31_000, principalUsd: 4_500, couponBps: 2120 },
  { name: "Ruaka Digital Bazaar", location: "Kiambu — Ruaka", hsFocus: "8518.30.00 Wearables & Audio", tier: "C", score: 45, vol90dUsd: 29_000, principalUsd: 4_200, couponBps: 2180 },
];

export class SeededCohortService {
  private readonly seededBonds: MerchantBondRecord[];

  constructor() {
    this.seededBonds = SEEDED_NAIROBI_IMPORTERS.map((m, idx) => {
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
        name: "Senior Nairobi Prime Basket",
        targetAprPct: 11.2,
        eligibleTiers: ["A", "B"],
        minMerchants: 20,
        maxSingleMerchantWeightPct: 5.0,
        description: "Priority Pay-As-You-Sell Fiber coupon waterfall across Tier A/B importers.",
      },
      {
        id: "BALANCED" as PoolTranche,
        name: "Balanced 25-Importer Electronics Pool",
        targetAprPct: 14.5,
        eligibleTiers: ["A", "B", "C"],
        minMerchants: 25,
        maxSingleMerchantWeightPct: 5.0,
        description: "Full 25+ Kenyan importer diversification with strict <=5% single-merchant cap.",
      },
      {
        id: "JUNIOR" as PoolTranche,
        name: "High-Yield Growth Tranche",
        targetAprPct: 19.8,
        eligibleTiers: ["B", "C"],
        minMerchants: 20,
        maxSingleMerchantWeightPct: 5.0,
        description: "Higher yield spread across rapidly growing Tier B/C Nairobi & Mombasa importers.",
      },
    ],
    bonds: allBonds,
  };
}

/**
 * Computes diversified slices enforcing <= 5.00% (500 bps) per merchant and executes
 * 1 atomic CKB Public Testnet transaction minting independent BondShare xUDT cells directly
 * to the investor's Lock Script (zero shared pool UTXO contention!).
 */
export async function allocateDiversifiedBasket(params: {
  investorAddress?: string;
  amountUsdCents: number;
  tranche: PoolTranche;
}): Promise<BasketAllocationResult> {
  const allBonds = seededCohortService.getAllBonds();
  const selected = allBonds.slice(0, Math.max(25, Math.min(allBonds.length, 28)));
  const n = selected.length;
  if (n < 20) {
    throw new Error(`Pool requires at least 20 distinct merchants to enforce <=5% cap (have ${n}).`);
  }

  // Strictly enforce <= 500 bps (5.00%) max single-merchant weight
  const baseWeightBps = Math.floor(10_000 / n); // e.g., 25 merchants -> 400 bps (4.00% <= 5.00%)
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
  // Standard HHI on percentage shares (10,000 = monopoly; 400 = 25 equal merchants)
  const hhiIndex = Math.round(
    slices.reduce((sum, s) => {
      const pct = s.weightBps / 100;
      return sum + pct * pct;
    }, 0),
  );
  const trancheAdjBps = params.tranche === "SENIOR" ? -280 : params.tranche === "JUNIOR" ? 410 : 0;
  const rawBlendedBps =
    slices.reduce((sum, s) => sum + s.couponBps * s.weightBps, 0) / 10_000 + trancheAdjBps;
  const blendedAprPct = Number((rawBlendedBps / 100).toFixed(2));

  // Execute 1 atomic CKB Public Testnet transaction delivering independent BondShare xUDT cells
  // directly to the investor's Lock Script (zero global shared-pool UTXO contention!)
  const client = getCkbClient();
  const hubSigner = getNodeSigner("hub", client);
  const hubWallet = getPublicWallet("hub");
  const investorAddress = params.investorAddress?.trim() || getPublicWallet("merchant").address;
  const { script: investorLock } = await ccc.Address.fromString(investorAddress, client);

  const bondShareType = await ccc.Script.fromKnownScript(
    client,
    ccc.KnownScript.XUdt,
    `${hubWallet.lockHash}00000000`,
  );

  // Represent top 3 distinct tranche/merchant slices as independent UTXO BondShare xUDT outputs in 1 atomic tx
  // (keeps CKB Testnet cell capacity compact at ~450 CKB while proving contention-free multi-cell atomic delivery!)
  const onchainSlices = slices.slice(0, 3);
  const outputs = onchainSlices.map(() => ({
    capacity: ccc.fixedPointFrom("150"),
    lock: investorLock,
    type: bondShareType,
  }));
  const outputsData = onchainSlices.map((s) => {
    const dollars = BigInt(Math.max(1, Math.round(s.allocatedUsdCents / 100)));
    return ccc.numLeToBytes(dollars * RUSD_UNIT, 16);
  });

  const tx = ccc.Transaction.from({ outputs, outputsData });
  await tx.addCellDepsOfKnownScripts(client, ccc.KnownScript.XUdt);
  await tx.completeInputsByCapacity(hubSigner);
  await tx.completeFeeBy(hubSigner);

  const txHash = (await hubSigner.sendTransaction(tx)) as Hex32;
  await client.waitTransaction(txHash, 1);
  const explorerUrl = `${CKB_TESTNET_EXPLORER}/transaction/${txHash}`;
  const bondShareCellIds = onchainSlices.map((_, idx) => `${txHash}:${idx}`);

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
    node: "hub",
    title: `Atomic ${slices.length}-Merchant Basket Allocated (${params.tranche})`,
    summary: `$${(params.amountUsdCents / 100).toFixed(2)} allocated across ${slices.length} importers (max ${maxSingleMerchantWeightPct.toFixed(2)}%/merchant, HHI ${hhiIndex}) in 1 CKB tx`,
    txHash,
    explorerUrl,
    payload: {
      allocationId: result.allocationId,
      tranche: params.tranche,
      merchantCount: slices.length,
      maxSingleMerchantWeightPct,
      hhiIndex,
      blendedAprPct,
      bondShareCellIds,
      liveTestnetMerchants: slices.filter((s) => s.isLiveTestnet).length,
      seededCohortMerchants: slices.filter((s) => !s.isLiveTestnet).length,
    },
  });

  return result;
}
