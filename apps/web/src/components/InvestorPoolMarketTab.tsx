/**
 * ARCHITECTURE:
 *   ROLE: Tab 3 (Investor Bond & 25-Business Pool Marketplace) — Senior/Balanced/Junior tranches, <=5% cap, HHI gauge, and atomic allocation.
 *   CALLED BY: apps/web/src/app/page.tsx.
 *   CALLS: apps/web/src/lib/api.ts (allocateBasket), @ckb-ccc/connector-react (ccc.useSigner).
 *   ASSETS & STATE: Displays 25+ Kenyan importer bonds (live + transparently badged seeded cohorts) and executes 1-tx atomic CKB BondShare baskets.
 *   SECURITY INVARIANT: Zero shared global pool cell contention; enforces <=5% single-merchant concentration cap.
 */

"use client";

import React, { useState } from "react";
import { ccc } from "@ckb-ccc/connector-react";
import { ExternalLink, Layers, Loader2, PieChart, ShieldCheck, Zap } from "lucide-react";
import type { PoolTranche } from "@silkrail/shared";
import { api, type PoolsResponse } from "../lib/api";

interface Props {
  pools: PoolsResponse | null;
  onRefresh: () => Promise<void>;
}

export function InvestorPoolMarketTab({ pools, onRefresh }: Props) {
  const signer = ccc.useSigner();
  const [selectedTranche, setSelectedTranche] = useState<PoolTranche>("BALANCED");
  const [amountUsd, setAmountUsd] = useState(500);
  const [tierFilter, setTierFilter] = useState<"ALL" | "A" | "B" | "C">("ALL");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAllocate() {
    setError(null);
    setBusy(true);
    try {
      let investorAddress: string | undefined;
      if (signer) {
        try {
          investorAddress = await signer.getRecommendedAddress();
        } catch {
          investorAddress = undefined;
        }
      }
      await api.allocateBasket({
        investorAddress,
        amountUsd,
        tranche: selectedTranche,
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const filteredBonds = (pools?.bonds ?? []).filter(
    (b) => tierFilter === "ALL" || b.tier === tierFilter,
  );
  const latestAlloc = pools?.allocations[0] ?? null;

  return (
    <div className="space-y-6">
      {/* Tranche Cards + 1-Click Atomic Basket Allocation */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="space-y-4 rounded-2xl border border-[#e4e7ec] bg-white p-6 shadow-xs lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Layers className="h-5 w-5 text-[#0b4f3e]" />
                <h2 className="text-lg font-semibold text-slate-900">
                  25-Importer Diversified Bond Baskets
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                UTXO-native atomic basket allocator: delivers independent BondShare xUDT cells directly to your wallet in 1 tx — zero shared-pool contention.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                ≤ 5.0% Max / Merchant
              </span>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                {pools?.totalBonds ?? 25} Importers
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
                      {t.id}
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
              Receives fractional <code className="font-mono-code">BondShare</code> xUDT cells across {pools?.totalBonds ?? 25} merchants in one atomic transaction.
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
                  <strong className="text-amber-700">{pools?.seededCohortBonds ?? 25} (Disclosed)</strong>
                </div>
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {error}
                </div>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={handleAllocate}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0b4f3e] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#083c2f] disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Layers className="h-4 w-4" />}
                Allocate to {pools?.totalBonds ?? 25}-Merchant Basket
              </button>
            </div>
          </div>

          {/* Live Fiber Micro-Coupon Cashflow Ticker */}
          <div className="mt-5 border-t border-slate-100 pt-4">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Zap className="h-3.5 w-3.5 text-amber-600" />
              Live Fiber Coupon Cashflow Feed
            </div>
            {(pools?.coupons ?? []).length === 0 ? (
              <p className="text-xs text-slate-400">
                Trigger a retail phone sale in Tab 2 to watch real-time Fiber sUSD coupons arrive here.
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

      {/* 25+ Kenyan Electronics Importer Bond Registry */}
      <section className="rounded-2xl border border-[#e4e7ec] bg-white p-6 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Constituent Importer Bonds ({filteredBonds.length})
            </h3>
            <p className="text-xs text-slate-500">
              Combines live end-to-end CKB Testnet merchants (<span className="font-semibold text-emerald-700">LIVE TESTNET</span>) with 25 realistic Nairobi/Mombasa electronics cohorts (<span className="font-semibold text-amber-700">SANDBOX SIMULATED</span>).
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
                <th className="pb-2 font-medium">Bond Principal</th>
                <th className="pb-2 font-medium">APR</th>
                <th className="pb-2 font-medium">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredBonds.map((b) => (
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
                      <a
                        href={b.bondExplorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-200"
                      >
                        LIVE TESTNET <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                        SANDBOX SIMULATED
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
