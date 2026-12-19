/**
 * ARCHITECTURE:
 *   ROLE: Typed browser API client + SSE stream URL helper connecting all 4 SilkRail web surfaces to apps/api (port 4000).
 *   CALLED BY: apps/web/src/context/SilkRailContext.tsx and merchant, exporter, investor portal components.
 *   CALLS: Express API REST + SSE endpoints at NEXT_PUBLIC_API_URL (default http://localhost:4000).
 *   ASSETS & STATE: Reads/mutates accounts, POS checkouts, AI proforma & HK/CN trades (including exporter release-payout), 5-factor credit, bonds/L1-sync/30-merchant pools, Protocol Treasury, and X-Ray telemetry.
 *   SECURITY INVARIANT: Never handles private keys in browser code; preserves explicit LIVE_TESTNET vs SANDBOX_SIMULATED/FALLBACK badges from backend.
 */

import type {
  BankRail,
  BasketAllocationResult,
  CreditScoreBreakdown,
  CustomsExportCode,
  DeployedScriptsManifest,
  InvestorPerformancePoint,
  InvestorWalletState,
  MerchantBondRecord,
  MerchantCheckoutEvent,
  MicroCouponStreamEvent,
  PaymentCorridor,
  PoolInvestmentRecord,
  PoolReturnEstimate,
  PoolTranche,
  PooledBondSummary,
  PortalAccountProfile,
  PortalRole,
  ProformaExtractionResult,
  ProtocolTreasuryLedger,
  RouteNode,
  SingleBondFundingResult,
  SupplierFundingMode,
  TradeOrder,
  XRayEvent,
} from "@silkrail/shared";

export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"
).replace(/\/+$/, "");

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const text = await res.text();
  let data: (T & { error?: string }) | null = null;
  if (text) {
    try {
      data = JSON.parse(text) as T & { error?: string };
    } catch {
      if (!res.ok) {
        throw new Error(`Request ${method} ${path} failed (${res.status}): ${text.slice(0, 140)}`);
      }
      throw new Error(`Invalid JSON response from ${method} ${path}`);
    }
  }
  if (!res.ok) {
    throw new Error(data?.error || `Request ${method} ${path} failed (${res.status})`);
  }
  return (data ?? ({} as T)) as T;
}

export interface ClusterHealth {
  ok: boolean;
  aiModel?: string;
  adapters?: {
    zaiLive: boolean;
    aiProvider?: string;
    airwallexLive: boolean;
    mpesaLive?: boolean;
    mpesaProvider?: string;
    baseSepoliaRpcConfigured?: boolean;
  };
  corridors?: Record<
    PaymentCorridor,
    { provider: string; currency: string; rail: string }
  >;
  deployedScriptsActive: boolean;
  deployedScripts?: DeployedScriptsManifest | null;
  wallets?: Array<{
    role: string;
    announcedName: string;
    address: string;
    lockHash: string;
    rpcPort: number;
  }>;
  treasury?: ProtocolTreasuryLedger;
  cluster: {
    symbol: string;
    nodes: Array<
      RouteNode & {
        role: string;
        online: boolean;
        endpoint: string;
        version?: string;
        pubkey?: string;
        totalLocalBalance?: string;
        totalRemoteBalance?: string;
        channels: Array<
          RouteNode["channels"][number] & {
            channelId: string;
            peerPubkey?: string;
            state: string;
            localBalance: string;
            remoteBalance: string;
            symbol: string;
          }
        >;
      }
    >;
  };
}

export interface PoolsResponse {
  totalBonds: number;
  liveTestnetBonds: number;
  seededCohortBonds: number;
  totalPrincipalUsdCents: number;
  maxSingleMerchantCapPct: number;
  architecture: string;
  pooledBonds?: PooledBondSummary[];
  investments?: PoolInvestmentRecord[];
  wallet?: InvestorWalletState;
  performanceSeries?: InvestorPerformancePoint[];
  tranches: Array<{
    id: PoolTranche;
    name: string;
    targetAprPct: number;
    eligibleTiers: string[];
    minMerchants: number;
    maxSingleMerchantWeightPct: number;
    description: string;
  }>;
  bonds: MerchantBondRecord[];
  allocations: BasketAllocationResult[];
  singleBondFundings: SingleBondFundingResult[];
  coupons: MicroCouponStreamEvent[];
  treasury: ProtocolTreasuryLedger;
}

