/**
 * ARCHITECTURE:
 *   ROLE: Individual Merchant Bonds marketplace (/investor/bonds) allowing direct funding of Live Testnet MerchantBondCells and transparent browsing of the 30-importer cohort.
 *   CALLED BY: Next.js App Router at /investor/bonds inside investor/layout.tsx.
 *   CALLS: apps/web/src/lib/api.ts (fundBond), @ckb-ccc/connector-react (ccc.useSigner), SilkRailContext.
 *   ASSETS & STATE: Filters Live Testnet vs Tier A/B/C bonds and mints distinct Merchant BondShare xUDTs directly to the investor's CKB address on funding.
 *   SECURITY INVARIANT: Explicitly distinguishes LIVE_TESTNET bonds from SANDBOX_SIMULATED seeded cohorts; earmarks funded proceeds strictly for closed-loop supplier Hold Invoices.
 */

"use client";

import React, { useState } from "react";
import { ccc } from "@ckb-ccc/connector-react";
import { ExternalLink, Loader2 } from "lucide-react";
import { useSilkRail } from "../../../context/SilkRailContext";
import { api } from "../../../lib/api";

export default function InvestorBondsPage() {
  const signer = ccc.useSigner();
  const { lang, loading, pools, refreshAll } = useSilkRail();
  const zh = lang === "zh";

  const [filter, setFilter] = useState<"ALL" | "LIVE" | "A" | "B" | "C">("LIVE");
  const [fundAmountUsd, setFundAmountUsd] = useState(500);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const safeTicketUsd = Number.isFinite(fundAmountUsd)
    ? Math.max(100, Math.round(fundAmountUsd))
    : 100;

  const bonds = (pools?.bonds ?? []).filter((b) => {
    if (filter === "LIVE") return b.isLiveTestnet;
    if (filter === "ALL") return true;
    return b.tier === filter;
  });

  async function handleFundBond(bondId: string, effectiveAmountUsd: number) {
    setError(null);
    setNotice(null);
    if (!Number.isFinite(effectiveAmountUsd) || effectiveAmountUsd <= 0) {
      setError("Enter a valid USD funding amount (minimum $100).");
      return;
    }
    setBusy(bondId);
    try {
      let investorAddress: string | undefined;
      if (signer) {
        try {
          investorAddress = await signer.getRecommendedAddress();
        } catch {
          investorAddress = undefined;
        }
      }
      const { funding } = await api.fundBond(bondId, {
        amountUsd: effectiveAmountUsd,
        investorAddress,
      });
      setNotice(
        `Funded $${(funding.fundedUsdCents / 100).toLocaleString()} and minted ${funding.bondSharesMinted} BondShare xUDTs on CKB Testnet (${funding.ckbTxHash.slice(0, 14)}…).`,
      );
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-code text-xs text-[#2bff6e]">
            {zh ? "独立商户债券注册表" : "MERCHANT BOND REGISTRY"}
          </p>
          <h1 className="font-display mt-1 text-2xl font-medium text-[#f5f8f6]">
            {zh ? `可投商户债券 (${bonds.length})` : `Individual Merchant Bonds (${bonds.length})`}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#92a099]">Direct Ticket (USD)</span>
            <input
              type="number"
              min={100}
              step={1}
              value={Number.isFinite(fundAmountUsd) ? fundAmountUsd : ""}
              onChange={(e) =>
                setFundAmountUsd(e.target.value === "" ? Number.NaN : Number(e.target.value))
              }
              className="sr-input font-mono-code w-24 py-1.5 text-xs"
            />
          </div>
          <div className="flex items-center gap-1.5">
            {(["ALL", "LIVE", "A", "B", "C"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  filter === f
                    ? "bg-[#39ff14] text-[#021405]"
                    : "border border-white/14 bg-white/[0.03] text-[#b4c0b9] hover:text-white"
                }`}
              >
                {f === "ALL" ? "All" : f === "LIVE" ? "Live Testnet" : `Tier ${f}`}
              </button>
            ))}
          </div>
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

      <section className="sr-panel-calm overflow-hidden rounded-2xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs text-[#92a099]">
                <th className="px-5 py-3.5 font-medium">Merchant &amp; Corridor</th>
                <th className="px-5 py-3.5 font-medium">Category</th>
                <th className="px-5 py-3.5 font-medium">Credit Score</th>
                <th className="px-5 py-3.5 font-medium">90d Volume</th>
                <th className="px-5 py-3.5 font-medium">Principal</th>
                <th className="px-5 py-3.5 font-medium">APR</th>
                <th className="px-5 py-3.5 font-medium">Source &amp; Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {bonds.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-xs text-[#92a099]">
                    {loading
                      ? "Loading merchant bond registry…"
                      : "No merchant bonds match this filter yet."}
                  </td>
                </tr>
              ) : (
                bonds.map((b) => {
                  const remaining = Math.max(0, b.principalUsdCents - (b.fundedUsdCents ?? 0));
                  const canFund = b.status === 1 && remaining > 0;
                  const effectiveUsd = Math.min(safeTicketUsd, Math.max(1, Math.ceil(remaining / 100)));
                  return (
                    <tr
                      key={b.id}
                      className={b.isLiveTestnet ? "bg-[#39ff14]/[0.04]" : "hover:bg-white/[0.02]"}
                    >
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-[#f5f8f6]">{b.merchantName}</div>
                        <div className="text-xs text-[#92a099]">{b.location}</div>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[#b4c0b9]">{b.hsFocus}</td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <span className="inline-block whitespace-nowrap rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 font-mono-code text-xs text-[#f5f8f6]">
                          {b.creditScore} · T{b.tier}
                        </span>
                      </td>
                      <td className="font-mono-code px-5 py-3.5 text-xs text-[#b4c0b9]">
                        ${(b.verified90dVolumeCents / 100).toLocaleString()}
                      </td>
                      <td className="font-mono-code px-5 py-3.5 text-xs font-medium text-[#f5f8f6]">
                        ${(b.principalUsdCents / 100).toLocaleString()}
                      </td>
                      <td className="font-mono-code px-5 py-3.5 text-xs font-semibold text-[#2bff6e]">
                        {(b.couponBps / 100).toFixed(2)}%
                      </td>
                      <td className="px-5 py-3.5">
                        {b.isLiveTestnet ? (
                          <div className="flex flex-wrap items-center gap-2">
                            {b.bondExplorerUrl && (
                              <a
                                href={b.bondExplorerUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-[#39ff14]/45 bg-[#39ff14]/12 px-2.5 py-0.5 font-mono-code text-[11px] font-semibold text-[#39ff14] hover:bg-[#39ff14]/20"
                              >
                                LIVE TESTNET <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                            {b.status === 2 ? (
                              <span className="font-mono-code text-xs text-[#b4c0b9]">Repaid</span>
                            ) : b.status === 3 ? (
                              <span className="font-mono-code text-xs text-red-300">Defaulted</span>
                            ) : canFund ? (
                              <button
                                type="button"
                                disabled={busy !== null}
                                onClick={() => void handleFundBond(b.id, effectiveUsd)}
                                className="sr-btn-neon rounded-lg px-3 py-1 text-xs"
                              >
                                {busy === b.id && <Loader2 className="h-3 w-3 animate-spin" />}
                                <span>Fund ${effectiveUsd.toLocaleString()}</span>
                              </button>
                            ) : (
                              <span className="font-mono-code text-xs text-[#2bff6e]">100% Funded</span>
                            )}
                          </div>
                        ) : (
                          <span className="rounded-full border border-amber-400/35 bg-amber-400/10 px-2.5 py-0.5 font-mono-code text-[11px] text-amber-300">
                            SEEDED COHORT
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
