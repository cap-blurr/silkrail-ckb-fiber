/**
 * ARCHITECTURE:
 *   ROLE: Merchant Working-Capital Loans page (/merchant/loans) backed by live 5-factor CKB on-chain sales credit scoring, Type-ID MerchantBondCell issuance, L1 state sync, and Kenya M-Pesa sale sweeps.
 *   CALLED BY: Next.js App Router at /merchant/loans inside merchant/layout.tsx.
 *   CALLS: apps/web/src/lib/api.ts (issueBond, syncBondOnchain, repayFromSale) and SilkRailContext.
 *   ASSETS & STATE: Reads live trailing-90d CKB receipts, mints live 68B MerchantBondCell + distinct BondShare xUDTs, and checkpoints repayments via Rust verify_update().
 *   SECURITY INVARIANT: Strictly enforces Tier & 35% Rust bond cap; restricts sale sweeps to Kenya M-Pesa (KE_MPESA).
 */

"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Award,
  ExternalLink,
  Loader2,
  RefreshCcw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { useSilkRail } from "../../../context/SilkRailContext";
import { api } from "../../../lib/api";

export default function MerchantLoansPage() {
  const { lang, sessions, credit, liveBonds, refreshAll } = useSilkRail();
  const zh = lang === "zh";

  const maxCapUsd = credit ? Math.floor(credit.maxBondCapUsdCents / 100) : 0;
  const activeSweepBond =
    liveBonds.find((b) => b.status === 1 && b.repaidUsdCents < b.principalUsdCents) ?? null;
  const [principalUsd, setPrincipalUsd] = useState(2500);
  const [saleKes, setSaleKes] = useState(155000);
  const [saleItem, setSaleItem] = useState("iPhone 16 Pro Max 256GB (M-Pesa Counter Sale)");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (maxCapUsd > 0 && (!Number.isFinite(principalUsd) || principalUsd > maxCapUsd)) {
      setPrincipalUsd(Math.min(2500, maxCapUsd));
    }
  }, [maxCapUsd, principalUsd]);

  async function handleRequestLoan(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!Number.isFinite(principalUsd) || principalUsd < 1) {
      setError("Enter a valid positive USD loan principal.");
      return;
    }
    if (maxCapUsd <= 0 || principalUsd > maxCapUsd) {
      setError(`Loan principal must be between $1 and your scored cap of $${maxCapUsd.toLocaleString()}.`);
      return;
    }
    setBusy("issue");
    try {
      const { bond } = await api.issueBond({
        merchantName: sessions.merchant?.companyName,
        principalUsd: Math.round(principalUsd),
      });
      setNotice(
        `Working-capital bond minted on CKB Testnet ($${(bond.principalUsdCents / 100).toLocaleString()} @ ${(bond.couponBps / 100).toFixed(2)}% APR).`,
      );
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleSyncL1(bondId: string) {
    setError(null);
    setNotice(null);
    setBusy(`sync:${bondId}`);
    try {
      const { txHash } = await api.syncBondOnchain(bondId);
      setNotice(`Repayment progress checkpointed to CKB L1 cell (${txHash.slice(0, 14)}…).`);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleMpesaSweep(bondId: string) {
    setError(null);
    setNotice(null);
    if (!Number.isFinite(saleKes) || saleKes < 1000) {
      setError("Minimum KES sale amount for an M-Pesa repayment sweep is KES 1,000.");
      return;
    }
    const cleanKes = Math.round(saleKes);
    setBusy(`repay:${bondId}`);
    try {
      const { coupon } = await api.repayFromSale(bondId, {
        corridor: "KE_MPESA",
        itemSold: saleItem.trim() || "M-Pesa Counter Sale",
        localSaleAmount: cleanKes,
        retailSaleKes: cleanKes,
        sweepPct: 10,
      });
      setNotice(
        `Streamed 10% M-Pesa sale sweep ($${(coupon.repaymentUsdCents / 100).toFixed(2)} via Fiber in ${coupon.latencyMs}ms).`,
      );
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  const pillars = [
    { label: zh ? "周转速度 (30%)" : "Turnover Velocity (30%)", value: credit?.velocityScore ?? 0 },
    { label: zh ? "90天体量 (25%)" : "90d Volume (25%)", value: credit?.v90Score ?? 0 },
    { label: zh ? "回款稳定 (20%)" : "Sweep Consistency (20%)", value: credit?.repayScore ?? 0 },
    { label: zh ? "补货节奏 (15%)" : "Restock Cadence (15%)", value: credit?.cadenceScore ?? 0 },
    { label: zh ? "供应商分散 (10%)" : "Supplier Diversity (10%)", value: credit?.supplierDiversityScore ?? 0 },
  ];

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono-code text-xs text-[#2bff6e]">
          {zh ? "流水背书补货贷款" : "SALES-BACKED WORKING CAPITAL"}
        </p>
        <h1 className="font-display mt-1 text-2xl font-medium text-[#f5f8f6]">
          {zh ? "信用评分与补货融资" : "Restocking Loans & Credit Score"}
        </h1>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-[#39ff14]/40 bg-[#39ff14]/10 px-4 py-3 text-xs text-[#eafff0]">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Live 5-Factor Credit Score */}
        <section className="sr-panel-calm rounded-2xl p-6 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
            <div>
              <h2 className="font-display text-lg font-medium text-[#f5f8f6]">
                {zh ? "链上真实流水信用分" : "On-Chain Sales Credit Score"}
              </h2>
              <p className="mt-1 text-xs text-[#92a099]">
                {zh
                  ? "自动汇总近 90 天 CKB 采购回执与门店 M-Pesa 零售入账，免房产抵押授信。"
                  : "Calculated directly from trailing 90-day CKB import receipts and verified M-Pesa sales."}
              </p>
            </div>
            <div className="text-right">
              <div className="font-mono-code text-4xl font-semibold leading-none text-[#2bff6e]">
                {credit?.totalScore ?? 0}
              </div>
              <div className="mt-1 font-mono-code text-xs text-[#b4c0b9]">
                Tier {credit?.tier ?? "D"} · {credit?.tierCapPct ?? 0}% cap
              </div>
            </div>
          </div>

          <div className="mt-5 space-y-3">
            {pillars.map((p) => (
              <div key={p.label}>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-[#b4c0b9]">{p.label}</span>
                  <span className="font-mono-code text-[#f5f8f6]">{p.value}/100</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-[#39ff14]"
                    style={{ width: `${Math.min(100, p.value)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 grid grid-cols-2 gap-4 border-t border-white/10 pt-4 text-xs sm:grid-cols-4">
            <div>
              <div className="text-[#92a099]">Median DIO</div>
              <div className="font-mono-code mt-0.5 text-sm font-semibold text-[#f5f8f6]">
                {credit?.medianDioDays ?? 0} days
              </div>
            </div>
            <div>
              <div className="text-[#92a099]">Gross Margin</div>
              <div className="font-mono-code mt-0.5 text-sm font-semibold text-[#2bff6e]">
                {credit?.realizedGrossMarginPct ?? 0}%
              </div>
            </div>
            <div>
              <div className="text-[#92a099]">Buyer Entropy</div>
              <div className="font-mono-code mt-0.5 text-sm font-semibold text-[#f5f8f6]">
                {credit?.covenants?.customerPhoneEntropy ?? 1} ({credit?.covenants?.uniqueCustomerCount ?? 0})
              </div>
            </div>
            <div>
              <div className="text-[#92a099]">Covenant Guard</div>
              <div className="mt-0.5 inline-flex items-center gap-1 font-mono-code text-sm font-semibold text-[#2bff6e]">
                {credit?.covenants?.status === "HEALTHY" ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-[#39ff14]" />
                ) : (
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                )}
                <span>{credit?.covenants?.status ?? "HEALTHY"}</span>
              </div>
            </div>
          </div>
        </section>

        {/* Right: Request Working-Capital Loan Form */}
        <section className="sr-panel rounded-2xl p-6 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-[#39ff14]" />
            <h2 className="font-display text-lg font-medium text-[#f5f8f6]">
              {zh ? "提交补货贷款申请" : "Submit Loan Request"}
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#92a099]">
            {zh
              ? "在 CKB 公测网铸造 68B 商户债券单元，由投资池出资并定向用于中国工厂货款。"
              : "Mints a live 68B Type-ID MerchantBondCell on CKB Testnet. Investor funds earmark straight to your next China factory order."}
          </p>

          <form onSubmit={handleRequestLoan} className="mt-5 space-y-4">
            <div>
              <label className="mb-1.5 flex items-center justify-between text-xs text-[#b4c0b9]">
                <span>{zh ? "申请本金 (USD)" : "Loan Principal (USD)"}</span>
                <span className="font-mono-code text-[#2bff6e]">
                  Max ${maxCapUsd.toLocaleString()}
                </span>
              </label>
              <input
                type="number"
                required
                min={1}
                max={Math.max(1, maxCapUsd)}
                step={1}
                value={Number.isFinite(principalUsd) ? principalUsd : ""}
                onChange={(e) =>
                  setPrincipalUsd(e.target.value === "" ? Number.NaN : Number(e.target.value))
                }
                className="sr-input font-mono-code"
              />
            </div>

            <div className="space-y-2 border-y border-white/10 py-3.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#92a099]">Suggested Rate</span>
                <span className="font-mono-code font-semibold text-[#f5f8f6]">
                  {((credit?.suggestedCouponBps ?? 1450) / 100).toFixed(2)}% APR
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#92a099]">Repayment Method</span>
                <span className="text-[#f5f8f6]">Automatic M-Pesa sales slice</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#92a099]">Origination Fee</span>
                <span className="font-mono-code text-[#f5f8f6]">0.75%</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#92a099]">Disbursement Guard</span>
                <span className="text-[#2bff6e]">Closed-loop factory escrow</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy !== null || maxCapUsd <= 0}
              className="sr-btn-neon w-full rounded-xl px-4 py-3 text-sm"
            >
              {busy === "issue" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Award className="h-4 w-4" />
              )}
              <span>
                {maxCapUsd <= 0
                  ? zh
                    ? "请先在支付工厂页完成 1 笔贸易结算"
                    : "Settle 1 Factory Order First"
                  : zh
                    ? "链上发行补货债券"
                    : "Issue Working-Capital Loan"}
              </span>
            </button>

            {maxCapUsd <= 0 && (
              <p className="text-center text-xs text-[#92a099]">
                Need verified import receipts first?{" "}
                <Link href="/merchant/pay-supplier" className="text-[#2bff6e] underline">
                  Pay a supplier →
                </Link>
              </p>
            )}
          </form>
        </section>
      </div>

      {/* Active Loans & L1 Repayment Sync */}
      <section className="sr-panel-calm rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h2 className="font-display text-lg font-medium text-[#f5f8f6]">
              {zh ? "活跃贷款与 CKB L1 还款同步" : "Active Loans & CKB L1 Sync"}
            </h2>
            <p className="text-xs text-[#92a099]">
              {zh
                ? "每一笔门店 M-Pesa 销售都会自动抵扣本息，并可随时提交至 CKB L1 合约校验。"
                : "Repayments accrue from every M-Pesa checkout and can be synced directly to the live 68B CKB L1 bond cell."}
            </p>
          </div>

          {activeSweepBond && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={saleItem}
                onChange={(e) => setSaleItem(e.target.value)}
                aria-label="Retail sale description"
                className="sr-input w-56 py-1.5 text-xs"
              />
              <input
                type="number"
                min={1000}
                step={1}
                value={Number.isFinite(saleKes) ? saleKes : ""}
                onChange={(e) =>
                  setSaleKes(e.target.value === "" ? Number.NaN : Number(e.target.value))
                }
                aria-label="KES sale amount"
                className="sr-input font-mono-code w-28 py-1.5 text-xs"
              />
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleMpesaSweep(activeSweepBond.id)}
                className="sr-btn-ghost rounded-xl px-3.5 py-2 text-xs"
              >
                {busy?.startsWith("repay:") ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Smartphone className="h-3.5 w-3.5 text-[#39ff14]" />
                )}
                <span>Record 10% M-Pesa Sweep</span>
              </button>
            </div>
          )}
        </div>

        {liveBonds.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#92a099]">
            No active working-capital loans issued yet. Submit a loan request above to mint your live CKB bond cell.
          </div>
        ) : (
          <div className="mt-4 divide-y divide-white/10">
            {liveBonds.map((bond) => {
              const progressPct = Math.min(
                100,
                Math.round((bond.repaidUsdCents / Math.max(1, bond.principalUsdCents)) * 100),
              );
              const needsSync =
                Boolean(bond.currentOutPoint) &&
                bond.repaidUsdCents > (bond.onchainRepaidUsdCents ?? 0);
              return (
                <div key={bond.id} className="py-5 first:pt-2 last:pb-0">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-[#f5f8f6]">{bond.merchantName}</span>
                        <span className="rounded-full border border-[#39ff14]/40 bg-[#39ff14]/12 px-2 py-0.5 font-mono-code text-[11px] text-[#39ff14]">
                          LIVE TESTNET · Tier {bond.tier}
                        </span>
                        {bond.status === 2 && (
                          <span className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 font-mono-code text-[11px] text-[#f5f8f6]">
                            REPAID
                          </span>
                        )}
                      </div>
                      <div className="font-mono-code mt-1 text-xs text-[#92a099]">
                        Principal ${(bond.principalUsdCents / 100).toLocaleString()} ·{" "}
                        {(bond.couponBps / 100).toFixed(2)}% APR · Funded $
                        {((bond.fundedUsdCents ?? 0) / 100).toLocaleString()} · Earmarked $
                        {((bond.earmarkedSupplierCreditUsdCents ?? 0) / 100).toLocaleString()}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {bond.bondExplorerUrl && (
                        <a
                          href={bond.bondExplorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="sr-btn-ghost rounded-lg px-3 py-1.5 text-xs"
                        >
                          <span>Mint Tx</span>
                          <ExternalLink className="h-3 w-3 text-[#39ff14]" />
                        </a>
                      )}
                      {needsSync && (
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => void handleSyncL1(bond.id)}
                          className="sr-btn-neon rounded-lg px-3 py-1.5 text-xs"
                        >
                          {busy === `sync:${bond.id}` ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RefreshCcw className="h-3.5 w-3.5" />
                          )}
                          <span>Sync to CKB L1</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-3">
                    <div className="mb-1 flex justify-between font-mono-code text-xs">
                      <span className="text-[#b4c0b9]">
                        Repaid ${(bond.repaidUsdCents / 100).toFixed(2)} / $
                        {(bond.principalUsdCents / 100).toFixed(2)} (L1 synced: $
                        {((bond.onchainRepaidUsdCents ?? 0) / 100).toFixed(2)})
                      </span>
                      <span className="text-[#2bff6e]">{progressPct}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-[#39ff14] transition-all"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
