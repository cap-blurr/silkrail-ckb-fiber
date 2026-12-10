/**
 * ARCHITECTURE:
 *   ROLE: Canonical TypeScript domain types for SilkRail trades, AI invoices, bonds, 25-merchant pools, and X-Ray events.
 *   CALLED BY: packages/shared/src/codec.ts, apps/api/*, apps/web/*, and scripts/*.
 *   CALLS: ./constants.js
 *   ASSETS & STATE: Models KES, Base USDC, Fiber sUSD/RUSD Hold Invoices, CKB 145B receipts, 68B bonds, and BondShare xUDTs.
 *   SECURITY INVARIANT: Uses string-encoded BigInt / integer USD cents and hex hashes (0x...) — never floating-point money.
 */

import type { FiberNodeRole } from "./constants.js";

export type Hex32 = `0x${string}`;

export type VerificationBadge = "LIVE_TESTNET" | "SANDBOX_SIMULATED" | "SANDBOX_FALLBACK";

export type BankRail = "HK_CHATS" | "XTRANSFER_USD" | "LIANLIAN_EXPORT";
export type KenyaRail = "ke-mpesa-rail-04" | "ke-bank-rail-01";

export interface InvoiceLineItem {
  description: string;
  hsCode: string;
  quantity: number;
  unitUsdCents: number;
  imeiManifestHash?: Hex32;
}

export interface CommercialInvoice {
  invoiceNumber: string;
  issuedAt: string;
  incoterms: "FOB Shenzhen" | "CIF Mombasa" | "EXW Hong Kong";
  importerName: string;
  importerKraPin: string;
  supplierName: string;
  supplierRegistration: string;
  beneficiaryBankRail: BankRail;
  beneficiaryAccount: string;
  beneficiarySwift: string;
  items: InvoiceLineItem[];
  totalUsdCents: number;
  generatorMode: "GLM_VISION" | "GLM_TEXT" | "DETERMINISTIC_FALLBACK";
  canonicalJson: string;
  invoiceHash: Hex32;
}

export type TradeStage =
  | "CREATED"
  | "INVOICE_HASHED"
  | "QADI_QUOTED"
  | "KES_COLLECTED_USDC_SETTLED"
  | "FIBER_HOLD_LOCKED"
  | "CHINA_PAYOUT_SETTLED"
  | "FIBER_PREIMAGE_REVEALED"
  | "CKB_RECEIPT_ANCHORED"
  | "CANCELLED_REFUNDED"
  | "FAILED";

export interface TradeOrder {
  id: string;
  createdAt: string;
  stage: TradeStage;
  importerName: string;
  merchantLockHash: Hex32;
  supplierName: string;
  supplierIdHash: Hex32;
  kenyaRail: KenyaRail;
  bankRail: BankRail;
  usdCents: number;
  kesAmount: number;
  fxRateKesPerUsd: number;
  fiberScaleSUsd: string; // Scaled testnet Fiber amount (e.g., "1.25" sUSD for $1,250 demo)
  invoice: CommercialInvoice;
  qadi: {
    quoteId: string;
    orderId?: string;
    rail: KenyaRail;
    badge: VerificationBadge;
    baseUsdcAmount: string;
    webhookFulfilledAt?: string;
    rawResponse?: Record<string, unknown>;
  };
  fiber?: {
    paymentHash: Hex32;
    preimage?: Hex32;
    invoiceAddress: string;
    status: "Created" | "Inflight" | "Success" | "Cancelled" | "Failed";
    amountSUsd: string;
    fee?: string;
    badge: VerificationBadge;
  };
  chinaPayout?: {
    adapter: "SandboxChinaBankSimulator" | "LianLianBvnkAdapter";
    payoutRef: string;
    bankRail: BankRail;
    status: "PENDING" | "PROCESSING" | "SETTLED" | "FAILED";
    chatsReference?: string;
    bankProofHash?: Hex32;
    badge: VerificationBadge;
  };
  ckbReceipt?: {
    txHash: Hex32;
    explorerUrl: string;
    cellDataHex: `0x${string}`;
    settledAt: number;
    badge: VerificationBadge;
  };
}

export interface TripleEntryReceiptData {
  version: number;
  merchantLockHash: Hex32;
  supplierIdHash: Hex32;
  invoiceHash: Hex32;
  paymentHash: Hex32;
  usdCents: bigint;
  settledAt: bigint;
}

export type BondStatus = 0 | 1 | 2 | 3; // 0=Fundraising, 1=Active, 2=Repaid, 3=Defaulted

