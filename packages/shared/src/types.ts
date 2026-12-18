/**
 * ARCHITECTURE:
 *   ROLE: Canonical TypeScript domain types for SilkRail closed-loop checkouts, EVM relayer, AI customs, HK->China rails, 5-factor credit, bonds, pools, waterfall, and X-Ray events.
 *   CALLED BY: packages/shared/src/codec.ts, apps/api/*, apps/web/*, and scripts/*.
 *   CALLS: ./constants.js
 *   ASSETS & STATE: Models Loop 1 POS Checkout + EVM Relayer, Loop 2 GLM-5.3-Flash + Rail A/B HK->China + 145B receipts, Loop 3 68B bonds + distinct BondShare xUDTs + Yield Waterfall, and Loop 4 5-Factor Velocity Credit.
 *   SECURITY INVARIANT: Uses string-encoded BigInt / integer USD cents and hex hashes (0x...) — never floating-point money.
 */

import type { FiberNodeRole } from "./constants.js";

export type Hex32 = `0x${string}`;

export type VerificationBadge = "LIVE_TESTNET" | "SANDBOX_SIMULATED" | "SANDBOX_FALLBACK";

export type BankRail = "HK_CHATS" | "XTRANSFER_USD" | "LIANLIAN_EXPORT" | "CN_SWIFT_OUR";
export type CustomsExportCode = "1039" | "0110";
export type WireFeeMode = "LOCAL_CHATS" | "OUR";
export type ChinaPayoutAdapterName =
  | "AirwallexSandboxAdapter"
  | "SandboxChinaBankSimulator"
  | "LianLianBvnkAdapter";

export type PaymentCorridor = "KE_MPESA" | "NG_BANK";
export type LocalFiatCurrency = "KES" | "NGN";
export type OnrampProvider = "FONBNK" | "QADI";
export type OnrampRail =
  | "ke_safaricom_mpesa"
  | "ng_bank_transfer"
  | "ke-mpesa-rail-04"
  | "ke-bank-rail-01";
/** @deprecated Kept for backward compatibility with older scripts/state records. */
export type KenyaRail = "ke-mpesa-rail-04" | "ke-bank-rail-01";

export type AiGeneratorMode =
  | "GLM_5_3_FLASH"
  | "GLM_VISION"
  | "GLM_TEXT"
  | "DETERMINISTIC_FALLBACK";

export interface ThreeWayMatchBundle {
  wireFeeMode: WireFeeMode;
  customsExportCode: CustomsExportCode;
  customsExportLabel: string;
  exactAmountGuaranteed: boolean;
  invoiceHashBound: boolean;
  safeCompliant: boolean;
}

export interface CustomsComplianceChecks {
  hsCodeValid: boolean;
  arithmeticBalanced: boolean;
  taxIdPresent: boolean;
  incotermsValid: boolean;
  beneficiaryRailMatched: boolean;
  customsRegime: "EAC_CET_KE" | "NCS_NG";
  customsExportCode: CustomsExportCode;
  wireFeeMode: WireFeeMode;
  threeWayMatchReady: boolean;
  notes: string[];
}

export interface ProformaExtractionResult {
  supplierName: string;
  itemDescription: string;
  quantity: number;
  usdCents: number;
  hsCode: string;
  incoterms: "FOB Shenzhen" | "CIF Mombasa" | "CIF Lagos" | "EXW Hong Kong";
  bankRail: BankRail;
  customsExportCode: CustomsExportCode;
  wireFeeMode: WireFeeMode;
  beneficiaryAccount?: string;
  beneficiarySwift?: string;
  detectedLanguage: "BILINGUAL_CN_EN" | "ENGLISH" | "CHINESE";
  generatorMode: AiGeneratorMode;
  aiModel: string;
  badge: VerificationBadge;
  complianceChecks: CustomsComplianceChecks;
  extractionNotes: string;
}

export interface InvoiceLineItem {
  description: string;
  hsCode: string;
  quantity: number;
  unitUsdCents: number;
  lineTotalUsdCents?: number;
  imeiManifestHash?: Hex32;
}

