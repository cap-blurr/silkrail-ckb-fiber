/**
 * ARCHITECTURE:
 *   ROLE: Tab 2 (Merchant Credit & Working-Capital Bonds) — onchain receipt credit score, bond issuance, and Pay-As-You-Sell streaming.
 *   CALLED BY: apps/web/src/app/page.tsx.
 *   CALLS: apps/web/src/lib/api.ts (issueBond, repayFromSale).
 *   ASSETS & STATE: Renders live CKB receipt score breakdown, mints 68B MerchantBondCell + BondShare xUDTs, fires live Fiber sUSD micro-coupons.
 *   SECURITY INVARIANT: Caps bond issuance at <=35% verified 90d volume and reports real Fiber micro-coupon payment hashes.
 */

"use client";

import React, { useState } from "react";
import { Award, ExternalLink, Loader2, Smartphone, TrendingUp, Zap } from "lucide-react";
import type {
  CreditScoreBreakdown,
  MerchantBondRecord,
  MicroCouponStreamEvent,
} from "@silkrail/shared";
import { api } from "../lib/api";

interface Props {
  credit: CreditScoreBreakdown | null;
  liveBonds: MerchantBondRecord[];
  coupons: MicroCouponStreamEvent[];
  onRefresh: () => Promise<void>;
}

