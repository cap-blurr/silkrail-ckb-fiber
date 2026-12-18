/**
 * ARCHITECTURE:
 *   ROLE: Simplified Exporter Compliance & Commercial Invoices page (/exporter/compliance) with compact clickable cards opening an inline compliance dossier card.
 *   CALLED BY: Next.js App Router at /exporter/compliance inside exporter/layout.tsx.
 *   CALLS: SilkRailContext (trades, lang), downloadCommercialInvoice.
 *   ASSETS & STATE: Read-only SAFE 1039/0110 compliance overview with 1-click invoice downloads.
 *   SECURITY INVARIANT: Exposes public blake2b-256 invoice hashes & compliance checks without mutating chain state.
 */

"use client";

import React, { useState } from "react";
import { CheckCircle2, Download, ExternalLink, FileCheck2, X } from "lucide-react";
import type { TradeOrder } from "@silkrail/shared";
import { useSilkRail } from "../../../context/SilkRailContext";
import { downloadCommercialInvoice } from "../../../lib/invoice-download";

export default function ExporterCompliancePage() {
  const { lang, trades } = useSilkRail();
  const zh = lang === "zh";
  const [selected, setSelected] = useState<TradeOrder | null>(null);

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono-code text-xs uppercase tracking-wider text-[#2bff6e]">
          {zh ? "SAFE 1039 / 0110 合规单据" : "SAFE 1039 / 0110 COMPLIANCE"}
        </p>
        <h1 className="font-display mt-1 text-2xl font-medium text-[#f5f8f6]">
          {zh ? "合规单据与商业发票" : "Compliance & Invoices"}
        </h1>
      </div>

      {trades.length === 0 ? (
        <div className="sr-panel-calm rounded-2xl p-12 text-center text-xs text-[#92a099]">
          {zh ? "暂无商业发票。" : "No commercial invoices yet."}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {trades.map((t) => (
            <div
              key={t.id}
              onClick={() => setSelected(t)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && setSelected(t)}
              className="sr-panel-calm cursor-pointer rounded-2xl p-5 transition hover:border-[#39ff14]/45"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <FileCheck2 className="h-4 w-4 shrink-0 text-[#39ff14]" />
                    <span className="font-mono-code text-sm font-semibold text-[#f5f8f6]">
                      {t.invoice.invoiceNumber}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs text-[#b4c0b9]">
                    {t.importerName} · HS {t.invoice.items[0]?.hsCode}
                  </p>
                </div>
                <span className="shrink-0 rounded-full border border-[#39ff14]/40 bg-[#39ff14]/12 px-2.5 py-0.5 font-mono-code text-[11px] font-semibold text-[#39ff14]">
                  SAFE {t.invoice.customsExportCode ?? "1039"}
                </span>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-white/8 pt-3 text-xs">
                <span className="font-mono-code font-semibold text-[#2bff6e]">
                  ${(t.invoice.totalUsdCents / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })} USD
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    downloadCommercialInvoice(t);
                  }}
                  className="inline-flex items-center gap-1 text-[#b4c0b9] hover:text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{zh ? "下载" : "Download"}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="sr-panel w-full max-w-lg rounded-2xl p-6">
            <div className="flex items-start justify-between border-b border-white/10 pb-4">
              <div>
                <div className="font-mono-code text-xs text-[#2bff6e]">{selected.invoice.invoiceNumber}</div>
                <h3 className="font-display mt-0.5 text-lg font-medium text-[#f5f8f6]">
                  {selected.importerName} → {selected.supplierName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg p-1.5 text-[#92a099] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              {[
                `HS ${selected.invoice.items[0]?.hsCode ?? "8517.13.00"}`,
                `SAFE ${selected.invoice.customsExportCode ?? "1039"}`,
                selected.invoice.incoterms,
                `Tax ID ${selected.invoice.importerKraPin}`,
              ].map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/40 px-3 py-1 text-[#b4c0b9]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#39ff14]" />
                  <span>{tag}</span>
                </span>
              ))}
            </div>

            <div className="mt-4 rounded-xl border border-white/8 bg-black/40 p-3 font-mono-code text-[11px] text-[#92a099] break-all">
              blake2b-256: <span className="text-[#f5f8f6]">{selected.invoice.invoiceHash}</span>
            </div>

            <div className="mt-5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => downloadCommercialInvoice(selected)}
                className="sr-btn-neon flex-1 rounded-xl px-4 py-2.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{zh ? "下载商业发票" : "Download Invoice"}</span>
              </button>
              {selected.ckbReceipt && (
                <a
                  href={selected.ckbReceipt.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="sr-btn-ghost rounded-xl px-4 py-2.5 text-xs text-[#2bff6e]"
                >
                  <span>CKB</span>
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
