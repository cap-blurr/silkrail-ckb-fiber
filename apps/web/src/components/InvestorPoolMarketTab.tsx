/**
 * ARCHITECTURE:
 *   ROLE: Tab 3 (Loop 3 Investor Bond Marketplace, 30-Importer Tranche-Filtered Pools & Realtime Yield/Protocol Revenue Waterfall).
 *   CALLED BY: apps/web/src/app/page.tsx.
 *   CALLS: apps/web/src/lib/api.ts (allocateBasket, fundBond), @ckb-ccc/connector-react (ccc.useSigner).
 *   ASSETS & STATE: Displays realtime investor yield & SilkRail Protocol Treasury revenue, 1-click single-bond funding, and 1-tx atomic CKB Pool BondShare baskets (<=5% cap across 20-30+ merchants per tranche).
 *   SECURITY INVARIANT: Zero shared global pool cell contention; distinct Pool BondShare xUDT (!= sUSD); enforces <=5% cap per tranche.
 */

"use client";

import React, { useState } from "react";
import { ccc } from "@ckb-ccc/connector-react";
import {
  Coins,
  ExternalLink,
  Layers,
  Loader2,
  PieChart,
  ShieldCheck,
  Zap,
} from "lucide-react";
import type { PoolTranche, ProtocolTreasuryLedger } from "@silkrail/shared";
import { api, type PoolsResponse } from "../lib/api";

interface Props {
  pools: PoolsResponse | null;
  treasury: ProtocolTreasuryLedger | null;
  onRefresh: () => Promise<void>;
}

