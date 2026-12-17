/**
 * ARCHITECTURE:
 *   ROLE: Bond Investor Portfolio & Diversified Pools Dashboard (/investor) pairing CKB CCC Wallet Connect with 1-tx atomic 20-30+ merchant tranche allocation.
 *   CALLED BY: Next.js App Router at /investor inside investor/layout.tsx.
 *   CALLS: apps/web/src/lib/api.ts (allocateBasket), @ckb-ccc/connector-react (ccc.useCcc, ccc.useSigner), SilkRailContext.
 *   ASSETS & STATE: Computes total deployed capital, 82% investor yield accrual, HHI diversification index, and mints distinct Pool BondShare xUDTs on CKB Public Testnet.
 *   SECURITY INVARIANT: Enforces <=5.0% max single-merchant concentration; zero shared global pool cell contention; honestly labels real-time yield accrual with per-cycle on-chain settlement.
 */

"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ccc } from "@ckb-ccc/connector-react";
import {
  ArrowRight,
  ExternalLink,
  Layers,
  Loader2,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import type { PoolTranche } from "@silkrail/shared";
import { useSilkRail } from "../../context/SilkRailContext";
import { api } from "../../lib/api";

export default function InvestorPortfolioPage() {
  const { open, signerInfo } = ccc.useCcc();
  const signer = ccc.useSigner();
  const { lang, apiOnline, loading, pools, treasury, refreshAll } = useSilkRail();
  const zh = lang === "zh";

  const [selectedTranche, setSelectedTranche] = useState<PoolTranche>("BALANCED");
  const [amountUsd, setAmountUsd] = useState(500);
  const [connectedAddr, setConnectedAddr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!signer) {
      setConnectedAddr(null);
      return;
    }
    void signer
      .getRecommendedAddress()
      .then((addr) => {
        if (active) setConnectedAddr(addr);
      })
      .catch(() => {
        if (active) setConnectedAddr(null);
      });
    return () => {
      active = false;
    };
  }, [signer]);

  const activeTreasury = treasury ?? pools?.treasury ?? null;
  const basketDeployedCents = (pools?.allocations ?? []).reduce(
    (sum, a) => sum + a.totalUsdCents,
    0,
  );
  const singleDeployedCents = (pools?.singleBondFundings ?? []).reduce(
    (sum, f) => sum + f.fundedUsdCents,
    0,
  );
  const totalDeployedUsd = (basketDeployedCents + singleDeployedCents) / 100;
  const latestAlloc = pools?.allocations[0] ?? null;
  const safeAmountUsd = Number.isFinite(amountUsd) ? Math.max(100, Math.round(amountUsd)) : 100;

  async function handleAllocate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!Number.isFinite(amountUsd) || amountUsd < 100) {
      setError("Minimum diversified pool allocation is $100 USD.");
      return;
    }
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
      const { allocation } = await api.allocateBasket({
        investorAddress,
        amountUsd: safeAmountUsd,
        tranche: selectedTranche,
      });
      setNotice(
        `Allocated $${(allocation.totalUsdCents / 100).toLocaleString()} across ${allocation.merchantCount} importers (${allocation.tranche}, max ${allocation.maxSingleMerchantWeightPct.toFixed(2)}%/merchant) in 1 atomic CKB transaction.`,
      );
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-code text-xs text-[#2bff6e]">
            {zh ? "短期贸易债券投资组合 · 单商户上限 ≤5%" : "SHORT-TERM TRADE BOND PORTFOLIO · ≤5% SINGLE-MERCHANT CAP"}
          </p>
          <h1 className="font-display mt-1 text-2xl font-medium tracking-tight text-[#f5f8f6] sm:text-3xl">
            {zh ? "分散化债券池与实时收益" : "Diversified Bond Pools"}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/investor/bonds" className="sr-btn-ghost rounded-xl px-4 py-2 text-xs">
            <span>{zh ? "浏览单个商户债券" : "Browse Merchant Bonds"}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <Link href="/investor/yield" className="sr-btn-ghost rounded-xl px-4 py-2 text-xs">
            <span>{zh ? "查看实时收益流水" : "Yield Accrual Ledger"}</span>
          </Link>
        </div>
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

      {/* 4 Core Investor Metrics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="sr-panel-calm rounded-2xl p-5">
          <div className="text-xs text-[#92a099]">
            {zh ? "已配置本金" : "Total Deployed Capital"}
          </div>
          <div className="font-mono-code mt-1.5 text-2xl font-semibold text-[#f5f8f6]">
            ${totalDeployedUsd.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </div>
          <div className="mt-1 text-xs text-[#b4c0b9]">
            {(pools?.allocations.length ?? 0)} {zh ? "个组合篮子" : "baskets"} ·{" "}
            {(pools?.singleBondFundings.length ?? 0)} {zh ? "笔直投" : "direct bonds"}
          </div>
        </div>

        <div className="sr-panel-calm rounded-2xl p-5">
          <div className="text-xs text-[#92a099]">
            {zh ? "实时累计投资收益 (82%)" : "Accrued Investor Yield (82%)"}
          </div>
          <div className="font-mono-code mt-1.5 text-2xl font-semibold text-[#2bff6e]">
            $
            {((activeTreasury?.totalInvestorInterestDistributedUsdCents ?? 0) / 100).toLocaleString(
              undefined,
              { minimumFractionDigits: 2, maximumFractionDigits: 2 },
            )}
          </div>
          <div className="mt-1 text-xs text-[#b4c0b9]">
            {zh ? "实时计息 · 按周期链上结算" : "Real-time accrual · Per-cycle L1 settlement"}
          </div>
        </div>

        <div className="sr-panel-calm rounded-2xl p-5">
          <div className="text-xs text-[#92a099]">
            {zh ? "已回款本金" : "Principal Amortized"}
          </div>
          <div className="font-mono-code mt-1.5 text-2xl font-semibold text-[#f5f8f6]">
            $
            {((activeTreasury?.totalInvestorPrincipalDistributedUsdCents ?? 0) / 100).toLocaleString(
              undefined,
              { minimumFractionDigits: 2, maximumFractionDigits: 2 },
            )}
          </div>
          <div className="mt-1 text-xs text-[#b4c0b9]">
            {(pools?.coupons.length ?? 0)} {zh ? "笔自动销售回款" : "auto-repayment sweeps"}
          </div>
        </div>

        <div className="sr-panel-calm rounded-2xl p-5">
          <div className="text-xs text-[#92a099]">
            {zh ? "分散化上限与指数" : "Diversification Cap"}
          </div>
          <div className="font-mono-code mt-1.5 text-2xl font-semibold text-[#2bff6e]">
            ≤ {(pools?.maxSingleMerchantCapPct ?? 5).toFixed(1)}%
          </div>
          <div className="mt-1 text-xs text-[#b4c0b9]">
            {latestAlloc
              ? `HHI ${latestAlloc.hhiIndex}/10,000 (${latestAlloc.merchantCount} merchants)`
              : `${pools?.totalBonds ?? 30} eligible merchants`}
          </div>
        </div>
      </div>

      {/* Tranche Selector + Atomic Allocation Form */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="sr-panel-calm rounded-2xl p-6 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-4">
            <div>
              <h2 className="font-display text-lg font-medium text-[#f5f8f6]">
                {zh ? "选择风险分层债券池" : "Select Diversified Tranche Pool"}
              </h2>
              <p className="mt-0.5 text-xs text-[#92a099]">
                {zh
                  ? "零 UTXO 状态争用：单笔 CKB 原子交易直接将独立 Pool BondShare xUDT 铸造至您的地址。"
                  : "UTXO-native atomic basket: 1 CKB tx mints distinct Pool BondShare xUDTs directly to your address."}
              </p>
            </div>
            <span className="font-mono-code text-xs text-[#b4c0b9]">
              {pools?.liveTestnetBonds ?? 0} Live Testnet · {pools?.seededCohortBonds ?? 30} Seeded Cohort
            </span>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3.5 md:grid-cols-3">
            {(pools?.tranches ?? []).length === 0 ? (
              <div className="col-span-full rounded-xl border border-white/10 bg-black/40 p-6 text-center text-xs text-[#92a099]">
                {loading
                  ? "Loading live trade bond tranches from SilkRail API…"
                  : "Bond pool data unavailable — check that apps/api is running and click Refresh."}
              </div>
            ) : (
              (pools?.tranches ?? []).map((t) => {
                const active = selectedTranche === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTranche(t.id)}
                    className={`rounded-xl border p-4 text-left transition ${
                      active
                        ? "border-[#39ff14] bg-[#39ff14]/[0.08]"
                        : "border-white/10 bg-black/40 hover:border-white/25"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono-code text-xs font-semibold text-[#92a099]">
                        {t.id} · Tier {t.eligibleTiers.join("/")}
                      </span>
                      <span className="font-mono-code text-lg font-semibold text-[#2bff6e]">
                        {t.targetAprPct}%
                      </span>
                    </div>
                    <div className="mt-1.5 text-sm font-medium text-[#f5f8f6]">{t.name}</div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#92a099]">{t.description}</p>
                  </button>
                );
              })
            )}
          </div>

          {latestAlloc && (
            <div className="mt-5 border-t border-white/10 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="inline-flex items-center gap-2 font-medium text-[#f5f8f6]">
                  <ShieldCheck className="h-4 w-4 text-[#39ff14]" />
                  <span>
                    Latest Atomic Basket: ${(latestAlloc.totalUsdCents / 100).toLocaleString()} across{" "}
                    {latestAlloc.merchantCount} Importers ({latestAlloc.tranche} ·{" "}
                    {latestAlloc.blendedAprPct}% APR)
                  </span>
                </div>
                {latestAlloc.ckbExplorerUrl && (
                  <a
                    href={latestAlloc.ckbExplorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[#39ff14] hover:underline"
                  >
                    <span>View Atomic CKB Tx</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              <details className="mt-3">
                <summary className="cursor-pointer text-xs text-[#92a099] hover:text-[#f5f8f6]">
                  Inspect {latestAlloc.slices.length} merchant allocation weights (max{" "}
                  {latestAlloc.maxSingleMerchantWeightPct.toFixed(2)}%)
                </summary>
                <div className="mt-2.5 grid max-h-48 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                  {latestAlloc.slices.map((s) => (
                    <div
                      key={s.bondId}
                      className="flex items-center justify-between border-b border-white/6 py-1 text-xs"
                    >
                      <span className="truncate text-[#b4c0b9]">
                        {s.merchantName} (T{s.tier})
                      </span>
                      <span className="font-mono-code text-[#f5f8f6]">
                        {(s.weightBps / 100).toFixed(2)}% · ${(s.allocatedUsdCents / 100).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              </details>
            </div>
          )}
        </section>

        {/* Right: Invest Action Panel */}
        <section className="sr-panel flex flex-col justify-between rounded-2xl p-6 lg:col-span-4">
          <form onSubmit={handleAllocate} className="space-y-4">
            <div className="flex items-center gap-2">
              <Layers className="h-5 w-5 text-[#39ff14]" />
              <h2 className="font-display text-lg font-medium text-[#f5f8f6]">
                {zh ? "认购债券篮子" : "Invest in Bond Pool"}
              </h2>
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-[#b4c0b9]">
                {zh ? "投资金额 (USD)" : "Investment Amount (USD)"}
              </label>
              <input
                type="number"
                required
                min={100}
                step={1}
                value={Number.isFinite(amountUsd) ? amountUsd : ""}
                onChange={(e) =>
                  setAmountUsd(e.target.value === "" ? Number.NaN : Number(e.target.value))
                }
                className="sr-input font-mono-code"
              />
            </div>

            <div className="space-y-2 border-y border-white/10 py-3.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#92a099]">Tranche</span>
                <span className="font-mono-code font-semibold text-[#2bff6e]">
                  {selectedTranche}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#92a099]">Pool Mgmt Fee</span>
                <span className="font-mono-code text-[#f5f8f6]">0.50% / yr</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#92a099]">BondShare Recipient</span>
                <span className="font-mono-code text-[#f5f8f6]">
                  {connectedAddr ? `${connectedAddr.slice(0, 10)}…${connectedAddr.slice(-6)}` : "Demo Testnet Vault"}
                </span>
              </div>
            </div>

            {!signerInfo && (
              <button
                type="button"
                onClick={open}
                className="sr-btn-ghost w-full rounded-xl px-4 py-2 text-xs"
              >
                <Wallet className="h-3.5 w-3.5 text-[#39ff14]" />
                <span>Connect CKB Wallet (JoyID / MetaMask / UniSat)</span>
              </button>
            )}

            <button
              type="submit"
              disabled={busy || !pools || !apiOnline}
              className="sr-btn-neon w-full rounded-xl px-5 py-3 text-sm"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Layers className="h-4 w-4" />}
              <span>
                {busy
                  ? "Minting Atomic CKB Basket…"
                  : `Allocate $${safeAmountUsd.toLocaleString()} to ${selectedTranche}`}
              </span>
            </button>
          </form>

          <p className="mt-4 text-[11px] leading-relaxed text-[#92a099]">
            Testnet sUSD is 1:1 USD-denominated against Base Sepolia USDC; mainnet swaps directly to whitelisted RUSD.
          </p>
        </section>
      </div>
    </div>
  );
}