export interface MerchantBondData {
  version: number;
  merchantLockHash: Hex32;
  principalUsdCents: bigint;
  couponBps: number;
  maturityEpoch: bigint;
  verified90dVolumeCents: bigint;
  repaidUsdCents: bigint;
  status: BondStatus;
}

export interface CreditScoreBreakdown {
  merchantLockHash: Hex32;
  merchantName: string;
  receiptCount: number;
  verified90dVolumeCents: number;
  uniqueSuppliers: number;
  v90Score: number;
  repayScore: number;
  cadenceScore: number;
  supplierDiversityScore: number;
  totalScore: number;
  tier: "A" | "B" | "C" | "D";
  maxBondCapUsdCents: number;
  suggestedCouponBps: number;
  receiptOutPoints: Array<{ txHash: Hex32; index: number }>;
  badge: VerificationBadge;
}

export interface MerchantBondRecord {
  id: string;
  merchantName: string;
  location: string;
  hsFocus: string;
  merchantLockHash: Hex32;
  bondUniqueId: Hex32;
  principalUsdCents: number;
  couponBps: number;
  maturityEpoch: number;
  verified90dVolumeCents: number;
  repaidUsdCents: number;
  status: BondStatus;
  creditScore: number;
  tier: "A" | "B" | "C";
  isLiveTestnet: boolean;
  badge: VerificationBadge;
  bondTxHash?: Hex32;
  bondExplorerUrl?: string;
  bondShareUdtArgs?: Hex32;
  bondShareSupply?: number;
}

export type PoolTranche = "SENIOR" | "BALANCED" | "JUNIOR";

export interface BasketAllocationSlice {
  bondId: string;
  merchantName: string;
  tier: "A" | "B" | "C";
  weightBps: number; // Max 500 bps (<= 5.00% single-merchant cap!)
  allocatedUsdCents: number;
  couponBps: number;
  isLiveTestnet: boolean;
}

export interface BasketAllocationResult {
  allocationId: string;
  createdAt: string;
  investorAddress: string;
  tranche: PoolTranche;
  totalUsdCents: number;
  merchantCount: number;
  maxSingleMerchantWeightPct: number;
  hhiIndex: number;
  blendedAprPct: number;
  slices: BasketAllocationSlice[];
  ckbTxHash?: Hex32;
  ckbExplorerUrl?: string;
  bondShareCellIds: string[];
  badge: VerificationBadge;
}

export interface MicroCouponStreamEvent {
  id: string;
  timestamp: string;
  bondId: string;
  merchantName: string;
  itemSold: string;
  retailSaleKes: number;
  retailSaleUsdCents: number;
  sweepPct: number;
  repaymentUsdCents: number;
  fiberAmountSUsd: string;
  fiberPaymentHash: Hex32;
  fiberStatus: "Success" | "Failed";
  latencyMs: number;
  newRepaidUsdCents: number;
  badge: VerificationBadge;
}

export type XRayEventType =
  | "QADI_QUOTE"
  | "AI_INVOICE_HASHED"
  | "FIBER_HOLD_CREATED"
  | "FIBER_PAYMENT_INFLIGHT"
  | "CHINA_PAYOUT_SETTLED"
  | "FIBER_PREIMAGE_REVEALED"
  | "FIBER_HOLD_CANCELLED"
  | "CKB_RECEIPT_ANCHORED"
  | "BOND_ISSUED"
  | "BASKET_ALLOCATED"
  | "COUPON_STREAMED";

export interface XRayEvent {
  id: string;
  timestamp: string;
  type: XRayEventType;
  badge: VerificationBadge;
  title: string;
  summary: string;
  node?: FiberNodeRole;
  txHash?: Hex32;
  explorerUrl?: string;
  paymentHash?: Hex32;
  invoiceHash?: Hex32;
  payload: Record<string, unknown>;
}

export interface DeployedScriptsManifest {
  network: "testnet";
  deployedAt: string;
  deployerAddress: string;
  orchestratorLockHash: Hex32;
  tripleEntryReceiptType: {
    codeHash: Hex32;
    hashType: "type";
    typeIdArgs: Hex32;
    cellDepOutPoint: {
      txHash: Hex32;
      index: number;
    };
    deployTxHash: Hex32;
    explorerUrl: string;
    binarySizeBytes: number;
  };
  merchantBondType: {
    codeHash: Hex32;
    hashType: "type";
    typeIdArgs: Hex32;
    cellDepOutPoint: {
      txHash: Hex32;
      index: number;
    };
    deployTxHash: Hex32;
    explorerUrl: string;
    binarySizeBytes: number;
  };
}
