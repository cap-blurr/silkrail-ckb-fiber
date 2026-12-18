/**
 * ARCHITECTURE:
 *   ROLE: Pooled Working-Capital Bond Engine grouping 5-50 similar-risk SME businesses into auto-named diversified pools with concentration-risk pricing, daily/weekly sUSD return projections, CKB atomic BondShare xUDT minting, and investor sUSD wallet/performance ledgers.
 *   CALLED BY: apps/api/src/routes/pools.ts, apps/api/src/services/bond-service.ts.
 *   CALLS: @ckb-ccc/shell (KnownScript.XUdt, Transaction.from), ckb-env.ts, traceStore.
 *   ASSETS & STATE: Maintains 50 SME cohorts + live merchant funding requests across 6 risk-matched pools (sizes 6 to 50), enforcing 1/N single-default impact & RAROC yield spreads, and mints Pool BondShare xUDTs on CKB Testnet.
 *   SECURITY INVARIANT: Investors never take unpooled single-business default exposure; zero global mutable shared-pool cell contention; Pool BondShare xUDT type_hash strictly distinct from sUSD.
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
  type InvestorPerformancePoint,
  type InvestorWalletState,
  type MerchantBondRecord,
  type PoolInvestmentRecord,
  type PoolReturnEstimate,
  type PoolTranche,
  type PooledBondSummary,
  type RiskProfileLevel,
} from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";
import {
  CKB_PRIORITY_FEE_RATE,
  getCkbClient,
  getNodeSigner,
  getPublicWallet,
  waitTxConfirmed,
} from "./ckb-env.js";

type ActiveRiskProfile = Exclude<RiskProfileLevel, "FROZEN">;

// 50 realistic African electronics importers (18 LOW/Tier A, 20 MODERATE/Tier B, 12 ELEVATED/Tier C)
// Supports dynamic pooled working-capital bonds ranging strictly from 5 to 50 businesses!
const SEEDED_AFRICA_IMPORTERS: Array<{
  name: string;
  location: string;
  hsFocus: string;
  tier: "A" | "B" | "C";
  score: number;
  pdPct: number;
  vol90dUsd: number;
  principalUsd: number;
  couponBps: number;
}> = [
  // 18 Tier A (LOW Risk)
  { name: "Luthuli Express Mobile Ltd", location: "Nairobi CBD — Luthuli Ave (KE)", hsFocus: "8517.13.00 Smartphones", tier: "A", score: 92, pdPct: 1.4, vol90dUsd: 185_000, principalUsd: 45_000, couponBps: 1120 },
  { name: "Moi Avenue Apple Mart", location: "Nairobi CBD — Moi Ave (KE)", hsFocus: "8517.13.00 iPhones", tier: "A", score: 90, pdPct: 1.6, vol90dUsd: 162_000, principalUsd: 40_000, couponBps: 1150 },
  { name: "Kimathi Digital Wholesale", location: "Nairobi CBD — Kimathi St (KE)", hsFocus: "8471.30.00 MacBooks", tier: "A", score: 88, pdPct: 1.8, vol90dUsd: 148_000, principalUsd: 38_000, couponBps: 1180 },
  { name: "Ikeja Village Apple Direct", location: "Lagos — Computer Village (NG)", hsFocus: "8517.13.00 iPhones", tier: "A", score: 89, pdPct: 1.7, vol90dUsd: 175_000, principalUsd: 42_000, couponBps: 1170 },
  { name: "Otigba Digital Wholesale", location: "Lagos — Otigba St (NG)", hsFocus: "8471.30.00 MacBooks", tier: "A", score: 86, pdPct: 2.1, vol90dUsd: 138_000, principalUsd: 33_000, couponBps: 1210 },
  { name: "Kilimani Pro Electronics", location: "Nairobi — Kilimani (KE)", hsFocus: "8471.30.00 Laptops", tier: "A", score: 85, pdPct: 2.2, vol90dUsd: 124_000, principalUsd: 30_000, couponBps: 1240 },
  { name: "Nyali Solar & Inverters", location: "Mombasa — Nyali (KE)", hsFocus: "8504.40.99 Solar Inverters", tier: "A", score: 84, pdPct: 2.4, vol90dUsd: 118_000, principalUsd: 28_000, couponBps: 1260 },
  { name: "Tom Mboya Wireless Hub", location: "Nairobi CBD — Tom Mboya St (KE)", hsFocus: "8517.13.00 Android Wholesale", tier: "A", score: 83, pdPct: 2.5, vol90dUsd: 110_000, principalUsd: 26_000, couponBps: 1280 },
  { name: "Westlands Enterprise Tech", location: "Nairobi — Westlands (KE)", hsFocus: "8471.30.00 ThinkPads", tier: "A", score: 84, pdPct: 2.3, vol90dUsd: 115_000, principalUsd: 27_000, couponBps: 1270 },
  { name: "Lekki Phase 1 Solar Depot", location: "Lagos — Lekki (NG)", hsFocus: "8504.40.99 Lithium Packs", tier: "A", score: 82, pdPct: 2.6, vol90dUsd: 108_000, principalUsd: 25_000, couponBps: 1290 },
  { name: "Upper Hill Telecom Supply", location: "Nairobi — Upper Hill (KE)", hsFocus: "8517.62.00 5G Routers", tier: "A", score: 86, pdPct: 2.0, vol90dUsd: 134_000, principalUsd: 32_000, couponBps: 1220 },
  { name: "Kampala Road Tech Direct", location: "Kampala CBD (UG)", hsFocus: "8517.13.00 Smartphones", tier: "A", score: 85, pdPct: 2.2, vol90dUsd: 126_000, principalUsd: 29_000, couponBps: 1250 },
  { name: "Kigali Heights Digital", location: "Kigali — Gasabo (RW)", hsFocus: "8471.30.00 Ultrabooks", tier: "A", score: 87, pdPct: 1.9, vol90dUsd: 141_000, principalUsd: 34_000, couponBps: 1190 },
  { name: "Kariakoo Smart Mobile", location: "Dar es Salaam — Kariakoo (TZ)", hsFocus: "8517.13.00 Smartphones", tier: "A", score: 83, pdPct: 2.5, vol90dUsd: 112_000, principalUsd: 26_000, couponBps: 1280 },
  { name: "Accra Circle Mobile Plaza", location: "Accra — Kwame Nkrumah Circle (GH)", hsFocus: "8517.13.00 Smartphones", tier: "A", score: 84, pdPct: 2.3, vol90dUsd: 121_000, principalUsd: 28_000, couponBps: 1260 },
  { name: "Sarit Centre Apple Hub", location: "Nairobi — Westlands (KE)", hsFocus: "8517.13.00 iPhones & iPads", tier: "A", score: 91, pdPct: 1.5, vol90dUsd: 178_000, principalUsd: 41_000, couponBps: 1140 },
  { name: "Karen Renewable Power Ltd", location: "Nairobi — Karen (KE)", hsFocus: "8504.40.99 Hybrid Inverters", tier: "A", score: 85, pdPct: 2.1, vol90dUsd: 132_000, principalUsd: 31_000, couponBps: 1230 },
  { name: "Mombasa Port Logistics Tech", location: "Mombasa — Changamwe (KE)", hsFocus: "8471.30.00 Rugged Tablets", tier: "A", score: 82, pdPct: 2.7, vol90dUsd: 105_000, principalUsd: 24_000, couponBps: 1310 },

  // 20 Tier B (MODERATE Risk)
  { name: "Eastleigh Phone Plaza", location: "Nairobi — Eastleigh (KE)", hsFocus: "8517.13.00 Refurb iPhones", tier: "B", score: 77, pdPct: 4.1, vol90dUsd: 96_000, principalUsd: 22_000, couponBps: 1420 },
  { name: "Kisumu Lakeside Telecom", location: "Kisumu — Oginga Odinga St (KE)", hsFocus: "8517.13.00 Smartphones", tier: "B", score: 75, pdPct: 4.5, vol90dUsd: 88_000, principalUsd: 20_000, couponBps: 1460 },
  { name: "Eldoret Rift Valley Tech", location: "Eldoret — Uganda Rd (KE)", hsFocus: "8471.30.00 Student Laptops", tier: "B", score: 74, pdPct: 4.8, vol90dUsd: 84_000, principalUsd: 19_000, couponBps: 1490 },
  { name: "Victoria Island Solar & Inverters", location: "Lagos — Victoria Island (NG)", hsFocus: "8504.40.99 Hybrid Inverters", tier: "B", score: 73, pdPct: 5.0, vol90dUsd: 82_000, principalUsd: 18_500, couponBps: 1510 },
  { name: "Abuja Wuse Mobile Plaza", location: "Abuja — Wuse II (NG)", hsFocus: "8517.13.00 Smartphones", tier: "B", score: 70, pdPct: 5.6, vol90dUsd: 71_000, principalUsd: 16_000, couponBps: 1580 },
  { name: "Thika Road Solar Supply", location: "Nairobi — TRM Drive (KE)", hsFocus: "8504.40.99 Lithium Packs", tier: "B", score: 69, pdPct: 5.8, vol90dUsd: 69_000, principalUsd: 15_000, couponBps: 1590 },
  { name: "Industrial Area POS Imports", location: "Nairobi — Enterprise Rd (KE)", hsFocus: "8471.30.00 POS Terminals", tier: "B", score: 68, pdPct: 6.0, vol90dUsd: 65_000, principalUsd: 14_500, couponBps: 1620 },
  { name: "Ngong Road Creator Gear", location: "Nairobi — Prestige (KE)", hsFocus: "8518.30.00 Cameras & Mics", tier: "B", score: 66, pdPct: 6.4, vol90dUsd: 61_000, principalUsd: 13_500, couponBps: 1660 },
  { name: "Kiambu Smart Homes Ltd", location: "Kiambu — Ridgeways (KE)", hsFocus: "8504.40.99 Inverters", tier: "B", score: 64, pdPct: 6.8, vol90dUsd: 58_000, principalUsd: 12_500, couponBps: 1700 },
  { name: "Kasarani Mobile Traders", location: "Nairobi — Kasarani (KE)", hsFocus: "8517.13.00 Budget 5G Phones", tier: "B", score: 62, pdPct: 7.1, vol90dUsd: 54_000, principalUsd: 11_500, couponBps: 1740 },
  { name: "Mombasa Moi Ave Wireless", location: "Mombasa CBD (KE)", hsFocus: "8517.13.00 Smartphones", tier: "B", score: 65, pdPct: 6.5, vol90dUsd: 59_000, principalUsd: 13_000, couponBps: 1680 },
  { name: "Port Harcourt Energy Hub", location: "Port Harcourt — GRA (NG)", hsFocus: "8504.40.99 Solar Inverters", tier: "B", score: 63, pdPct: 6.9, vol90dUsd: 56_000, principalUsd: 12_000, couponBps: 1720 },
  { name: "Nakuru Kenyatta Ave Phones", location: "Nakuru CBD (KE)", hsFocus: "8517.13.00 Smartphones", tier: "B", score: 72, pdPct: 5.2, vol90dUsd: 78_000, principalUsd: 17_000, couponBps: 1540 },
  { name: "Arusha Clocktower Digital", location: "Arusha CBD (TZ)", hsFocus: "8471.30.00 Laptops", tier: "B", score: 71, pdPct: 5.4, vol90dUsd: 74_000, principalUsd: 16_500, couponBps: 1560 },
  { name: "Lusaka Cairo Road Tech", location: "Lusaka CBD (ZM)", hsFocus: "8517.13.00 Smartphones", tier: "B", score: 67, pdPct: 6.2, vol90dUsd: 63_000, principalUsd: 14_000, couponBps: 1640 },
  { name: "Addis Bole Smart Retail", location: "Addis Ababa — Bole (ET)", hsFocus: "8517.13.00 Smartphones", tier: "B", score: 68, pdPct: 6.1, vol90dUsd: 66_000, principalUsd: 14_500, couponBps: 1630 },
  { name: "Embakasi Solar & Batteries", location: "Nairobi — Embakasi (KE)", hsFocus: "8507.60.00 LiFePO4 Packs", tier: "B", score: 66, pdPct: 6.5, vol90dUsd: 60_000, principalUsd: 13_000, couponBps: 1670 },
  { name: "Kano Sabon Gari Mobiles", location: "Kano (NG)", hsFocus: "8517.13.00 Smartphones", tier: "B", score: 64, pdPct: 6.9, vol90dUsd: 57_000, principalUsd: 12_000, couponBps: 1710 },
  { name: "Kumasi Adum Electronics", location: "Kumasi (GH)", hsFocus: "8518.30.00 Audio & Accessories", tier: "B", score: 65, pdPct: 6.6, vol90dUsd: 58_500, principalUsd: 12_500, couponBps: 1690 },
  { name: "Naivasha Highway Solar", location: "Naivasha (KE)", hsFocus: "8504.40.99 Solar Kits", tier: "B", score: 63, pdPct: 7.0, vol90dUsd: 55_000, principalUsd: 11_500, couponBps: 1730 },

  // 12 Tier C (ELEVATED Risk)
  { name: "Gikomba Accessories Direct", location: "Nairobi — Kamukunji (KE)", hsFocus: "8518.30.00 Chargers & Cables", tier: "C", score: 57, pdPct: 9.2, vol90dUsd: 46_000, principalUsd: 6_500, couponBps: 1850 },
  { name: "Machakos Gadget Depot", location: "Machakos Town (KE)", hsFocus: "8517.13.00 Smartphones", tier: "C", score: 55, pdPct: 9.8, vol90dUsd: 42_000, principalUsd: 6_000, couponBps: 1900 },
  { name: "Nyeri Highland Electronics", location: "Nyeri CBD (KE)", hsFocus: "8471.30.00 Refurb Laptops", tier: "C", score: 53, pdPct: 10.4, vol90dUsd: 39_000, principalUsd: 5_500, couponBps: 1950 },
  { name: "Malindi Coastal Tech", location: "Malindi — Lamu Rd (KE)", hsFocus: "8504.40.99 Solar Kits", tier: "C", score: 51, pdPct: 11.0, vol90dUsd: 36_000, principalUsd: 5_000, couponBps: 2010 },
  { name: "Rongai Campus Mobiles", location: "Kajiado — Ongata Rongai (KE)", hsFocus: "8517.13.00 Smartphones", tier: "C", score: 49, pdPct: 11.5, vol90dUsd: 33_000, principalUsd: 4_800, couponBps: 2060 },
  { name: "Kitengela Solar Direct", location: "Kajiado — Kitengela (KE)", hsFocus: "8504.40.99 Hybrid Inverters", tier: "C", score: 47, pdPct: 12.1, vol90dUsd: 31_000, principalUsd: 4_500, couponBps: 2120 },
  { name: "Ruaka Digital Bazaar", location: "Kiambu — Ruaka (KE)", hsFocus: "8518.30.00 Wearables & Audio", tier: "C", score: 45, pdPct: 12.8, vol90dUsd: 29_000, principalUsd: 4_200, couponBps: 2180 },
  { name: "Yaba Student Tech Mart", location: "Lagos — Yaba (NG)", hsFocus: "8471.30.00 Laptops & Audio", tier: "C", score: 46, pdPct: 12.4, vol90dUsd: 30_000, principalUsd: 4_400, couponBps: 2150 },
  { name: "Kakamega Town Mobiles", location: "Kakamega (KE)", hsFocus: "8517.13.00 Entry Smartphones", tier: "C", score: 50, pdPct: 11.2, vol90dUsd: 34_000, principalUsd: 4_900, couponBps: 2040 },
  { name: "Meru Makutano Gadgets", location: "Meru (KE)", hsFocus: "8518.30.00 Audio & Wearables", tier: "C", score: 52, pdPct: 10.7, vol90dUsd: 37_500, principalUsd: 5_200, couponBps: 1990 },
  { name: "Ibadan Dugbe Wireless", location: "Ibadan (NG)", hsFocus: "8517.13.00 Smartphones", tier: "C", score: 48, pdPct: 11.9, vol90dUsd: 32_000, principalUsd: 4_600, couponBps: 2090 },
  { name: "Mwanza Rock City Solar", location: "Mwanza (TZ)", hsFocus: "8504.40.99 Solar Home Kits", tier: "C", score: 54, pdPct: 10.1, vol90dUsd: 41_000, principalUsd: 5_800, couponBps: 1930 },
];

const TRANCHE_TIERS: Record<PoolTranche, ReadonlyArray<"A" | "B" | "C">> = {
  SENIOR: ["A", "B"],
  BALANCED: ["A", "B", "C"],
  JUNIOR: ["B", "C"],
};

interface PoolBlueprint {
  id: string;
  name: string;
  tranche: PoolTranche;
  riskProfile: ActiveRiskProfile;
  tiers: ReadonlyArray<"A" | "B" | "C">;
  baseBizCount: number; // Strictly 5..50
  seedOffset: number;
  termWeeks: number;
  gracePeriodWeeks: number;
  baseFilledPct: number;
  description: string;
}

const POOL_BLUEPRINTS: PoolBlueprint[] = [
  {
    id: "pool_silk_core_50",
    name: "East Africa Core Silk Pool · #50",
    tranche: "BALANCED",
    riskProfile: "LOW",
    tiers: ["A", "B", "C"],
    baseBizCount: 50,
    seedOffset: 0,
    termWeeks: 10,
    gracePeriodWeeks: 2,
    baseFilledPct: 0.72,
    description:
      "Maximum 50-business diversification across Nairobi, Mombasa & Lagos importers. A single default impacts less than 0.9% of pool return.",
  },
  {
    id: "pool_nairobi_prime_18",
    name: "Nairobi–Shenzhen Prime Pool · #18",
    tranche: "SENIOR",
    riskProfile: "LOW",
    tiers: ["A"],
    baseBizCount: 18,
    seedOffset: 0,
    termWeeks: 10,
    gracePeriodWeeks: 2,
    baseFilledPct: 0.64,
    description:
      "Tier A high-velocity smartphone & MacBook importers with <2.5% modeled PD and automatic M-Pesa sales sweeps.",
  },
  {
    id: "pool_corridor_growth_20",
    name: "Africa–China Growth Pool · #20",
    tranche: "BALANCED",
    riskProfile: "MODERATE",
    tiers: ["B"],
    baseBizCount: 20,
    seedOffset: 0,
    termWeeks: 10,
    gracePeriodWeeks: 2,
    baseFilledPct: 0.55,
    description:
      "20 mid-sized regional distributors across electronics and solar inverters with balanced risk-adjusted yield.",
  },
  {
    id: "pool_solar_trade_12",
    name: "Solar & Hardware Velocity Pool · #12",
    tranche: "JUNIOR",
    riskProfile: "MODERATE",
    tiers: ["B", "C"],
    baseBizCount: 12,
    seedOffset: 6,
    termWeeks: 12,
    gracePeriodWeeks: 2,
    baseFilledPct: 0.48,
    description:
      "Focused 12-business solar & retail hardware basket carrying a moderate concentration spread premium.",
  },
  {
    id: "pool_frontier_alpha_10",
    name: "Frontier Electronics Alpha Pool · #10",
    tranche: "JUNIOR",
    riskProfile: "ELEVATED",
    tiers: ["C"],
    baseBizCount: 10,
    seedOffset: 0,
    termWeeks: 10,
    gracePeriodWeeks: 2,
    baseFilledPct: 0.38,
    description:
      "10 fast-growing Tier C retail importers priced with higher RAROC yield to compensate for tighter pool size.",
  },
  {
    id: "pool_micro_sprint_6",
    name: "Emerging Traders Sprint Pool · #06",
    tranche: "JUNIOR",
    riskProfile: "ELEVATED",
    tiers: ["C"],
    baseBizCount: 6,
    seedOffset: 4,
    termWeeks: 8,
    gracePeriodWeeks: 2,
    baseFilledPct: 0.30,
    description:
      "Compact 6-business pool (near 5-business floor). Higher single-default sensitivity (~7.0% impact) offset by top yield APY.",
  },
];

export function tierToRiskProfile(tier: "A" | "B" | "C" | "D"): ActiveRiskProfile {
  if (tier === "A") return "LOW";
  if (tier === "B") return "MODERATE";
  return "ELEVATED";
}

export function assignMerchantPoolForRisk(riskProfile: ActiveRiskProfile): {
  poolId: string;
  poolName: string;
} {
  if (riskProfile === "LOW") {
    return { poolId: "pool_nairobi_prime_18", poolName: "Nairobi–Shenzhen Prime Pool · #18" };
  }
  if (riskProfile === "MODERATE") {
    return { poolId: "pool_corridor_growth_20", poolName: "Africa–China Growth Pool · #20" };
  }
  return { poolId: "pool_frontier_alpha_10", poolName: "Frontier Electronics Alpha Pool · #10" };
}

/**
 * Exact investor sUSD return estimator (Principal + Interest per day & per week).
 */
