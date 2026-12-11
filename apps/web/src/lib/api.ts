/**
 * ARCHITECTURE:
 *   ROLE: Typed browser API client + SSE stream URL helper connecting apps/web to apps/api (port 4000).
 *   CALLED BY: apps/web/src/app/page.tsx and all 4 UI components.
 *   CALLS: Express API REST + SSE endpoints at NEXT_PUBLIC_API_URL (default http://localhost:4000).
 *   ASSETS & STATE: Reads/mutates Loop 1 POS checkouts, Loop 2 GLM-5.3-Flash/HK-CN trades, Loop 4 5-factor credit, Loop 3 bonds/single-fundings/L1-sync/30-merchant pools, Protocol Treasury, and X-Ray telemetry.
 *   SECURITY INVARIANT: Never handles private keys in browser code; displays explicit LIVE_TESTNET vs SANDBOX_SIMULATED/FALLBACK badges.
 */

import type {
  BankRail,
  BasketAllocationResult,
  CreditScoreBreakdown,
  CustomsExportCode,
  MerchantBondRecord,
  MerchantCheckoutEvent,
  MicroCouponStreamEvent,
  PaymentCorridor,
  PoolTranche,
  ProformaExtractionResult,
  ProtocolTreasuryLedger,
  RouteNode,
  SingleBondFundingResult,
  TradeOrder,
  XRayEvent,
} from "@silkrail/shared";

export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"
).replace(/\/+$/, "");

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request ${method} ${path} failed (${res.status})`);
  }
  return data;
}

export interface ClusterHealth {
  ok: boolean;
  aiModel?: string;
  adapters?: {
    zaiLive: boolean;
    airwallexLive: boolean;
  };
  corridors?: Record<
    PaymentCorridor,
    { provider: string; currency: string; rail: string }
  >;
  deployedScriptsActive: boolean;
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
  }) =>
    req<{
      checkout: MerchantCheckoutEvent;
      coupon?: MicroCouponStreamEvent;
      treasury: ProtocolTreasuryLedger;
    }>("POST", "/api/checkouts", payload),
  listTrades: () => req<{ trades: TradeOrder[] }>("GET", "/api/trades"),
  parseProforma: (payload: {
    proformaText?: string;
    imageDataUrl?: string;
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
    bankRail: BankRail;
    customsExportCode?: CustomsExportCode;
    beneficiaryAccount?: string;
    beneficiarySwift?: string;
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
  cancelHold: (tradeId: string) =>
    req<{ trade: TradeOrder }>("POST", `/api/trades/${tradeId}/cancel-hold`, {}),
  getCreditScore: () => req<{ credit: CreditScoreBreakdown }>("GET", "/api/bonds/credit"),
  listBonds: () =>
    req<{
      liveBonds: MerchantBondRecord[];
      allBonds: MerchantBondRecord[];
      coupons: MicroCouponStreamEvent[];
      singleBondFundings: SingleBondFundingResult[];
      treasury: ProtocolTreasuryLedger;
    }>("GET", "/api/bonds"),
  issueBond: (payload: { merchantName?: string; principalUsd?: number; couponBps?: number }) =>
    req<{ bond: MerchantBondRecord; treasury: ProtocolTreasuryLedger }>(
      "POST",
      "/api/bonds/issue",
      payload,
    ),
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
  listXRayEvents: () => req<{ events: XRayEvent[] }>("GET", "/api/xray/events?limit=80"),
  xrayStreamUrl: () => `${API_URL}/api/xray/stream`,
};
