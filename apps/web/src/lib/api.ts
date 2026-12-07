/**
 * ARCHITECTURE:
 *   ROLE: Typed browser API client + SSE stream URL helper connecting apps/web to apps/api (port 4000).
 *   CALLED BY: apps/web/src/app/page.tsx and all 4 UI components.
 *   CALLS: Express API REST + SSE endpoints at NEXT_PUBLIC_API_URL (default http://localhost:4000).
 *   ASSETS & STATE: Reads/mutates trades, credit scores, merchant bonds, 25-merchant pool allocations, micro-coupons, and X-Ray telemetry.
 *   SECURITY INVARIANT: Never handles private keys in browser code; displays explicit LIVE_TESTNET vs SANDBOX_SIMULATED badges.
 */

import type {
  RouteNode,
  BankRail,
  BasketAllocationResult,
  CreditScoreBreakdown,
  KenyaRail,
  MerchantBondRecord,
  MicroCouponStreamEvent,
  PoolTranche,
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
  deployedScriptsActive: boolean;
  cluster: {
    symbol: string;
    nodes: Array<RouteNode & {
      role: string;
      online: boolean;
      endpoint: string;
      version?: string;
      pubkey?: string;
      channels: Array<RouteNode["channels"][number] & {
        channelId: string;
        state: string;
        localBalance: string;
        remoteBalance: string;
        symbol: string;
      }>;
    }>;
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
  coupons: MicroCouponStreamEvent[];
}

export const api = {
  health: () => req<ClusterHealth>("GET", "/api/health"),
  listTrades: () => req<{ trades: TradeOrder[] }>("GET", "/api/trades"),
  createTrade: (payload: {
    importerName: string;
    supplierName: string;
    itemDescription: string;
    quantity: number;
    usdAmount: number;
    kenyaRail: KenyaRail;
    bankRail: BankRail;
  }) => req<{ trade: TradeOrder }>("POST", "/api/trades", payload),
  triggerQadiWebhook: (tradeId: string, holdOnly = false) =>
    req<{ trade: TradeOrder }>("POST", `/api/trades/${tradeId}/qadi-webhook`, { holdOnly }),
  cancelHold: (tradeId: string) =>
    req<{ trade: TradeOrder }>("POST", `/api/trades/${tradeId}/cancel-hold`, {}),
  getCreditScore: () => req<{ credit: CreditScoreBreakdown }>("GET", "/api/bonds/credit"),
  listBonds: () =>
    req<{
      liveBonds: MerchantBondRecord[];
      allBonds: MerchantBondRecord[];
      coupons: MicroCouponStreamEvent[];
    }>("GET", "/api/bonds"),
  issueBond: (payload: { merchantName?: string; principalUsd?: number; couponBps?: number }) =>
    req<{ bond: MerchantBondRecord }>("POST", "/api/bonds/issue", payload),
  repayFromSale: (
    bondId: string,
    payload: { itemSold: string; retailSaleKes: number; sweepPct: number },
  ) => req<{ coupon: MicroCouponStreamEvent }>("POST", `/api/bonds/${bondId}/repay-sale`, payload),
  getPools: () => req<PoolsResponse>("GET", "/api/pools"),
  allocateBasket: (payload: {
    investorAddress?: string;
    amountUsd: number;
    tranche: PoolTranche;
  }) => req<{ allocation: BasketAllocationResult }>("POST", "/api/pools/allocate", payload),
  listXRayEvents: () => req<{ events: XRayEvent[] }>("GET", "/api/xray/events?limit=80"),
  xrayStreamUrl: () => `${API_URL}/api/xray/stream`,
};