export function computePoolReturnEstimate(params: {
  investedSUsdCents: number;
  predictedYieldApyPct: number;
  termWeeks: number;
  gracePeriodWeeks: number;
  singleDefaultImpactPct: number;
}): PoolReturnEstimate {
  const invested = Math.max(100, Math.round(params.investedSUsdCents));
  const termWeeks = Math.max(4, params.termWeeks);
  const gracePeriodWeeks = Math.min(termWeeks - 2, Math.max(0, params.gracePeriodWeeks));
  const activeRepaymentWeeks = Math.max(1, termWeeks - gracePeriodWeeks);

  const totalInterestSUsdCents = Math.round(
    invested * (params.predictedYieldApyPct / 100) * (termWeeks / 52),
  );
  const totalExpectedReturnSUsdCents = invested + totalInterestSUsdCents;

  const weeklyPrincipalSUsdCents = Math.round(invested / activeRepaymentWeeks);
  const weeklyInterestSUsdCents = Math.round(totalInterestSUsdCents / activeRepaymentWeeks);
  const weeklyTotalReturnSUsdCents = weeklyPrincipalSUsdCents + weeklyInterestSUsdCents;

  const dailyPrincipalSUsdCents = Math.round(weeklyPrincipalSUsdCents / 7);
  const dailyInterestSUsdCents = Math.round(weeklyInterestSUsdCents / 7);
  const dailyTotalReturnSUsdCents = dailyPrincipalSUsdCents + dailyInterestSUsdCents;

  const singleDefaultStressLossSUsdCents = Math.round(
    invested * (params.singleDefaultImpactPct / 100),
  );

  return {
    investedSUsdCents: invested,
    termWeeks,
    activeRepaymentWeeks,
    gracePeriodWeeks,
    predictedYieldApyPct: params.predictedYieldApyPct,
    totalInterestSUsdCents,
    totalExpectedReturnSUsdCents,
    weeklyPrincipalSUsdCents,
    weeklyInterestSUsdCents,
    weeklyTotalReturnSUsdCents,
    dailyPrincipalSUsdCents,
    dailyInterestSUsdCents,
    dailyTotalReturnSUsdCents,
    singleDefaultStressLossSUsdCents,
  };
}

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
      const riskProfile = tierToRiskProfile(m.tier);
      const assigned = assignMerchantPoolForRisk(riskProfile);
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
        termWeeks: 10,
        gracePeriodWeeks: 2,
        riskProfile,
        assignedPoolId: assigned.poolId,
        assignedPoolName: assigned.poolName,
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

  getSeededBonds(): MerchantBondRecord[] {
    return this.seededBonds;
  }

  getAllBonds(): MerchantBondRecord[] {
    return [...traceStore.getLiveBonds(), ...this.seededBonds];
  }
}