export interface CommercialInvoice {
  invoiceNumber: string;
  issuedAt: string;
  incoterms: "FOB Shenzhen" | "CIF Mombasa" | "CIF Lagos" | "EXW Hong Kong";
  corridor?: PaymentCorridor;
  importerName: string;
  importerKraPin: string;
  importerTaxIdLabel?: "KRA PIN" | "FIRS TIN";
  supplierName: string;
  supplierRegistration: string;
  beneficiaryBankRail: BankRail;
  beneficiaryAccount: string;
  beneficiarySwift: string;
  customsExportCode?: CustomsExportCode;
  wireFeeMode?: WireFeeMode;
  items: InvoiceLineItem[];
  totalUsdCents: number;
  generatorMode: AiGeneratorMode | "OPENAI_LLM";
  aiModel?: string;
  complianceChecks?: CustomsComplianceChecks;
  canonicalJson: string;
  invoiceHash: Hex32;
}

export type TradeStage =
  | "CREATED"
  | "INVOICE_HASHED"
  | "ONRAMP_QUOTED"
  | "QADI_QUOTED"
  | "FIAT_COLLECTED_USDC_SETTLED"
  | "KES_COLLECTED_USDC_SETTLED"
  | "FIBER_HOLD_LOCKED"
  | "CHINA_PAYOUT_SETTLED"
  | "FIBER_PREIMAGE_REVEALED"
  | "CKB_RECEIPT_ANCHORED"
  | "CANCELLED_REFUNDED"
  | "FAILED";

export interface FiatOnrampRecord {
  provider: OnrampProvider;
  corridor: PaymentCorridor;
  quoteId: string;
  orderId?: string;
  rail: OnrampRail;
  institution: string;
  localCurrency: LocalFiatCurrency;
  localAmount: number;
  fxRatePerUsd: number;
  badge: VerificationBadge;
  baseUsdcAmount: string;
  treasuryWalletAddress?: string;
  stkPushPromptRef?: string;
  webhookEventType?: "fonbnk.order_completed" | "fiat_order.fulfilled";
  webhookFulfilledAt?: string;
  rawResponse?: Record<string, unknown>;
}

export interface EvmIngressProof {
  network: string;
  chainId: number;
  usdcContract: string;
  treasuryAddress: string;
  evmTxHash: Hex32;
  usdcAmountBaseUnits: string; // 6-decimal USDC base units
  usdcAmountDisplay: string;
  sUsdMappedAmount: string; // 1:1 USD mapped (or testnet-scaled) Fiber sUSD
  confirmations: number;
  requiredConfirmations: number;
  verifiedOnRpc: boolean;
  badge: VerificationBadge;
  observedAt: string;
}

export interface YieldWaterfallBreakdown {
  grossSaleUsdCents: number;
  sweepPct: number;
  netToMerchantUsdCents: number;
  bondSliceUsdCents: number;
  investorPrincipalUsdCents: number;
  investorInterestUsdCents: number;
  protocolInterestShareUsdCents: number;
  investorInterestShareBps: number;
  protocolInterestShareBps: number;
}

export interface MerchantCheckoutEvent {
  id: string;
  timestamp: string;
  status?: "SUCCESS" | "FAILED";
  failureReason?: string;
  corridor: PaymentCorridor;
  provider: OnrampProvider;
  localCurrency: LocalFiatCurrency;
  localAmount: number;
  fxRatePerUsd: number;
  skuDescription: string;
  customerPhoneHash: Hex32;
  grossUsdCents: number;
  onrampQuoteId: string;
  onrampBadge: VerificationBadge;
  evmIngress: EvmIngressProof;
  activeBondId?: string;
  bondAutoDeducted: boolean;
  waterfall: YieldWaterfallBreakdown;
  merchantFiberDelivery: {
    direction: "hub -> merchant";
    amountSUsd: string;
    paymentHash: Hex32;
    status: "Success" | "Failed";
    latencyMs: number;
    badge: VerificationBadge;
  };
  bondCouponEventId?: string;
  receiptNumber?: string;
  badge: VerificationBadge;
}

