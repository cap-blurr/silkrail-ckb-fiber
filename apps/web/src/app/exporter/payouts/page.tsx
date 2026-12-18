/**
 * ARCHITECTURE:
 *   ROLE: Simplified Exporter USD Bank Payouts ledger (/exporter/payouts) showing clean HK/Mainland USD wires (Airwallex Sandbox LIVE_TESTNET or simulator), status, and CKB proof links.
 *   CALLED BY: Next.js App Router at /exporter/payouts inside exporter/layout.tsx.
 *   CALLS: SilkRailContext (trades, health, lang).
 *   ASSETS & STATE: Filters trades carrying chinaPayout records; supports inline detail card on row click.
 *   SECURITY INVARIANT: Explicitly displays clean zero-crypto bank wire attestation.
 */

"use client";

import React, { useState } from "react";
import { ExternalLink, Landmark, X } from "lucide-react";
import type { TradeOrder } from "@silkrail/shared";
import { useSilkRail } from "../../../context/SilkRailContext";

export default function ExporterPayoutsPage() {
  const { lang, trades, health } = useSilkRail();
  const zh = lang === "zh";
  const [selected, setSelected] = useState<TradeOrder | null>(null);

  const payoutTrades = trades.filter((t) => Boolean(t.chinaPayout));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-code text-xs uppercase tracking-wider text-[#2bff6e]">
            {zh ? "香港 / 内地合规美元电汇" : "CLEAN USD BANK PAYOUTS"}
          </p>
          <h1 className="font-display mt-1 text-2xl font-medium text-[#f5f8f6]">
            {zh ? "美元银行汇款记录" : "USD Bank Payouts"}
          </h1>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-[#39ff14]/35 bg-[#39ff14]/10 px-3 py-1 font-mono-code text-xs text-[#2bff6e]">
          <Landmark className="h-3.5 w-3.5" />
          <span>
            {health?.adapters?.airwallexLive
              ? zh
                ? "Airwallex 实时沙盒已连接"
                : "Airwallex Sandbox Live"
              : zh
                ? "银行沙盒模拟"
                : "Bank Sandbox"}
          </span>
        </span>
      </div>

      <section className="sr-panel-calm overflow-hidden rounded-2xl">
        <div className="divide-y divide-white/8">
          {payoutTrades.length === 0 ? (
            <div className="p-12 text-center text-xs text-[#92a099]">
              {zh ? "暂无美元银行汇款记录。" : "No USD bank wires executed yet."}
            </div>
          ) : (
            payoutTrades.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelected(t)}
                className="flex w-full flex-wrap items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-white/[0.03]"
              >
                <div>
                  <div className="font-mono-code text-sm font-semibold text-[#f5f8f6]">
                    {t.chinaPayout?.chatsReference ?? t.chinaPayout?.payoutRef}
                  </div>
                  <div className="mt-0.5 text-xs text-[#92a099]">
                    {t.importerName} · {t.invoice.beneficiaryAccount} ({t.invoice.beneficiarySwift})
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <span className="font-mono-code text-base font-semibold text-[#2bff6e]">
                    ${(t.usdCents / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-mono-code text-[11px] font-semibold ${
                      t.chinaPayout?.status === "SETTLED"
                        ? "border-[#39ff14]/40 bg-[#39ff14]/12 text-[#39ff14]"
                        : "border-red-400/40 bg-red-500/12 text-red-300"
                    }`}
                  >
                    {t.chinaPayout?.status}
                  </span>
                </div>
              </button>
            ))
          )}
        </div>
      </section>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="sr-panel w-full max-w-md rounded-2xl p-6 text-xs">
            <div className="flex items-start justify-between border-b border-white/10 pb-3">
              <div>
                <div className="font-mono-code text-[#2bff6e]">
                  {selected.chinaPayout?.chatsReference ?? selected.chinaPayout?.payoutRef}
                </div>
                <div className="font-display mt-0.5 text-base font-medium text-[#f5f8f6]">
                  ${(selected.usdCents / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })} USD Wire
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg p-1.5 text-[#92a099] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-2.5">
              <div className="flex justify-between">
                <span className="text-[#92a099]">Adapter</span>
                <span className="font-mono-code text-[#f5f8f6]">{selected.chinaPayout?.adapter}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#92a099]">Account / SWIFT</span>
                <span className="font-mono-code text-[#f5f8f6]">
                  {selected.invoice.beneficiaryAccount} · {selected.invoice.beneficiarySwift}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#92a099]">SAFE Export Code</span>
                <span className="font-mono-code text-[#f5f8f6]">{selected.customsExportCode ?? "1039"}</span>
              </div>
              {selected.ckbReceipt && (
                <a
                  href={selected.ckbReceipt.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="sr-btn-neon mt-3 w-full rounded-xl px-4 py-2 text-xs"
                >
                  <span>View 145B CKB Receipt</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
