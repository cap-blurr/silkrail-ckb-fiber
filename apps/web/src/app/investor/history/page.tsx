/**
 * ARCHITECTURE:
 *   ROLE: Investor History & Performance page (/investor/history) featuring an interactive SVG portfolio performance graph over investment history plus downloadable past investment invoices and coupon records.
 *   CALLED BY: Next.js App Router at /investor/history inside investor/layout.tsx.
 *   CALLS: SilkRailContext (pools, coupons, treasury).
 *   ASSETS & STATE: Visualizes portfolioValueSUsd / cumulativeReturnSUsd time series and renders every pool investment invoice & Fiber coupon stream.
 *   SECURITY INVARIANT: Read-only verified analytics & invoice receipts; zero USD bank payout clutter.
 */

"use client";

import React, { useState } from "react";
import { Download, ExternalLink, LineChart, TrendingUp } from "lucide-react";
import type { PoolInvestmentRecord } from "@silkrail/shared";
import { useSilkRail } from "../../../context/SilkRailContext";

function downloadInvestmentReceipt(inv: PoolInvestmentRecord) {
  const blob = new Blob([JSON.stringify(inv, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${inv.invoiceNumber}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function InvestorHistoryPerformancePage() {
  const { pools, coupons } = useSilkRail();
  const series = pools?.performanceSeries ?? [];
  const investments = pools?.investments ?? [];
  const couponRows = coupons.length > 0 ? coupons : (pools?.coupons ?? []);

  const [metric, setMetric] = useState<"portfolio" | "return">("portfolio");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const values = series.map((pt) =>
    metric === "portfolio" ? pt.portfolioValueSUsd : pt.cumulativeReturnSUsd,
  );
  const maxVal = Math.max(10, ...values);
  const minVal = Math.min(0, ...values);
  const range = Math.max(1, maxVal - minVal);

  const chartW = 720;
  const chartH = 220;
  const padX = 28;
  const padY = 20;

  const coords = series.map((pt, idx) => {
    const x = padX + (idx / Math.max(1, series.length - 1)) * (chartW - padX * 2);
    const val = metric === "portfolio" ? pt.portfolioValueSUsd : pt.cumulativeReturnSUsd;
    const y = chartH - padY - ((val - minVal) / range) * (chartH - padY * 2);
    return { x, y, pt, val };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x} ${c.y}`).join(" ");
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1]!.x} ${chartH - padY} L ${coords[0]!.x} ${chartH - padY} Z`
      : "";

  const activePoint = hoverIdx !== null ? coords[hoverIdx] : coords[coords.length - 1];

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono-code text-xs uppercase tracking-wider text-[#2bff6e]">
          PORTFOLIO ANALYTICS &amp; INVESTMENT RECEIPTS
        </p>
        <h1 className="font-display mt-1 text-2xl font-medium text-[#f5f8f6]">
          History &amp; Performance
        </h1>
      </div>

      {/* Interactive SVG Performance Graph */}
      <section className="sr-panel rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#92a099]">
              <TrendingUp className="h-4 w-4 text-[#39ff14]" />
              <span>
                {metric === "portfolio"
                  ? "Total Portfolio Value (Lent + Accrued Return)"
                  : "Cumulative sUSD Return Earned"}
              </span>
            </div>
            <div className="font-mono-code mt-1.5 text-3xl font-semibold text-[#39ff14]">
              ${(activePoint?.val ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}{" "}
              <span className="text-sm font-normal text-[#92a099]">sUSD</span>
            </div>
            {activePoint && (
              <div className="font-mono-code mt-1 text-xs text-[#b4c0b9]">
                {activePoint.pt.date} ({activePoint.pt.label}) · Effective APY {activePoint.pt.effectiveApyPct}%
              </div>
            )}
          </div>

          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setMetric("portfolio")}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                metric === "portfolio"
                  ? "bg-[#39ff14] text-[#021405]"
                  : "border border-white/14 bg-white/[0.03] text-[#b4c0b9]"
              }`}
            >
              Portfolio Value
            </button>
            <button
              type="button"
              onClick={() => setMetric("return")}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                metric === "return"
                  ? "bg-[#39ff14] text-[#021405]"
                  : "border border-white/14 bg-white/[0.03] text-[#b4c0b9]"
              }`}
            >
              Cumulative Return
            </button>
          </div>
        </div>

        <div className="mt-5 overflow-x-auto">
          {coords.length === 0 ? (
            <div className="flex h-48 items-center justify-center text-xs text-[#92a099]">
              <LineChart className="mr-2 h-4 w-4" />
              Invest in a pooled bond to start tracking live performance curves.
            </div>
          ) : (
            <svg viewBox={`0 0 ${chartW} ${chartH}`} className="h-56 w-full min-w-[480px]">
              <defs>
                <linearGradient id="srPerfFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#39ff14" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#39ff14" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {[0.25, 0.5, 0.75].map((ratio) => {
                const y = padY + ratio * (chartH - padY * 2);
                return (
                  <line
                    key={ratio}
                    x1={padX}
                    y1={y}
                    x2={chartW - padX}
                    y2={y}
                    stroke="rgba(255,255,255,0.07)"
                    strokeDasharray="4 4"
                  />
                );
              })}

              <path d={areaPath} fill="url(#srPerfFill)" />
              <path d={linePath} fill="none" stroke="#39ff14" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

              {coords.map((c, idx) => (
                <g
                  key={c.pt.date}
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                  className="cursor-pointer"
                >
                  <circle
                    cx={c.x}
                    cy={c.y}
                    r={hoverIdx === idx ? 6 : 4}
                    fill={hoverIdx === idx ? "#39ff14" : "#050806"}
                    stroke="#39ff14"
                    strokeWidth="2"
                  />
                  <text
                    x={c.x}
                    y={chartH - 4}
                    textAnchor="middle"
                    fill="#92a099"
                    fontSize="10"
                    fontFamily="monospace"
                  >
                    {c.pt.label}
                  </text>
                </g>
              ))}
            </svg>
          )}
        </div>
      </section>

      {/* Past Investment Invoices & Records */}
      <section className="sr-panel-calm overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <h2 className="font-display text-base font-medium text-[#f5f8f6]">
            Past Investment Invoices &amp; Pool Records ({investments.length})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs text-[#92a099]">
                <th className="px-5 py-3 font-medium">Invoice #</th>
                <th className="px-5 py-3 font-medium">Pooled Bond</th>
                <th className="px-5 py-3 font-medium">Invested (sUSD)</th>
                <th className="px-5 py-3 font-medium">Est. Weekly Return</th>
                <th className="px-5 py-3 font-medium">Yield APY</th>
                <th className="px-5 py-3 font-medium">Proof &amp; Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {investments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-xs text-[#92a099]">
                    No pooled bond investments yet. Allocate sUSD from the Pooled Bonds dashboard to generate on-chain investment invoices.
                  </td>
                </tr>
              ) : (
                investments.map((inv) => (
                  <tr key={inv.id} className="hover:bg-white/[0.02]">
                    <td className="font-mono-code px-5 py-3.5 text-xs text-[#f5f8f6]">
                      <div>{inv.invoiceNumber}</div>
                      <div className="text-[11px] text-[#92a099]">
                        {new Date(inv.createdAt).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-[#f5f8f6]">{inv.poolName}</div>
                      <div className="text-xs text-[#92a099]">
                        {inv.businessCount} businesses · {inv.riskProfile} risk
                      </div>
                    </td>
                    <td className="font-mono-code px-5 py-3.5 text-xs font-semibold text-[#f5f8f6]">
                      ${(inv.amountSUsdCents / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                    <td className="font-mono-code px-5 py-3.5 text-xs text-[#2bff6e]">
                      ${(inv.estimate.weeklyTotalReturnSUsdCents / 100).toFixed(2)}/wk
                    </td>
                    <td className="font-mono-code px-5 py-3.5 text-xs text-[#2bff6e]">
                      {inv.predictedYieldApyPct}%
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => downloadInvestmentReceipt(inv)}
                          className="inline-flex items-center gap-1 text-[#b4c0b9] hover:text-white"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Invoice</span>
                        </button>
                        {inv.ckbExplorerUrl && (
                          <a
                            href={inv.ckbExplorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#2bff6e] hover:underline"
                          >
                            <span>CKB</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Live Repayment Coupon Distributions */}
      {couponRows.length > 0 && (
        <section className="sr-panel-calm overflow-hidden rounded-2xl">
          <div className="border-b border-white/10 px-5 py-4 text-sm font-medium text-[#f5f8f6]">
            Recent Fiber sUSD Repayment Sweeps ({couponRows.length})
          </div>
          <div className="divide-y divide-white/8">
            {couponRows.slice(0, 8).map((c) => (
              <div key={c.id} className="flex items-center justify-between px-5 py-3 text-xs">
                <div>
                  <div className="font-medium text-[#f5f8f6]">{c.merchantName}</div>
                  <div className="text-[#92a099]">{c.itemSold}</div>
                </div>
                <div className="text-right font-mono-code">
                  <div className="text-[#2bff6e]">
                    +${(((c.waterfall?.investorPrincipalUsdCents ?? c.repaymentUsdCents) + (c.waterfall?.investorInterestUsdCents ?? 0)) / 100).toFixed(2)} sUSD
                  </div>
                  <div className="text-[11px] text-[#92a099]">{c.latencyMs}ms Fiber</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
