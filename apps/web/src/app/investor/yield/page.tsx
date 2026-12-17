/**
 * ARCHITECTURE:
 *   ROLE: Investor Real-Time Yield Accrual & Waterfall Ledger (/investor/yield) displaying Fiber sUSD micro-coupon repayments and transparent SilkRail Protocol Treasury splits.
 *   CALLED BY: Next.js App Router at /investor/yield inside investor/layout.tsx.
 *   CALLS: SilkRailContext (coupons, pools, treasury, lang).
 *   ASSETS & STATE: Renders live per-sale Fiber coupon repayments (82% Investor Interest / Principal Amortization / 18% Protocol Share) and full 4-stream Treasury totals.
 *   SECURITY INVARIANT: Honestly communicates real-time accrual with per-cycle on-chain settlement per docs/06.
 */

"use client";

import React from "react";
import { Zap } from "lucide-react";
import { useSilkRail } from "../../../context/SilkRailContext";

export default function InvestorYieldLedgerPage() {
  const { lang, coupons, pools, treasury } = useSilkRail();
  const zh = lang === "zh";

  const activeTreasury = treasury ?? pools?.treasury ?? null;
  const rows = coupons.length > 0 ? coupons : (pools?.coupons ?? []);

  const fmtUsd = (cents?: number) =>
    ((cents ?? 0) / 100).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono-code text-xs text-[#2bff6e]">
          {zh ? "实时计息 · 按周期链上结算" : "REAL-TIME ACCRUAL · PER-CYCLE ON-CHAIN SETTLEMENT"}
        </p>
        <h1 className="font-display mt-1 text-2xl font-medium text-[#f5f8f6]">
          {zh ? "投资收益与瀑布流分配账本" : "Yield Accrual & Waterfall Ledger"}
        </h1>
      </div>

      {/* Transparent Waterfall Summary */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="sr-panel-calm rounded-2xl p-5">
          <div className="text-xs text-[#92a099]">Investor Principal Returned</div>
          <div className="font-mono-code mt-1.5 text-xl font-semibold text-[#f5f8f6]">
            ${fmtUsd(activeTreasury?.totalInvestorPrincipalDistributedUsdCents)}
          </div>
        </div>
        <div className="sr-panel-calm rounded-2xl p-5">
          <div className="text-xs text-[#92a099]">Investor Interest Accrued (82%)</div>
          <div className="font-mono-code mt-1.5 text-xl font-semibold text-[#2bff6e]">
            ${fmtUsd(activeTreasury?.totalInvestorInterestDistributedUsdCents)}
          </div>
        </div>
        <div className="sr-panel-calm rounded-2xl p-5">
          <div className="text-xs text-[#92a099]">Protocol Interest Share (18%)</div>
          <div className="font-mono-code mt-1.5 text-xl font-semibold text-[#f5f8f6]">
            ${fmtUsd(activeTreasury?.couponInterestShareUsdCents)}
          </div>
        </div>
        <div className="sr-panel-calm rounded-2xl p-5">
          <div className="text-xs text-[#92a099]">Total Protocol Treasury</div>
          <div className="font-mono-code mt-1.5 text-xl font-semibold text-[#f5f8f6]">
            ${fmtUsd(activeTreasury?.totalProtocolRevenueUsdCents)}
          </div>
          <div className="font-mono-code mt-1 text-[11px] text-[#92a099]">
            FX ${fmtUsd(activeTreasury?.fxSettlementMarginUsdCents)} · Orig $
            {fmtUsd(activeTreasury?.bondOriginationFeesUsdCents)} · Pool $
            {fmtUsd(activeTreasury?.poolManagementFeesUsdCents)}
          </div>
        </div>
      </div>

      {/* Live Fiber Repayment Stream */}
      <section className="sr-panel-calm overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="inline-flex items-center gap-2 text-sm font-medium text-[#f5f8f6]">
            <Zap className="h-4 w-4 text-[#39ff14]" />
            <span>{zh ? "实时 Fiber 零售回款流" : "Live Retail Sale Repayment Stream"}</span>
          </div>
          <span className="font-mono-code text-xs text-[#92a099]">{rows.length} sweeps</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs text-[#92a099]">
                <th className="px-5 py-3 font-medium">Time</th>
                <th className="px-5 py-3 font-medium">Merchant &amp; Sale</th>
                <th className="px-5 py-3 font-medium">Sweep</th>
                <th className="px-5 py-3 font-medium">Investor Principal / Yield</th>
                <th className="px-5 py-3 font-medium">Fiber sUSD &amp; Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-xs text-[#92a099]">
                    No retail repayment slices streamed yet. Trigger an M-Pesa counter checkout or sale sweep in the Merchant Portal to watch live yield accrue here.
                  </td>
                </tr>
              ) : (
                rows.map((c) => (
                  <tr key={c.id} className="hover:bg-white/[0.02]">
                    <td className="font-mono-code px-5 py-3.5 text-xs text-[#92a099]">
                      {new Date(c.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-[#f5f8f6]">{c.merchantName}</div>
                      <div className="text-xs text-[#92a099]">{c.itemSold}</div>
                    </td>
                    <td className="font-mono-code px-5 py-3.5 text-xs text-[#b4c0b9]">
                      {c.sweepPct}% of {c.localCurrency ?? "KES"}{" "}
                      {(c.localSaleAmount ?? c.retailSaleKes).toLocaleString()}
                    </td>
                    <td className="font-mono-code px-5 py-3.5 text-xs">
                      <span className="text-[#f5f8f6]">
                        ${((c.waterfall?.investorPrincipalUsdCents ?? c.repaymentUsdCents) / 100).toFixed(2)}
                      </span>
                      {" + "}
                      <span className="font-semibold text-[#2bff6e]">
                        ${((c.waterfall?.investorInterestUsdCents ?? 0) / 100).toFixed(2)} yield
                      </span>
                    </td>
                    <td className="font-mono-code px-5 py-3.5 text-xs text-[#2bff6e]">
                      +{c.fiberAmountSUsd} sUSD · {c.latencyMs}ms
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