export interface ProtocolTreasuryLedger {
  fxSettlementMarginUsdCents: number;
  bondOriginationFeesUsdCents: number;
  couponInterestShareUsdCents: number;
  poolManagementFeesUsdCents: number;
  totalProtocolRevenueUsdCents: number;
  totalInvestorPrincipalDistributedUsdCents: number;
  totalInvestorInterestDistributedUsdCents: number;
  totalMerchantNetDeliveredUsdCents: number;
  updatedAt: string;
}

export type SupplierFundingMode = "WALLET_ONLY" | "LOAN_ONLY" | "HYBRID";

export interface TradeOrder {
  id: string;
  createdAt: string;
  stage: TradeStage;
  corridor?: PaymentCorridor;
  localCurrency?: LocalFiatCurrency;
  localAmount?: number;
  fxRatePerUsd?: number;
  importerName: string;
  merchantLockHash: Hex32;
  supplierName: string;
  supplierIdHash: Hex32;
  /** @deprecated Legacy alias preserved for persisted Testnet records. */
  kenyaRail?: KenyaRail;
  bankRail: BankRail;
  customsExportCode?: CustomsExportCode;
  wireFeeMode?: WireFeeMode;
  fundingMode?: SupplierFundingMode;
  walletAmountUsdCents?: number;
  loanAmountUsdCents?: number;
  fundedByBondId?: string;
  protocolFxFeeUsdCents?: number;
  usdCents: number;
  /** @deprecated Legacy KES alias preserved for persisted Testnet records. */
  kesAmount: number;
  /** @deprecated Legacy KES FX alias preserved for persisted Testnet records. */
  fxRateKesPerUsd: number;
  fiberScaleSUsd: string; // Scaled testnet Fiber amount (e.g., "1.25" sUSD for $1,250 demo)
  invoice: CommercialInvoice;
  onramp?: FiatOnrampRecord;
  /** @deprecated Legacy alias mirrored from onramp for backward compatibility. */
  qadi: {
    quoteId: string;
    orderId?: string;
    rail: OnrampRail;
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
    adapter: ChinaPayoutAdapterName;
    payoutRef: string;
    bankRail: BankRail;
    paymentMethod?: "LOCAL" | "SWIFT";
    feeMode?: WireFeeMode;
    customsExportCode?: CustomsExportCode;
    threeWayMatch?: ThreeWayMatchBundle;
    status: "PENDING" | "PROCESSING" | "SETTLED" | "FAILED";
    chatsReference?: string;
    bankProofHash?: Hex32;
    failureReason?: string;
    badge: VerificationBadge;
  };
  ckbReceipt?: {
    txHash: Hex32;
    explorerUrl: string;
    cellDataHex: `0x${string}`;
    settledAt: number;
    badge: VerificationBadge;
  };
  lastError?: string;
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

export interface AntiGamingCovenantStatus {
  status: "HEALTHY" | "WATCH" | "FROZEN";
  uniqueCustomerCount: number;
  customerPhoneEntropy: number; // Normalized 0..1 Shannon entropy (low = wash-sale risk)
  washSalePenaltyApplied: boolean;
  minWeeklySweepFloorUsdCents: number;
  actualWeeklySweepUsdCents: number;
  closedLoopDisbursementEnforced: boolean;
  notes: string[];
}

export type RiskProfileLevel = "LOW" | "MODERATE" | "ELEVATED" | "FROZEN";

export interface RiskFeatureContribution {
  key: string;
  label: string;
  rawValue: string;
  woe: number;
  informationValue: number;
  points: number;
  impact: "POSITIVE" | "NEUTRAL" | "NEGATIVE";
}

export interface RiskModelEvaluation {
  modelVersion: string;
  classifierName: string;
  regressionName: string;
  scorecardPoints: number; // 300-850 scaled WoE Logistic Regression scorecard
  pdPercent: number; // Calibrated 10-week Probability of Default (%)
  lgdPercent: number; // Loss Given Default (%)
  expectedLossPct: number; // PD * LGD (%)
  riskProfile: RiskProfileLevel;
  dynamicAdvanceRatePct: number; // Ridge regression predicted advance rate (<=35%)
  recommendedTermWeeks: number; // Default 10 weeks
  gracePeriodWeeks: number; // Default 2 weeks
  recommendedSweepPct: number;
  baseApyPct: number;
  cashFlowVolatilityCv: number;
  failureRatePct: number;
  ocfCoverageRatio: number;
  features: RiskFeatureContribution[];
}

export interface CreditScoreBreakdown {
  merchantLockHash: Hex32;
  merchantName: string;
  receiptCount: number;
  verified90dVolumeCents: number;
  uniqueSuppliers: number;
  /** Factor 1 (30%): Stock-to-Cash Turnover Velocity */
  velocityScore: number;
  medianDioDays: number;
  realizedGrossMarginPct: number;
  verifiedCheckoutCount: number;
  verifiedCheckoutVolumeUsdCents: number;
  /** Factor 2 (25%): Verified 90-Day Trade Volume */
  v90Score: number;
  /** Factor 3 (20%): Checkout Sweep Consistency */
  repayScore: number;
  /** Factor 4 (15%): Restocking Cadence & Customs Hygiene */
  cadenceScore: number;
  /** Factor 5 (10%): Supplier Counterparty Diversity */
  supplierDiversityScore: number;
  totalScore: number;
  tier: "A" | "B" | "C" | "D";
  tierCapPct: number;
  maxBondCapUsdCents: number;
  suggestedCouponBps: number;
  covenants: AntiGamingCovenantStatus;
  riskModel?: RiskModelEvaluation;
  receiptOutPoints: Array<{ txHash: Hex32; index: number }>;
  badge: VerificationBadge;
}

export interface PooledBondSummary {
  id: string;
  name: string;
  tranche: PoolTranche;
  riskProfile: Exclude<RiskProfileLevel, "FROZEN">;
  businessCount: number; // Min 5, Max 50
  minBusinesses: number;
  maxBusinesses: number;
  targetUsdCents: number;
  fundedUsdCents: number;
  remainingUsdCents: number;
  predictedYieldApyPct: number;
  baseRiskYieldPct: number;
  concentrationPremiumPct: number;
  singleDefaultImpactPct: number; // LGD / businessCount (%)
  expectedPoolLossPct: number;
  avgPdPercent: number;
  hhiIndex: number;
  termWeeks: number;
  gracePeriodWeeks: number;
  diversificationGrade: "HIGH" | "MEDIUM" | "CONCENTRATED";
  liveBusinessCount: number;
  includesCurrentMerchant: boolean;
  description: string;
}

export interface PoolReturnEstimate {
  investedSUsdCents: number;
  termWeeks: number;
  activeRepaymentWeeks: number;
  gracePeriodWeeks: number;
  predictedYieldApyPct: number;
  totalInterestSUsdCents: number;
  totalExpectedReturnSUsdCents: number;
  weeklyPrincipalSUsdCents: number;
  weeklyInterestSUsdCents: number;
  weeklyTotalReturnSUsdCents: number;
  dailyPrincipalSUsdCents: number;
  dailyInterestSUsdCents: number;
  dailyTotalReturnSUsdCents: number;
  singleDefaultStressLossSUsdCents: number;
}

export interface PoolInvestmentRecord {
  id: string;
  invoiceNumber: string;
  createdAt: string;
  poolId: string;
  poolName: string;
  riskProfile: Exclude<RiskProfileLevel, "FROZEN">;
  businessCount: number;
  investorAddress: string;
  amountSUsdCents: number;
  predictedYieldApyPct: number;
  termWeeks: number;
  gracePeriodWeeks: number;
  estimate: PoolReturnEstimate;
  ckbTxHash?: Hex32;
  ckbExplorerUrl?: string;
  bondShareTypeHash?: Hex32;
  status: "ACTIVE" | "REPAID";
  badge: VerificationBadge;
}

export interface InvestorWalletTx {
  id: string;
  timestamp: string;
  type: "DEPOSIT" | "WITHDRAW" | "POOL_INVEST" | "COUPON_CREDIT";
  amountSUsdCents: number;
  balanceAfterSUsdCents: number;
  ckbAddress: string;
  txHash?: Hex32;
  explorerUrl?: string;
  note: string;
}

export interface InvestorWalletState {
  availableSUsdCents: number;
  totalDepositedSUsdCents: number;
  totalWithdrawnSUsdCents: number;
  ckbAddress: string;
  transactions: InvestorWalletTx[];
}

export interface InvestorPerformancePoint {
  date: string;
  label: string;
  totalLentSUsd: number;
  cumulativeReturnSUsd: number;
  portfolioValueSUsd: number;
  effectiveApyPct: number;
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
  termWeeks?: number;
  gracePeriodWeeks?: number;
  riskProfile?: Exclude<RiskProfileLevel, "FROZEN">;
  assignedPoolId?: string;
  assignedPoolName?: string;
  verified90dVolumeCents: number;
  repaidUsdCents: number;
  onchainRepaidUsdCents?: number;
  investorPrincipalPaidUsdCents?: number;
  investorInterestPaidUsdCents?: number;
  protocolInterestEarnedUsdCents?: number;
  originationFeeUsdCents?: number;
  fundedUsdCents?: number;
  earmarkedSupplierCreditUsdCents?: number;
  status: BondStatus;
  creditScore: number;
  tier: "A" | "B" | "C";
  isLiveTestnet: boolean;
  badge: VerificationBadge;
  bondTxHash?: Hex32;
  bondExplorerUrl?: string;
  currentOutPoint?: { txHash: Hex32; index: number };
  lastOnchainSyncTxHash?: Hex32;
  lastOnchainSyncExplorerUrl?: string;
  bondShareUdtArgs?: Hex32;
  bondShareTypeHash?: Hex32;
  bondShareSupply?: number;
}

export interface SingleBondFundingResult {
  fundingId: string;
  bondId: string;
  investorAddress: string;
  fundedUsdCents: number;
  bondSharesMinted: number;
  earmarkedSupplierCreditUsdCents: number;
  bondShareTypeHash: Hex32;
  ckbTxHash: Hex32;
  ckbExplorerUrl: string;
  badge: VerificationBadge;
  createdAt: string;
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
  poolManagementFeeUsdCents?: number;
  bondShareTypeHash?: Hex32;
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
  corridor?: PaymentCorridor;
  localCurrency?: LocalFiatCurrency;
  localSaleAmount?: number;
  itemSold: string;
  retailSaleKes: number;
  retailSaleUsdCents: number;
  sweepPct: number;
  repaymentUsdCents: number;
  waterfall?: YieldWaterfallBreakdown;
  checkoutId?: string;
  fiberAmountSUsd: string;
  fiberPaymentHash: Hex32;
  fiberStatus: "Success" | "Failed";
  latencyMs: number;
  newRepaidUsdCents: number;
  badge: VerificationBadge;
}

export type XRayEventType =
  | "ONRAMP_QUOTE"
  | "QADI_QUOTE"
  | "EVM_USDC_INGRESS"
  | "MERCHANT_CHECKOUT_SPLIT"
  | "WATERFALL_DISTRIBUTED"
  | "AI_PROFORMA_EXTRACTED"
  | "AI_INVOICE_HASHED"
  | "FIBER_HOLD_CREATED"
  | "FIBER_PAYMENT_INFLIGHT"
  | "CHINA_PAYOUT_SETTLED"
  | "CHINA_PAYOUT_FAILED"
  | "FIBER_PREIMAGE_REVEALED"
  | "FIBER_HOLD_CANCELLED"
  | "CKB_RECEIPT_ANCHORED"
  | "BOND_ISSUED"
  | "BOND_L1_SYNCED"
  | "SINGLE_BOND_FUNDED"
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

export type PortalRole = "merchant" | "exporter" | "investor";

export interface PortalAccountProfile {
  id: string;
  role: PortalRole;
  displayName: string;
  companyName: string;
  email: string;
  country: string;
  phone?: string;
  taxId?: string;
  bankRail?: BankRail;
  beneficiaryAccount?: string;
  beneficiarySwift?: string;
  ckbAddress?: string;
  isDemo?: boolean;
  createdAt: string;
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