export function InvestorPoolMarketTab({ pools, treasury, onRefresh }: Props) {
  const signer = ccc.useSigner();
  const [selectedTranche, setSelectedTranche] = useState<PoolTranche>("BALANCED");
  const [amountUsd, setAmountUsd] = useState(500);
  const [tierFilter, setTierFilter] = useState<"ALL" | "A" | "B" | "C">("ALL");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function resolveInvestorAddress(): Promise<string | undefined> {
    if (!signer) return undefined;
    try {
      return await signer.getRecommendedAddress();
    } catch {
      return undefined;
    }
  }

  async function handleAllocate() {
    setError(null);
    setBusy("allocate");
    try {
      const investorAddress = await resolveInvestorAddress();
      await api.allocateBasket({
        investorAddress,
        amountUsd,
        tranche: selectedTranche,
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleFundSingleBond(bondId: string) {
    setError(null);
    setBusy(`fund:${bondId}`);
    try {
      const investorAddress = await resolveInvestorAddress();
      await api.fundBond(bondId, { amountUsd: 500, investorAddress });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  const filteredBonds = (pools?.bonds ?? []).filter(
    (b) => tierFilter === "ALL" || b.tier === tierFilter,
  );
  const latestAlloc = pools?.allocations[0] ?? null;
  const activeTreasury = treasury ?? pools?.treasury ?? null;

  return (
    <div className="space-y-6">
      {/* Realtime Yield Waterfall & SilkRail Protocol Revenue Treasury Strip */}
      <section className="rounded-2xl border border-emerald-200/80 bg-white p-5 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[#0b4f3e] px-2.5 py-0.5 text-[10px] font-bold text-white">
              LOOP 3 WATERFALL
            </span>
            <Coins className="h-4 w-4 text-[#0b4f3e]" />
            <h2 className="text-sm font-semibold text-slate-900">
              Realtime Investor Yield &amp; SilkRail Protocol Revenue Treasury
            </h2>
          </div>
          <span className="text-[11px] text-slate-500">
            82% Coupon Interest → BondShare Investors · 18% Interest + 0.75% Origination + 1.25% FX + 0.50% Pool Fee → Treasury
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-[#faf9f6] p-3">
            <div className="text-slate-500">Investor Principal Amortized</div>
            <div className="mt-1 text-lg font-bold text-slate-900">
              ${((activeTreasury?.totalInvestorPrincipalDistributedUsdCents ?? 0) / 100).toFixed(2)}
            </div>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
            <div className="text-emerald-800">Investor Realtime Yield (82%)</div>
            <div className="mt-1 text-lg font-bold text-emerald-900">
              ${((activeTreasury?.totalInvestorInterestDistributedUsdCents ?? 0) / 100).toFixed(2)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-[#faf9f6] p-3">
            <div className="text-slate-500">SilkRail Protocol Revenue</div>
            <div className="mt-1 text-lg font-bold text-[#0b4f3e]">
              ${((activeTreasury?.totalProtocolRevenueUsdCents ?? 0) / 100).toFixed(2)}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              FX ${((activeTreasury?.fxSettlementMarginUsdCents ?? 0) / 100).toFixed(2)} · Orig $
              {((activeTreasury?.bondOriginationFeesUsdCents ?? 0) / 100).toFixed(2)} · Int $
              {((activeTreasury?.couponInterestShareUsdCents ?? 0) / 100).toFixed(2)} · Pool $
              {((activeTreasury?.poolManagementFeesUsdCents ?? 0) / 100).toFixed(2)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-[#faf9f6] p-3">
            <div className="text-slate-500">Merchant Net Delivered (Fiber)</div>
            <div className="mt-1 text-lg font-bold text-slate-900">
              ${((activeTreasury?.totalMerchantNetDeliveredUsdCents ?? 0) / 100).toFixed(2)}
            </div>
          </div>
        </div>
      </section>

      {/* Tranche Cards + 1-Click Atomic Basket Allocation */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="space-y-4 rounded-2xl border border-[#e4e7ec] bg-white p-6 shadow-xs lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Layers className="h-5 w-5 text-[#0b4f3e]" />
                <h2 className="text-lg font-semibold text-slate-900">
                  30-Importer Tranche-Filtered Bond Baskets
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                UTXO-native atomic basket allocator: filters eligible tiers per tranche and delivers distinct Pool{" "}
                <code className="font-mono-code">BondShare</code> xUDTs in 1 CKB tx — zero shared-pool contention.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                ≤ 5.0% Max / Merchant
              </span>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                {pools?.totalBonds ?? 30} Importers
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {(pools?.tranches ?? []).map((t) => {
              const active = selectedTranche === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTranche(t.id)}
                  className={`rounded-xl border p-4 text-left transition ${
                    active
                      ? "border-[#0b4f3e] bg-emerald-50/50 ring-1 ring-[#0b4f3e]"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      {t.id} · Tier {t.eligibleTiers.join("/")}
                    </span>
                    <span className="text-lg font-bold text-[#0b4f3e]">{t.targetAprPct}% APR</span>
                  </div>
                  <div className="mt-1 font-semibold text-slate-900">{t.name}</div>
                  <p className="mt-1.5 text-xs text-slate-500">{t.description}</p>
                </button>
              );
            })}
          </div>

          {/* Latest Atomic Allocation Proof & HHI Gauge */}
          {latestAlloc && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <ShieldCheck className="h-4 w-4 text-emerald-700" />
                  Latest Atomic Basket: ${(latestAlloc.totalUsdCents / 100).toLocaleString()} across{" "}
                  {latestAlloc.merchantCount} Importers ({latestAlloc.tranche})
                </div>
                {latestAlloc.ckbExplorerUrl && (
                  <a
                    href={latestAlloc.ckbExplorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0b4f3e] hover:underline"
                  >
                    View Atomic CKB Tx <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg bg-white p-2.5">
                  <div className="text-slate-500">Max Single-Merchant Weight</div>
                  <div className="mt-0.5 font-bold text-emerald-800">
                    {latestAlloc.maxSingleMerchantWeightPct.toFixed(2)}% (Cap ≤ 5%)
                  </div>
                </div>
                <div className="rounded-lg bg-white p-2.5">
                  <div className="text-slate-500">HHI Diversification Index</div>
                  <div className="mt-0.5 font-bold text-slate-900">
                    {latestAlloc.hhiIndex} / 10,000 (Highly Diversified)
                  </div>
                </div>
                <div className="rounded-lg bg-white p-2.5">
                  <div className="text-slate-500">Blended Net Yield</div>
                  <div className="mt-0.5 font-bold text-slate-900">{latestAlloc.blendedAprPct}% APR</div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Allocation Form + Live Micro-Coupon Cashflow Feed */}
        <section className="flex flex-col justify-between rounded-2xl border border-[#e4e7ec] bg-white p-6 shadow-xs lg:col-span-4">
          <div>
            <div className="flex items-center gap-2">
              <PieChart className="h-5 w-5 text-[#0b4f3e]" />
              <h3 className="text-base font-semibold text-slate-900">Fund Import Bond Basket</h3>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Receives fractional Pool <code className="font-mono-code">BondShare</code> xUDTs in one atomic transaction (0.50% annual pool mgmt fee).
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Allocation Amount (USD)
                </label>
                <input
                  type="number"
                  min={100}
                  step={100}
                  value={amountUsd}
                  onChange={(e) => setAmountUsd(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0b4f3e] focus:outline-none"
                />
              </div>

              <div className="rounded-xl bg-[#faf9f6] p-3 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span>Selected Tranche</span>
                  <strong className="text-slate-900">{selectedTranche}</strong>
                </div>
                <div className="mt-1 flex justify-between">
                  <span>Live Testnet Merchants</span>
                  <strong className="text-emerald-800">{pools?.liveTestnetBonds ?? 0}</strong>
                </div>
                <div className="mt-1 flex justify-between">
                  <span>Seeded Cohort Depth</span>
                  <strong className="text-amber-700">{pools?.seededCohortBonds ?? 30} (Disclosed)</strong>
                </div>
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {error}
                </div>
              )}

              <button
                type="button"
                disabled={busy !== null}
                onClick={handleAllocate}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0b4f3e] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#083c2f] disabled:opacity-60"
              >
                {busy === "allocate" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Layers className="h-4 w-4" />}
                Allocate to {selectedTranche} Basket
              </button>
            </div>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Zap className="h-3.5 w-3.5 text-amber-600" />
              Live Fiber Coupon Cashflow Feed
            </div>
            {(pools?.coupons ?? []).length === 0 ? (
              <p className="text-xs text-slate-400">
                Run a POS Checkout in Tab 1 or sale sweep in Tab 2 to watch real-time Fiber yield arrive here.
              </p>
            ) : (
              <div className="space-y-1.5">
                {pools!.coupons.slice(0, 3).map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between rounded-lg bg-emerald-50/70 px-2.5 py-1.5 text-xs"
                  >
                    <span className="truncate font-medium text-slate-800">{c.merchantName}</span>
                    <span className="font-mono-code font-semibold text-emerald-800">
                      +{c.fiberAmountSUsd} sUSD ({c.latencyMs}ms)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 30+ Electronics Importer Bond Registry (with 1-Click Single-Bond Funding on Live Testnet Bonds!) */}
      <section className="rounded-2xl border border-[#e4e7ec] bg-white p-6 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Constituent Importer Bonds ({filteredBonds.length})
            </h3>
            <p className="text-xs text-slate-500">
              Fund individual live Testnet bonds directly (earmarks capital for Loop 2 Shenzhen supplier Hold Invoices) or invest via diversified 20-30+ merchant tranches above.
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {(["ALL", "A", "B", "C"] as const).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setTierFilter(tier)}
                className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                  tierFilter === tier
                    ? "bg-[#0b4f3e] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {tier === "ALL" ? "All Tiers" : `Tier ${tier}`}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="pb-2 font-medium">Importer &amp; Location</th>
                <th className="pb-2 font-medium">HS Focus</th>
                <th className="pb-2 font-medium">Credit Score</th>
                <th className="pb-2 font-medium">90d Volume</th>
                <th className="pb-2 font-medium">Principal</th>
                <th className="pb-2 font-medium">APR</th>
                <th className="pb-2 font-medium">Source &amp; Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredBonds.map((b) => {
                const remainingFunding = b.principalUsdCents - (b.fundedUsdCents ?? 0);
                return (
                  <tr key={b.id} className={b.isLiveTestnet ? "bg-emerald-50/40" : ""}>
                    <td className="py-2.5">
                      <div className="font-medium text-slate-900">{b.merchantName}</div>
                      <div className="text-xs text-slate-500">{b.location}</div>
                    </td>
                    <td className="py-2.5 text-xs text-slate-600">{b.hsFocus}</td>
                    <td className="py-2.5">
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-800">
                        {b.creditScore} (Tier {b.tier})
                      </span>
                    </td>
                    <td className="py-2.5 text-xs text-slate-700">
                      ${(b.verified90dVolumeCents / 100).toLocaleString()}
                    </td>
                    <td className="py-2.5 font-medium text-slate-900">
                      ${(b.principalUsdCents / 100).toLocaleString()}
                    </td>
                    <td className="py-2.5 font-semibold text-[#0b4f3e]">
                      {(b.couponBps / 100).toFixed(2)}%
                    </td>
                    <td className="py-2.5">
                      {b.isLiveTestnet ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href={b.bondExplorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-200"
                          >
                            LIVE TESTNET <ExternalLink className="h-3 w-3" />
                          </a>
                          {remainingFunding > 0 && (
                            <button
                              type="button"
                              disabled={busy !== null}
                              onClick={() => handleFundSingleBond(b.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#0b4f3e] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#083c2f] disabled:opacity-50"
                            >
                              {busy === `fund:${b.id}` && <Loader2 className="h-3 w-3 animate-spin" />}
                              Fund $500
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                          SANDBOX SIMULATED
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