export function MerchantCreditBondTab({ credit, liveBonds, coupons, onRefresh }: Props) {
  const [principalUsd, setPrincipalUsd] = useState(2500);
  const [itemSold, setItemSold] = useState("iPhone 16 Pro Max 256GB (Luthuli Shop Sale)");
  const [retailSaleKes, setRetailSaleKes] = useState(155000);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const maxCapUsd = credit ? Math.floor(credit.maxBondCapUsdCents / 100) : 0;

  async function handleIssueBond() {
    setError(null);
    setBusy("issue");
    try {
      const clamped = Math.max(100, Math.min(principalUsd, maxCapUsd || principalUsd));
      await api.issueBond({ principalUsd: clamped });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleSimulateSale(bondId: string) {
    setError(null);
    setBusy(`repay:${bondId}`);
    try {
      await api.repayFromSale(bondId, {
        itemSold,
        retailSaleKes,
        sweepPct: 10,
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Transparent Onchain Credit Score Card */}
        <section className="rounded-2xl border border-[#e4e7ec] bg-white p-6 shadow-xs lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Award className="h-5 w-5 text-[#0b4f3e]" />
                <h2 className="text-lg font-semibold text-slate-900">Verified Onchain Credit Score</h2>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                  LIVE TESTNET
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-500">
                Computed directly from immutable 145-byte Triple-Entry Receipt cells on Nervos CKB Testnet.
              </p>
            </div>
            <div className="rounded-2xl bg-[#0b4f3e] px-5 py-3 text-center text-white">
              <div className="text-3xl font-bold leading-none">{credit?.totalScore ?? 0}</div>
              <div className="mt-1 text-[11px] font-medium text-emerald-200">
                Tier {credit?.tier ?? "D"} / 100
              </div>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "90d Volume (35%)", value: credit?.v90Score ?? 0 },
              { label: "Repay Rate (25%)", value: credit?.repayScore ?? 0 },
              { label: "Cadence (20%)", value: credit?.cadenceScore ?? 0 },
              { label: "Suppliers (20%)", value: credit?.supplierDiversityScore ?? 0 },
            ].map((pillar) => (
              <div key={pillar.label} className="rounded-xl border border-slate-200 bg-[#faf9f6] p-3">
                <div className="text-[11px] font-medium text-slate-500">{pillar.label}</div>
                <div className="mt-1 text-xl font-bold text-slate-900">{pillar.value}</div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-[#0b4f3e]"
                    style={{ width: `${Math.min(100, pillar.value)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 grid grid-cols-3 gap-3 border-t border-slate-100 pt-4 text-sm">
            <div>
              <div className="text-xs text-slate-500">Verified Receipts</div>
              <div className="font-semibold text-slate-900">{credit?.receiptCount ?? 0} cells</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Verified 90d Import Vol</div>
              <div className="font-semibold text-slate-900">
                ${((credit?.verified90dVolumeCents ?? 0) / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Max Working-Capital Cap</div>
              <div className="font-semibold text-emerald-800">
                ${maxCapUsd.toLocaleString()} (≤ 35%)
              </div>
            </div>
          </div>
        </section>

        {/* 1-Click Issue Working-Capital Bond */}
        <section className="rounded-2xl border border-[#e4e7ec] bg-white p-6 shadow-xs lg:col-span-5">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-[#0b4f3e]" />
            <h3 className="text-base font-semibold text-slate-900">Issue Working-Capital Bond</h3>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Mints a 68-byte <code className="font-mono-code">MerchantBondCell</code> + fractional{" "}
            <code className="font-mono-code">BondShare</code> xUDTs backed by your onchain import history.
          </p>

          <div className="mt-4 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Bond Principal (USD — Max ${maxCapUsd.toLocaleString()})
              </label>
              <input
                type="number"
                min={100}
                max={Math.max(100, maxCapUsd)}
                step={100}
                value={principalUsd}
                onChange={(e) => setPrincipalUsd(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0b4f3e] focus:outline-none"
              />
            </div>

            <div className="rounded-xl bg-[#faf9f6] p-3 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Suggested Coupon APR</span>
                <strong className="text-slate-900">
                  {((credit?.suggestedCouponBps ?? 1450) / 100).toFixed(2)}%
                </strong>
              </div>
              <div className="mt-1 flex justify-between">
                <span>Repayment Mechanism</span>
                <strong className="text-emerald-800">10% M-Pesa Till Auto-Sweep</strong>
              </div>
              <div className="mt-1 flex justify-between">
                <span>Maturity Window</span>
                <strong className="text-slate-900">~30 Days (180 CKB Epochs)</strong>
              </div>
            </div>

            <button
              type="button"
              disabled={busy !== null || maxCapUsd <= 0}
              onClick={handleIssueBond}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0b4f3e] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#083c2f] disabled:opacity-50"
            >
              {busy === "issue" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Award className="h-4 w-4" />}
              {maxCapUsd <= 0 ? "Settle 1 Trade in Tab 1 First" : "Issue Working-Capital Bond"}
            </button>
          </div>
        </section>
      </div>

      {/* Pay-As-You-Sell Retail M-Pesa Till Micro-Coupon Streamer */}
      <section className="rounded-2xl border border-[#e4e7ec] bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-amber-600" />
              <h3 className="text-base font-semibold text-slate-900">
                Pay-As-You-Sell: Instant Retail M-Pesa Till Repayment Stream
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Every local Nairobi phone sale automatically streams a 10% micro-coupon over Fiber Network channels in &lt;1 second.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              value={itemSold}
              onChange={(e) => setItemSold(e.target.value)}
              className="w-64 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
            />
            <input
              type="number"
              value={retailSaleKes}
              onChange={(e) => setRetailSaleKes(Number(e.target.value))}
              className="w-28 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
            />
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => handleSimulateSale(liveBonds[0]?.id ?? "bond_live_default")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:opacity-60"
            >
              {busy?.startsWith("repay:") ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Smartphone className="h-3.5 w-3.5" />
              )}
              Simulate Retail iPhone M-Pesa Sale
            </button>
          </div>
        </div>

        {/* Active Live Testnet Bonds */}
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          {liveBonds.length === 0 ? (
            <div className="col-span-full py-6 text-center text-xs text-slate-400">
              Issue your first working-capital bond above to see live repayment progress here.
            </div>
          ) : (
            liveBonds.map((bond) => {
              const progressPct = Math.min(
                100,
                Math.round((bond.repaidUsdCents / Math.max(1, bond.principalUsdCents)) * 100),
              );
              return (
                <div key={bond.id} className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">{bond.merchantName}</span>
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                          LIVE TESTNET
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        Principal ${(bond.principalUsdCents / 100).toLocaleString()} · {(bond.couponBps / 100).toFixed(2)}% APR · {bond.bondShareSupply} BondShares
                      </div>
                    </div>
                    {bond.bondExplorerUrl && (
                      <a
                        href={bond.bondExplorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#0b4f3e] hover:underline"
                      >
                        CKB Proof <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="text-slate-600">Repaid via Fiber Micro-Coupons</span>
                      <span className="font-semibold text-slate-900">
                        ${(bond.repaidUsdCents / 100).toFixed(2)} ({progressPct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-emerald-100">
                      <div
                        className="h-full rounded-full bg-[#0b4f3e] transition-all"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Recent Fiber Micro-Coupons */}
        {coupons.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Live Fiber Micro-Coupon Stream
            </h4>
            <div className="space-y-2">
              {coupons.slice(0, 5).map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-[#faf9f6] px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-800">{c.itemSold}</span>
                    <span className="ml-2 text-slate-500">
                      KES {c.retailSaleKes.toLocaleString()} → 10% (${(c.repaymentUsdCents / 100).toFixed(2)})
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono-code rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                      {c.fiberAmountSUsd} sUSD · {c.latencyMs}ms
                    </span>
                    <span className="font-mono-code text-[11px] text-slate-500">
                      {c.fiberPaymentHash.slice(0, 14)}...
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
