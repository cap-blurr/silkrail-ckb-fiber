/**
 * ARCHITECTURE:
 *   ROLE: Tab 2 (Loop 4 5-Factor Stock-to-Cash Credit Engine & Working-Capital Bonds) — DIO velocity score, anti-gaming covenants, distinct BondShare issuance, L1 68B cell sync, and micro-coupon waterfall stream.
 *   CALLED BY: apps/web/src/app/page.tsx.
 *   CALLS: apps/web/src/lib/api.ts (issueBond, syncBondOnchain, repayFromSale).
 *   ASSETS & STATE: Renders 5-factor credit pillars (T_vel 30%, V_90 25%, R_stream 20%, C_freq 15%, D_supp 10%), mints 68B MerchantBondCell + distinct BondShare xUDT, checkpoints repayments on CKB L1.
 *   SECURITY INVARIANT: Strictly enforces monotonic Tier caps & wash-sale entropy guards; executes real CKB L1 verify_update() transitions for bond repayments.
 */

"use client";

import React, { useState } from "react";
import {
  Award,
  ExternalLink,
  Loader2,
  RefreshCcw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  Zap,
} from "lucide-react";
import type {
  CreditScoreBreakdown,
  MerchantBondRecord,
  MicroCouponStreamEvent,
  PaymentCorridor,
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
  const [saleCorridor, setSaleCorridor] = useState<PaymentCorridor>("KE_MPESA");
  const [itemSold, setItemSold] = useState("iPhone 16 Pro Max 256GB (Fonbnk M-Pesa Till Sale)");
  const [localSaleAmount, setLocalSaleAmount] = useState(155000);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const maxCapUsd = credit ? Math.floor(credit.maxBondCapUsdCents / 100) : 0;

  function handleSaleCorridorChange(next: PaymentCorridor) {
    setSaleCorridor(next);
    if (next === "NG_BANK") {
      setItemSold("iPhone 16 Pro Max 256GB (Qadi Computer Village NGN Sale)");
      setLocalSaleAmount(1850000);
    } else {
      setItemSold("iPhone 16 Pro Max 256GB (Fonbnk M-Pesa Till Sale)");
      setLocalSaleAmount(155000);
    }
  }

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

  async function handleSyncOnchain(bondId: string) {
    setError(null);
    setBusy(`sync:${bondId}`);
    try {
      await api.syncBondOnchain(bondId);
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
        corridor: saleCorridor,
        itemSold,
        localSaleAmount,
        retailSaleKes: localSaleAmount,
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
        {/* 5-Factor Stock-to-Cash Velocity Credit Engine */}
        <section className="rounded-2xl border border-[#e4e7ec] bg-white p-6 shadow-xs lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#0b4f3e] px-2.5 py-0.5 text-[10px] font-bold text-white">
                  LOOP 4
                </span>
                <Award className="h-5 w-5 text-[#0b4f3e]" />
                <h2 className="text-lg font-semibold text-slate-900">
                  5-Factor Stock-to-Cash Velocity Credit Engine
                </h2>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                  LIVE TESTNET
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Combines trailing-90d CKB <code className="font-mono-code">145B TripleEntryReceiptCells</code> (stock bought) with verified Fiber POS inflows (stock sold) &amp; buyer-hash entropy.
              </p>
            </div>
            <div className="rounded-2xl bg-[#0b4f3e] px-5 py-3 text-center text-white">
              <div className="text-3xl font-bold leading-none">{credit?.totalScore ?? 0}</div>
              <div className="mt-1 text-[11px] font-medium text-emerald-200">
                Tier {credit?.tier ?? "D"} ({credit?.tierCapPct ?? 0}% Cap)
              </div>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {[
              { label: "T_vel Velocity (30%)", value: credit?.velocityScore ?? 0 },
              { label: "V_90 Volume (25%)", value: credit?.v90Score ?? 0 },
              { label: "R_stream Sweep (20%)", value: credit?.repayScore ?? 0 },
              { label: "C_freq Cadence (15%)", value: credit?.cadenceScore ?? 0 },
              { label: "D_supp Suppliers (10%)", value: credit?.supplierDiversityScore ?? 0 },
            ].map((pillar) => (
              <div key={pillar.label} className="rounded-xl border border-slate-200 bg-[#faf9f6] p-2.5">
                <div className="text-[10px] font-medium text-slate-500">{pillar.label}</div>
                <div className="mt-1 text-lg font-bold text-slate-900">{pillar.value}</div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-[#0b4f3e]"
                    style={{ width: `${Math.min(100, pillar.value)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Velocity Telemetry + Anti-Gaming Covenants */}
          <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-[#faf9f6] p-3 text-xs sm:grid-cols-4">
            <div>
              <div className="text-[11px] text-slate-500">Median DIO Velocity</div>
              <div className="font-bold text-slate-900">{credit?.medianDioDays ?? 0} days</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Realized Margin</div>
              <div className="font-bold text-emerald-800">{credit?.realizedGrossMarginPct ?? 0}%</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Buyer Phone Entropy</div>
              <div className="font-bold text-slate-900">
                {credit?.covenants?.customerPhoneEntropy ?? 1} ({credit?.covenants?.uniqueCustomerCount ?? 0} buyers)
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Covenant Guard</div>
              <div
                className={`inline-flex items-center gap-1 font-bold ${
                  credit?.covenants?.status === "HEALTHY"
                    ? "text-emerald-800"
                    : credit?.covenants?.status === "WATCH"
                      ? "text-amber-700"
                      : "text-red-700"
                }`}
              >
                {credit?.covenants?.status === "HEALTHY" ? (
                  <ShieldCheck className="h-3.5 w-3.5" />
                ) : (
                  <ShieldAlert className="h-3.5 w-3.5" />
                )}
                {credit?.covenants?.status ?? "HEALTHY"}
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-100 pt-4 text-sm">
            <div>
              <div className="text-xs text-slate-500">90d Verified Receipts</div>
              <div className="font-semibold text-slate-900">{credit?.receiptCount ?? 0} cells</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Verified 90d Import Vol</div>
              <div className="font-semibold text-slate-900">
                ${((credit?.verified90dVolumeCents ?? 0) / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Tier {credit?.tier ?? "D"} Bond Cap</div>
              <div className="font-semibold text-emerald-800">
                ${maxCapUsd.toLocaleString()} ({credit?.tierCapPct ?? 0}%)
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
            Mints a Type-ID-validated 68-byte <code className="font-mono-code">MerchantBondCell</code> + distinct{" "}
            <code className="font-mono-code">BondShare</code> xUDT (cryptographically separate from <code className="font-mono-code">sUSD</code>!).
          </p>

          <div className="mt-4 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Bond Principal (USD — Tier {credit?.tier ?? "D"} Max ${maxCapUsd.toLocaleString()})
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
                <span>Waterfall Interest Split</span>
                <strong className="text-emerald-800">82% Investors / 18% Protocol</strong>
              </div>
              <div className="mt-1 flex justify-between">
                <span>Origination Fee</span>
                <strong className="text-slate-900">0.75% (SilkRail Treasury)</strong>
              </div>
              <div className="mt-1 flex justify-between">
                <span>Disbursement Guard</span>
                <strong className="text-slate-900">Closed-Loop Supplier Hold Earmark</strong>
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

      {/* Active Live Bonds + L1 Cell Sync + Direct Micro-Coupon Streamer */}
      <section className="rounded-2xl border border-[#e4e7ec] bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-amber-600" />
              <h3 className="text-base font-semibold text-slate-900">
                Active Bonds, CKB L1 State Sync &amp; Micro-Coupon Waterfall Stream
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Repayments accumulate automatically from Loop 1 POS Checkouts or direct Fiber sweeps, and can be checkpointed directly to the live 68B CKB cell (<code className="font-mono-code">verify_update</code>).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={saleCorridor}
              onChange={(e) => handleSaleCorridorChange(e.target.value as PaymentCorridor)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="KE_MPESA">KE · KES (Fonbnk)</option>
              <option value="NG_BANK">NG · NGN (Qadi)</option>
            </select>
            <input
              value={itemSold}
              onChange={(e) => setItemSold(e.target.value)}
              className="w-56 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
            />
            <input
              type="number"
              value={localSaleAmount}
              onChange={(e) => setLocalSaleAmount(Number(e.target.value))}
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
              Stream 10% Sweep
            </button>
          </div>
        </div>

        {/* Active Live Testnet Bonds */}
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          {liveBonds.length === 0 ? (
            <div className="col-span-full py-6 text-center text-xs text-slate-400">
              Issue your first working-capital bond above to see live waterfall progress and L1 state sync here.
            </div>
          ) : (
            liveBonds.map((bond) => {
              const progressPct = Math.min(
                100,
                Math.round((bond.repaidUsdCents / Math.max(1, bond.principalUsdCents)) * 100),
              );
              const needsL1Sync =
                Boolean(bond.currentOutPoint) &&
                bond.repaidUsdCents > (bond.onchainRepaidUsdCents ?? 0);
              return (
                <div key={bond.id} className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">{bond.merchantName}</span>
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                          LIVE TESTNET · Tier {bond.tier}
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
                        className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#0b4f3e] hover:underline"
                      >
                        Mint Tx <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
                    <div className="rounded-lg bg-white p-2">
                      <div className="text-slate-500">Funded / Earmark</div>
                      <div className="font-bold text-slate-900">
                        ${((bond.fundedUsdCents ?? 0) / 100).toFixed(0)} / $
                        {((bond.earmarkedSupplierCreditUsdCents ?? 0) / 100).toFixed(0)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-white p-2">
                      <div className="text-slate-500">Investor Yield (82%)</div>
                      <div className="font-bold text-emerald-800">
                        ${((bond.investorInterestPaidUsdCents ?? 0) / 100).toFixed(2)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-white p-2">
                      <div className="text-slate-500">Protocol Share (18%)</div>
                      <div className="font-bold text-slate-900">
                        ${((bond.protocolInterestEarnedUsdCents ?? 0) / 100).toFixed(2)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="text-slate-600">
                        Principal Amortized (L1 Synced: ${((bond.onchainRepaidUsdCents ?? 0) / 100).toFixed(2)})
                      </span>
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

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    {bond.lastOnchainSyncExplorerUrl ? (
                      <a
                        href={bond.lastOnchainSyncExplorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-[#0b4f3e] hover:underline"
                      >
                        Last L1 Sync Tx <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="font-mono-code text-slate-500">
                        xUDT: {bond.bondShareTypeHash ? `${bond.bondShareTypeHash.slice(0, 14)}... (!= sUSD)` : "Legacy cell"}
                      </span>
                    )}
                    {bond.currentOutPoint && (
                      <button
                        type="button"
                        disabled={busy !== null || !needsL1Sync}
                        onClick={() => handleSyncOnchain(bond.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b4f3e] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#083c2f] disabled:opacity-45"
                      >
                        {busy === `sync:${bond.id}` ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <RefreshCcw className="h-3 w-3" />
                        )}
                        {needsL1Sync ? "Sync 68B Cell to CKB L1" : "L1 Cell Up to Date"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Recent Fiber Micro-Coupons with Waterfall Details */}
        {coupons.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Live Fiber Micro-Coupon &amp; Waterfall Stream
            </h4>
            <div className="space-y-2">
              {coupons.slice(0, 6).map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-[#faf9f6] px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-800">{c.itemSold}</span>
                    <span className="ml-2 text-slate-500">
                      {c.localCurrency ?? "KES"} {(c.localSaleAmount ?? c.retailSaleKes).toLocaleString()} → {c.sweepPct}% ($
                      {(c.repaymentUsdCents / 100).toFixed(2)})
                    </span>
                    {c.waterfall && (
                      <span className="ml-2 text-[11px] text-emerald-800">
                        [Prin ${(c.waterfall.investorPrincipalUsdCents / 100).toFixed(2)} · Inv Yield $
                        {(c.waterfall.investorInterestUsdCents / 100).toFixed(2)} · Proto $
                        {(c.waterfall.protocolInterestShareUsdCents / 100).toFixed(2)}]
                      </span>
                    )}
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