export const api = {
  health: () => req<ClusterHealth>("GET", "/api/health"),

  // Portal Accounts (Sign Up / Sign In / Demo)
  getDemoAccounts: () =>
    req<{ demoAccounts: Record<PortalRole, PortalAccountProfile> }>(
      "GET",
      "/api/accounts/demo",
    ),
  signupAccount: (payload: {
    role: PortalRole;
    displayName: string;
    companyName?: string;
    email: string;
    password: string;
    country?: string;
    phone?: string;
    taxId?: string;
    bankRail?: BankRail;
    beneficiaryAccount?: string;
    beneficiarySwift?: string;
    ckbAddress?: string;
  }) =>
    req<{ account: PortalAccountProfile; sessionToken: string }>(
      "POST",
      "/api/accounts/signup",
      payload,
    ),
  signinAccount: (payload: {
    role: PortalRole;
    email?: string;
    password?: string;
    demo?: boolean;
  }) =>
    req<{ account: PortalAccountProfile; sessionToken: string }>(
      "POST",
      "/api/accounts/signin",
      payload,
    ),

  // Loop 1: Retail Merchant Checkouts (Kenya M-Pesa)
  listCheckouts: () =>
    req<{ checkouts: MerchantCheckoutEvent[]; treasury: ProtocolTreasuryLedger }>(
      "GET",
      "/api/checkouts",
    ),
  createCheckout: (payload: {
    corridor: PaymentCorridor;
    localAmount?: number;
    usdAmount?: number;
    skuDescription: string;
    customerPhone?: string;
    sweepPct?: number;
    evmTxHash?: string;
    bondId?: string;
    simulateFailure?: boolean;
    waitForStk?: boolean;
  }) =>
    req<{
      checkout: MerchantCheckoutEvent;
      coupon?: MicroCouponStreamEvent;
      treasury: ProtocolTreasuryLedger;
    }>("POST", "/api/checkouts", payload),

  // Loop 2: Supplier Settlement & Chinese Exporter Escrow/Payouts
  listTrades: () => req<{ trades: TradeOrder[] }>("GET", "/api/trades"),
  parseProforma: (payload: {
    proformaText?: string;
    imageDataUrl?: string;
    pdfDataUrl?: string;
    corridor: PaymentCorridor;
  }) =>
    req<{ extraction: ProformaExtractionResult }>(
      "POST",
      "/api/trades/parse-proforma",
      payload,
    ),
  createTrade: (payload: {
    corridor: PaymentCorridor;
    importerName: string;
    importerTaxId?: string;
    supplierName: string;
    itemDescription: string;
    quantity: number;
    usdAmount: number;
    hsCodeOverride?: string;
    incoterms?: "FOB Shenzhen" | "CIF Mombasa" | "CIF Lagos" | "EXW Hong Kong";
    bankRail?: BankRail;
    customsExportCode?: CustomsExportCode;
    beneficiaryAccount?: string;
    beneficiarySwift?: string;
    fundingMode?: SupplierFundingMode;
    walletAmountUsd?: number;
    loanAmountUsd?: number;
    fundedByBondId?: string;
  }) => req<{ trade: TradeOrder }>("POST", "/api/trades", payload),
  triggerOnrampWebhook: (
    tradeId: string,
    opts: boolean | { holdOnly?: boolean; simulateBankFailure?: boolean } = false,
  ) => {
    const body = typeof opts === "boolean" ? { holdOnly: opts } : opts;
    return req<{ trade: TradeOrder; refunded?: boolean; reason?: string }>(
      "POST",
      `/api/trades/${tradeId}/onramp-webhook`,
      body,
    );
  },
  releasePayout: (tradeId: string, opts: { simulateBankFailure?: boolean } = {}) =>
    req<{ trade: TradeOrder; refunded?: boolean; reason?: string }>(
      "POST",
      `/api/trades/${tradeId}/release-payout`,
      opts,
    ),
  cancelHold: (tradeId: string) =>
    req<{ trade: TradeOrder }>("POST", `/api/trades/${tradeId}/cancel-hold`, {}),

  // Loop 3 & 4: Merchant Credit, Working-Capital Bonds & Investor Pools
  getCreditScore: () => req<{ credit: CreditScoreBreakdown }>("GET", "/api/bonds/credit"),
  listBonds: () =>
    req<{
      liveBonds: MerchantBondRecord[];
      allBonds: MerchantBondRecord[];
      coupons: MicroCouponStreamEvent[];
      singleBondFundings: SingleBondFundingResult[];
      treasury: ProtocolTreasuryLedger;
    }>("GET", "/api/bonds"),
  issueBond: (payload: {
    merchantName?: string;
    principalUsd?: number;
    couponBps?: number;
    termWeeks?: number;
    gracePeriodWeeks?: number;
  }) =>
    req<{ bond: MerchantBondRecord; treasury: ProtocolTreasuryLedger }>(
      "POST",
      "/api/bonds/issue",
      payload,
    ),
  quoteLoanTerms: (payload: {
    principalUsd: number;
    termWeeks: number;
    gracePeriodWeeks?: number;
  }) =>
    req<{
      quote: {
        aprBps: number;
        aprPct: number;
        termWeeks: number;
        gracePeriodWeeks: number;
        activeRepaymentWeeks: number;
        totalInterestUsdCents: number;
        totalRepaymentUsdCents: number;
        weeklyRepaymentUsdCents: number;
        suggestedSweepPct: number;
      };
      credit: CreditScoreBreakdown;
    }>("POST", "/api/bonds/quote-terms", payload),
  fundBond: (
    bondId: string,
    payload: { amountUsd: number; investorAddress?: string },
  ) =>
    req<{ funding: SingleBondFundingResult; bond: MerchantBondRecord }>(
      "POST",
      `/api/bonds/${bondId}/fund`,
      payload,
    ),
  syncBondOnchain: (bondId: string) =>
    req<{ bond: MerchantBondRecord; txHash: string; explorerUrl: string }>(
      "POST",
      `/api/bonds/${bondId}/sync-onchain`,
      {},
    ),
  repayFromSale: (
    bondId: string,
    payload: {
      corridor?: PaymentCorridor;
      itemSold: string;
      localSaleAmount?: number;
      retailSaleKes?: number;
      sweepPct: number;
    },
  ) =>
    req<{ coupon: MicroCouponStreamEvent; treasury: ProtocolTreasuryLedger }>(
      "POST",
      `/api/bonds/${bondId}/repay-sale`,
      payload,
    ),
  getPools: () => req<PoolsResponse>("GET", "/api/pools"),
  estimatePoolReturn: (payload: { poolId: string; amountSUsd: number }) =>
    req<{ pool: PooledBondSummary; estimate: PoolReturnEstimate }>(
      "POST",
      "/api/pools/estimate",
      payload,
    ),
  investInPool: (payload: { poolId: string; amountSUsd: number; investorAddress?: string }) =>
    req<{
      investment: PoolInvestmentRecord;
      wallet: InvestorWalletState;
      pool: PooledBondSummary;
      treasury: ProtocolTreasuryLedger;
      performanceSeries: InvestorPerformancePoint[];
    }>("POST", "/api/pools/invest", payload),
  depositInvestorSUsd: (payload: { amountSUsd: number; ckbAddress?: string }) =>
    req<{ wallet: InvestorWalletState }>("POST", "/api/pools/wallet/deposit", payload),
  withdrawInvestorSUsd: (payload: { amountSUsd: number; ckbAddress?: string }) =>
    req<{ wallet: InvestorWalletState }>("POST", "/api/pools/wallet/withdraw", payload),
  allocateBasket: (payload: {
    investorAddress?: string;
    amountUsd: number;
    tranche: PoolTranche;
  }) =>
    req<{ allocation: BasketAllocationResult; treasury: ProtocolTreasuryLedger }>(
      "POST",
      "/api/pools/allocate",
      payload,
    ),

  // Live Protocol X-Ray SSE + History
  listXRayEvents: () => req<{ events: XRayEvent[] }>("GET", "/api/xray/events?limit=80"),
  xrayStreamUrl: () => `${API_URL}/api/xray/stream`,
};
