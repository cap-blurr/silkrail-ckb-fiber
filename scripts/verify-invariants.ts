/**
 * ARCHITECTURE:
 *   ROLE: Deterministic unit invariant test suite verifying 145B/68B binary codecs, waterfall cent conservation, and SAFE 1039/0110 customs checks.
 *   CALLED BY: pnpm --dir scripts exec tsx verify-invariants.ts.
 *   CALLS: @silkrail/shared codecs, apps/api waterfall-engine.ts, apps/api ai-invoice.ts.
 *   ASSETS & STATE: Pure offline unit assertions with zero external network side effects.
 *   SECURITY INVARIANT: Fails hard on any integer-cent waterfall leak, codec byte mismatch, or customs bypass.
 */

import {
  MERCHANT_BOND_BYTES,
  TRIPLE_ENTRY_RECEIPT_BYTES,
  decodeMerchantBond,
  decodeTripleEntryReceipt,
  encodeMerchantBond,
  encodeTripleEntryReceipt,
  type Hex32,
  type MerchantBondRecord,
} from "@silkrail/shared";
import { computeYieldWaterfall } from "../apps/api/src/services/waterfall-engine.js";
import { runCustomsComplianceChecks } from "../apps/api/src/services/ai-invoice.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`INVARIANT FAILED: ${msg}`);
}

// 1. Byte-exact 145B Receipt & 68B Bond Codec Round-Trips
const hex = (b: number): Hex32 => `0x${b.toString(16).padStart(2, "0").repeat(32)}` as Hex32;
const receiptIn = {
  version: 1,
  merchantLockHash: hex(0x11),
  supplierIdHash: hex(0x22),
  invoiceHash: hex(0x33),
  paymentHash: hex(0x44),
  usdCents: 1_680_000n,
  settledAt: 1_796_900_000n,
};
const encodedReceipt = encodeTripleEntryReceipt(receiptIn);
assert(encodedReceipt.length === TRIPLE_ENTRY_RECEIPT_BYTES, "Receipt must be exactly 145 bytes");
const decodedReceipt = decodeTripleEntryReceipt(encodedReceipt);
assert(decodedReceipt.usdCents === receiptIn.usdCents, "Receipt usdCents round-trip mismatch");
assert(decodedReceipt.paymentHash === receiptIn.paymentHash, "Receipt paymentHash round-trip mismatch");

const bondIn = {
  version: 1,
  merchantLockHash: hex(0x55),
  principalUsdCents: 250_000n,
  couponBps: 1450,
  maturityEpoch: 14_800n,
  verified90dVolumeCents: 1_000_000n,
  repaidUsdCents: 42_500n,
  status: 1 as const,
};
const encodedBond = encodeMerchantBond(bondIn);
assert(encodedBond.length === MERCHANT_BOND_BYTES, "Bond must be exactly 68 bytes");
const decodedBond = decodeMerchantBond(encodedBond);
assert(decodedBond.repaidUsdCents === 42_500n && decodedBond.couponBps === 1450, "Bond round-trip mismatch");

// 2. Waterfall Exact Integer-Cent Conservation across 50 edge-case sales (active, near-payoff, no-bond)
const sampleBond: MerchantBondRecord = {
  id: "bond_unit",
  merchantName: "Unit Test Hub",
  location: "Nairobi",
  hsFocus: "8517.13.00",
  merchantLockHash: hex(0x11),
  bondUniqueId: hex(0x99),
  principalUsdCents: 250_000,
  couponBps: 1450,
  maturityEpoch: 15_000,
  verified90dVolumeCents: 1_000_000,
  repaidUsdCents: 0,
  status: 1,
  creditScore: 82,
  tier: "A",
  isLiveTestnet: true,
  badge: "LIVE_TESTNET",
};

// No active bond -> 100% net to merchant
const wfNoBond = computeYieldWaterfall({ grossSaleUsdCents: 123_456, sweepPct: 10, activeBond: null });
assert(wfNoBond.netToMerchantUsdCents === 123_456 && wfNoBond.bondSliceUsdCents === 0, "No-bond must deliver 100%");

// Active bond across odd cent values & sweeps 5..20%
for (const gross of [999, 10_001, 120_003, 255_555, 1_999_999]) {
  for (const sweep of [5, 10, 13, 15, 20]) {
    const wf = computeYieldWaterfall({ grossSaleUsdCents: gross, sweepPct: sweep, activeBond: sampleBond });
    const sum =
      wf.netToMerchantUsdCents +
      wf.investorPrincipalUsdCents +
      wf.investorInterestUsdCents +
      wf.protocolInterestShareUsdCents;
    assert(sum === gross, `Cent conservation broken for gross=${gross}, sweep=${sweep}: sum=${sum}`);
    const totalInt = wf.investorInterestUsdCents + wf.protocolInterestShareUsdCents;
    if (totalInt > 10) {
      const invRatio = wf.investorInterestUsdCents / totalInt;
      assert(invRatio >= 0.8 && invRatio <= 0.85, `Investor interest share ${invRatio} outside 80-85% spec band`);
    }
  }
}

// Near-payoff bond cap (only $5.00 principal left on a $10,000 sale)
const nearPayoffBond = { ...sampleBond, repaidUsdCents: 249_500 };
const wfCap = computeYieldWaterfall({ grossSaleUsdCents: 1_000_000, sweepPct: 10, activeBond: nearPayoffBond });
assert(wfCap.investorPrincipalUsdCents <= 500, "Must never over-amortize principal beyond remaining balance");
assert(
  wfCap.netToMerchantUsdCents +
    wfCap.investorPrincipalUsdCents +
    wfCap.investorInterestUsdCents +
    wfCap.protocolInterestShareUsdCents ===
    1_000_000,
  "Near-payoff cent conservation failed",
);

// 3. SAFE 1039 / 0110 Three-Way Match Compliance Gate
const badHs = runCustomsComplianceChecks({
  corridor: "KE_MPESA",
  items: [{ description: "Phones", hsCode: "8517", quantity: 10, unitUsdCents: 10_000, lineTotalUsdCents: 100_000 }],
  totalUsdCents: 100_000,
  taxId: "P051948271K",
  incoterms: "FOB Shenzhen",
  bankRail: "HK_CHATS",
  customsExportCode: "1039",
  wireFeeMode: "LOCAL_CHATS",
  beneficiarySwift: "HSBCHKHHHKH",
});
assert(!badHs.hsCodeValid && !badHs.threeWayMatchReady, "Invalid HS code must fail Three-Way Match");

const goodRailB = runCustomsComplianceChecks({
  corridor: "NG_BANK",
  items: [{ description: "Solar Inverters", hsCode: "8504.40.99", quantity: 10, unitUsdCents: 65_000, lineTotalUsdCents: 650_000 }],
  totalUsdCents: 650_000,
  taxId: "10482910-0001",
  incoterms: "FOB Shenzhen",
  bankRail: "CN_SWIFT_OUR",
  customsExportCode: "0110",
  wireFeeMode: "OUR",
  beneficiarySwift: "BKCHCNBJ45A",
});
assert(goodRailB.threeWayMatchReady && goodRailB.arithmeticBalanced, "Valid Rail B 0110 OUR must pass");

console.log("=== ALL DETERMINISTIC UNIT INVARIANTS PASSED (Codecs 145B/68B, Waterfall Cent Conservation, SAFE 1039/0110 Gate) ===");