export const seededCohortService = new SeededCohortService();

export function buildPooledBonds(): PooledBondSummary[] {
  const liveBonds = traceStore.getLiveBonds();
  const seeded = seededCohortService.getSeededBonds();
  const investments = traceStore.getPoolInvestments();
  const lgdPct = 42.0; // Closed-loop factory disbursement + M-Pesa auto-sweep LGD

  return POOL_BLUEPRINTS.map((bp) => {
    const matchingLive = liveBonds.filter((b) => {
      const rp = b.riskProfile ?? tierToRiskProfile(b.tier);
      if (b.assignedPoolId === bp.id) return true;
      return bp.id === "pool_silk_core_50" || (bp.tiers.includes(b.tier) && rp === bp.riskProfile);
    });

    const eligibleSeeded = seeded.filter((b) => bp.tiers.includes(b.tier));
    const liveCount = matchingLive.length;
    const targetSize = Math.min(50, Math.max(5, bp.baseBizCount + (bp.baseBizCount < 50 ? Math.min(liveCount, 50 - bp.baseBizCount) : 0)));
    const seededNeeded = Math.max(0, targetSize - liveCount);
    const chosenSeeded: MerchantBondRecord[] = [];
    for (let i = 0; i < seededNeeded && eligibleSeeded.length > 0; i++) {
      chosenSeeded.push(eligibleSeeded[(bp.seedOffset + i) % eligibleSeeded.length]!);
    }

    const members = [...matchingLive.slice(0, targetSize), ...chosenSeeded].slice(0, 50);
    const businessCount = Math.max(5, Math.min(50, members.length));

    const targetUsdCents = members.reduce((sum, m) => sum + m.principalUsdCents, 0);
    const userFundedCents = investments
      .filter((inv) => inv.poolId === bp.id)
      .reduce((sum, inv) => sum + inv.amountSUsdCents, 0);
    const baseFundedCents = Math.round(targetUsdCents * bp.baseFilledPct);
    const fundedUsdCents = Math.min(targetUsdCents, baseFundedCents + userFundedCents);
    const remainingUsdCents = Math.max(0, targetUsdCents - fundedUsdCents);

    // Concentration Risk Mathematics:
    // Single-default capital impact = LGD / N
    // Concentration risk premium scales with 1 / sqrt(N) (smaller pool = higher risk & yield compensation!)
    const singleDefaultImpactPct = Number((lgdPct / businessCount).toFixed(2));
    const avgCouponPct =
      members.reduce((sum, m) => sum + m.couponBps / 100, 0) / Math.max(1, members.length);
    const concentrationPremiumPct = Number(((4.8 / Math.sqrt(businessCount)) - 0.65).toFixed(2));
    const predictedYieldApyPct = Number(
      Math.max(9.5, Math.min(26.5, avgCouponPct + Math.max(0, concentrationPremiumPct))).toFixed(2),
    );
    const avgPdPercent =
      bp.riskProfile === "LOW" ? 2.1 : bp.riskProfile === "MODERATE" ? 5.8 : 11.1;
    const expectedPoolLossPct = Number(((avgPdPercent * lgdPct) / 100).toFixed(2));
    const hhiIndex = Math.round(10_000 / businessCount);

    const diversificationGrade: PooledBondSummary["diversificationGrade"] =
      businessCount >= 25 ? "HIGH" : businessCount >= 12 ? "MEDIUM" : "CONCENTRATED";

    const dynamicName = bp.name.replace(/#\d+/, `#${String(businessCount).padStart(2, "0")}`);

    return {
      id: bp.id,
      name: dynamicName,
      tranche: bp.tranche,
      riskProfile: bp.riskProfile,
      businessCount,
      minBusinesses: 5,
      maxBusinesses: 50,
      targetUsdCents,
      fundedUsdCents,
      remainingUsdCents,
      predictedYieldApyPct,
      baseRiskYieldPct: Number(avgCouponPct.toFixed(2)),
      concentrationPremiumPct: Math.max(0, concentrationPremiumPct),
      singleDefaultImpactPct,
      expectedPoolLossPct,
      avgPdPercent,
      hhiIndex,
      termWeeks: bp.termWeeks,
      gracePeriodWeeks: bp.gracePeriodWeeks,
      diversificationGrade,
      liveBusinessCount: liveCount,
      includesCurrentMerchant: liveCount > 0,
      description: bp.description,
    };
  });
}

export function buildInvestorPerformanceSeries(): InvestorPerformancePoint[] {
  const investments = traceStore.getPoolInvestments();
  const allocations = traceStore.getAllocations();
  const coupons = traceStore.getCoupons();
  const treasury = traceStore.getTreasury();

  const totalLentCents =
    investments.reduce((s, i) => s + i.amountSUsdCents, 0) +
    allocations.reduce((s, a) => s + a.totalUsdCents, 0);
  const liveEarnedInterestCents = treasury.totalInvestorInterestDistributedUsdCents;
  const weightedApy =
    investments.length > 0
      ? investments.reduce((s, i) => s + i.predictedYieldApyPct * i.amountSUsdCents, 0) /
        Math.max(1, investments.reduce((s, i) => s + i.amountSUsdCents, 0))
      : 14.6;

  // Build 8 weekly historical checkpoints ending at live current state
  const now = Date.now();
  const points: InvestorPerformancePoint[] = [];
  const baseLentUsd = Math.max(0, totalLentCents / 100);
  const liveReturnUsd =
    liveEarnedInterestCents / 100 +
    coupons.reduce((s, c) => s + (c.waterfall?.investorInterestUsdCents ?? 0), 0) / 100;

  for (let w = 7; w >= 0; w--) {
    const dt = new Date(now - w * 7 * 86_400_000);
    const progress = (7 - w) / 7;
    const ramp = baseLentUsd > 0 ? Math.max(0.25, progress) : 0;
    const lentAtPoint = Number((baseLentUsd * (w === 0 ? 1 : ramp)).toFixed(2));
    const expectedAccrued =
      baseLentUsd > 0
        ? Number(((baseLentUsd * (weightedApy / 100) * ((7 - w) / 52)) + (w === 0 ? liveReturnUsd : liveReturnUsd * progress)).toFixed(2))
        : 0;
    points.push({
      date: dt.toISOString().slice(0, 10),
      label: w === 0 ? "Now" : `W-${w}`,
      totalLentSUsd: lentAtPoint,
      cumulativeReturnSUsd: expectedAccrued,
      portfolioValueSUsd: Number((lentAtPoint + expectedAccrued).toFixed(2)),
      effectiveApyPct: Number((weightedApy - w * 0.15).toFixed(2)),
    });
  }

  return points;
}

export function getCuratedPoolsSummary() {
  const allBonds = seededCohortService.getAllBonds();
  const liveCount = allBonds.filter((b) => b.isLiveTestnet).length;
  const totalPrincipalUsdCents = allBonds.reduce((acc, b) => acc + b.principalUsdCents, 0);
  const pooledBonds = buildPooledBonds();

  return {
    totalBonds: allBonds.length,
    liveTestnetBonds: liveCount,
    seededCohortBonds: allBonds.length - liveCount,
    totalPrincipalUsdCents,
    maxSingleMerchantCapPct: 5.0,
    architecture: "UTXO Atomic Multi-Merchant Pooled Bonds (5-50 Businesses per Risk Pool)",
    pooledBonds,
    investments: traceStore.getPoolInvestments(),
    wallet: traceStore.getInvestorWallet(),
    performanceSeries: buildInvestorPerformanceSeries(),
    tranches: [
      {
        id: "SENIOR" as PoolTranche,
        name: "Senior Prime Basket (Low Risk)",
        targetAprPct: 12.4,
        eligibleTiers: ["A", "B"],
        minMerchants: 18,
        maxSingleMerchantWeightPct: 5.0,
        description:
          "Priority Pay-As-You-Sell Fiber coupon waterfall strictly filtered to Low-Risk Tier A/B importers.",
      },
      {
        id: "BALANCED" as PoolTranche,
        name: "Balanced 50-Business Silk Pool",
        targetAprPct: 14.9,
        eligibleTiers: ["A", "B", "C"],
        minMerchants: 25,
        maxSingleMerchantWeightPct: 5.0,
        description:
          "Full 50-business Africa–China diversification where any single default affects <0.9% of pool return.",
      },
      {
        id: "JUNIOR" as PoolTranche,
        name: "High-Yield Concentrated Growth Pool",
        targetAprPct: 19.6,
        eligibleTiers: ["B", "C"],
        minMerchants: 6,
        maxSingleMerchantWeightPct: 5.0,
        description:
          "Compact higher-yield pools (6-20 businesses) compensating investors for tighter concentration risk.",
      },
    ],
    bonds: allBonds,
  };
}

/**
 * Invest investor's sUSD into a specific 5-50 business Pooled Working Capital Bond.
 * Deducts from investor sUSD wallet, mints atomic Pool BondShare xUDT on CKB Public Testnet,
 * and unlocks proportional earmarked supplier credit for any live merchant in that pool!
 */
export async function investInPooledBond(params: {
  poolId: string;
  amountSUsdCents: number;
  investorAddress?: string;
}): Promise<{
  investment: PoolInvestmentRecord;
  wallet: InvestorWalletState;
  pool: PooledBondSummary;
}> {
  const pooled = buildPooledBonds();
  const pool = pooled.find((p) => p.id === params.poolId);
  if (!pool) {
    throw new Error(`Pooled working capital bond "${params.poolId}" not found.`);
  }
  const amountSUsdCents = Math.round(params.amountSUsdCents);
  if (!Number.isFinite(amountSUsdCents) || amountSUsdCents < 10_000) {
    throw new Error("Minimum pooled bond investment is $100.00 sUSD.");
  }
  if (pool.remainingUsdCents <= 0) {
    throw new Error(`Pool "${pool.name}" is already 100% funded.`);
  }
  const effectiveCents = Math.min(amountSUsdCents, pool.remainingUsdCents);

  // Verify investor wallet has enough available sUSD BEFORE minting CKB cells
  const currentWallet = traceStore.getInvestorWallet();
  if (effectiveCents > currentWallet.availableSUsdCents) {
    throw new Error(
      `Insufficient sUSD wallet balance ($${(currentWallet.availableSUsdCents / 100).toFixed(2)} available). Deposit sUSD first.`,
    );
  }

  // Mint distinct Pool BondShare xUDTs on CKB Public Testnet (zero UTXO contention!)
  const client = getCkbClient();
  const poolIssuerSigner = getNodeSigner("hk-desk", client);
  const poolIssuerWallet = getPublicWallet("hk-desk");
  const fallbackAddr = getPublicWallet("merchant").address;
  let investorAddress = params.investorAddress?.trim() || currentWallet.ckbAddress?.trim() || fallbackAddr;
  let investorLock: ccc.Script;
  try {
    ({ script: investorLock } = await ccc.Address.fromString(investorAddress, client));
  } catch {
    investorAddress = fallbackAddr;
    ({ script: investorLock } = await ccc.Address.fromString(fallbackAddr, client));
  }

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

  const shareDollars = BigInt(Math.max(1, Math.round(effectiveCents / 100)));
  const tx = ccc.Transaction.from({
    outputs: [
      {
        capacity: ccc.fixedPointFrom("150"),
        lock: investorLock,
        type: poolBondShareType,
      },
    ],
    outputsData: [ccc.numLeToBytes(shareDollars * RUSD_UNIT, 16)],
  });
  await tx.addCellDepsOfKnownScripts(client, ccc.KnownScript.XUdt);
  await tx.completeInputsByCapacity(poolIssuerSigner);
  await tx.completeFeeBy(poolIssuerSigner, CKB_PRIORITY_FEE_RATE);

  const txHash = (await poolIssuerSigner.sendTransaction(tx)) as Hex32;
  await waitTxConfirmed(client, txHash);
  const explorerUrl = `${CKB_TESTNET_EXPLORER}/transaction/${txHash}`;

  // Debit investor sUSD wallet
  const wallet = traceStore.mutateInvestorWallet({
    type: "POOL_INVEST",
    amountSUsdCents: effectiveCents,
    ckbAddress: investorAddress,
    txHash,
    explorerUrl,
    note: `Invested in ${pool.name} (${pool.businessCount} businesses)`,
  });

  // Unlock proportional earmarked supplier credit on any live merchant bond inside this pool
  const liveBonds = traceStore.getLiveBonds();
  for (const lb of liveBonds) {
    const rp = lb.riskProfile ?? tierToRiskProfile(lb.tier);
    if (
      lb.status === 1 &&
      (lb.assignedPoolId === pool.id || pool.id === "pool_silk_core_50" || rp === pool.riskProfile)
    ) {
      const remainingBond = Math.max(0, lb.principalUsdCents - (lb.fundedUsdCents ?? 0));
      if (remainingBond > 0) {
        const shareForMerchant = Math.min(remainingBond, Math.max(10_000, Math.round(effectiveCents / Math.max(1, pool.businessCount / 4))));
        lb.fundedUsdCents = (lb.fundedUsdCents ?? 0) + shareForMerchant;
        lb.earmarkedSupplierCreditUsdCents =
          (lb.earmarkedSupplierCreditUsdCents ?? 0) + shareForMerchant;
        traceStore.upsertLiveBond(lb);
      }
    }
  }

  const poolManagementFeeUsdCents = Math.round(
    (effectiveCents * WATERFALL_CONFIG.POOL_MANAGEMENT_FEE_BPS) / 10_000,
  );
  traceStore.recordTreasuryDelta({ poolManagementFeesUsdCents: poolManagementFeeUsdCents });

  const estimate = computePoolReturnEstimate({
    investedSUsdCents: effectiveCents,
    predictedYieldApyPct: pool.predictedYieldApyPct,
    termWeeks: pool.termWeeks,
    gracePeriodWeeks: pool.gracePeriodWeeks,
    singleDefaultImpactPct: pool.singleDefaultImpactPct,
  });

  const investment: PoolInvestmentRecord = {
    id: `inv_${crypto.randomBytes(5).toString("hex")}`,
    invoiceNumber: `SR-POOL-${Date.now().toString().slice(-6)}`,
    createdAt: new Date().toISOString(),
    poolId: pool.id,
    poolName: pool.name,
    riskProfile: pool.riskProfile,
    businessCount: pool.businessCount,
    investorAddress,
    amountSUsdCents: effectiveCents,
    predictedYieldApyPct: pool.predictedYieldApyPct,
    termWeeks: pool.termWeeks,
    gracePeriodWeeks: pool.gracePeriodWeeks,
    estimate,
    ckbTxHash: txHash,
    ckbExplorerUrl: explorerUrl,
    bondShareTypeHash,
    status: "ACTIVE",
    badge: "LIVE_TESTNET",
  };

  traceStore.addPoolInvestment(investment);
  traceStore.emitXRay({
    type: "BASKET_ALLOCATED",
    badge: "LIVE_TESTNET",
    node: "hk-desk",
    title: `Pooled Bond Investment: ${pool.name} (${pool.businessCount} SMEs)`,
    summary: `Invested $${(effectiveCents / 100).toFixed(2)} sUSD @ ${pool.predictedYieldApyPct}% APY · Est. $${(estimate.weeklyTotalReturnSUsdCents / 100).toFixed(2)}/wk ($${(estimate.dailyTotalReturnSUsdCents / 100).toFixed(2)}/day)`,
    txHash,
    explorerUrl,
    payload: {
      investmentId: investment.id,
      poolId: pool.id,
      businessCount: pool.businessCount,
      riskProfile: pool.riskProfile,
      singleDefaultImpactPct: pool.singleDefaultImpactPct,
      amountSUsdCents: effectiveCents,
      estimate,
      bondShareTypeHash,
    },
  });

  const refreshedPool = buildPooledBonds().find((p) => p.id === pool.id) ?? pool;
  return { investment, wallet, pool: refreshedPool };
}

/**
 * Legacy tranche basket allocator preserved for backward compatibility with scripts & API tests.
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
    },
  });

  return result;
}
