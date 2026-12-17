/**
 * ARCHITECTURE:
 *   ROLE: Exporter SAFE 1039 / 0110 Compliance & Commercial Invoices page (/exporter/compliance) surfacing three-way match checks, HS codes, blake2b-256 hashes, and invoice downloads.
 *   CALLED BY: Next.js App Router at /exporter/compliance inside exporter/layout.tsx.
 *   CALLS: SilkRailContext (trades, lang) and downloadCommercialInvoice.
 *   ASSETS & STATE: Read-only bilingual customs dossier audit for every buyer trade order.
 *   SECURITY INVARIANT: Exposes public blake2b-256 invoice hashes & compliance checks without mutating chain state.
 */

"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, Download, ExternalLink, FileCheck2 } from "lucide-react";
import { useSilkRail } from "../../../context/SilkRailContext";
import { downloadCommercialInvoice } from "../../../lib/invoice-download";

export default function ExporterCompliancePage() {
  const { lang, trades } = useSilkRail();
  const zh = lang === "zh";

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono-code text-xs text-[#2bff6e]">
          {zh ? "外汇局 1039 市场采购 / 0110 一般贸易三单匹配" : "SAFE 1039 / 0110 THREE-WAY MATCH COMPLIANCE"}
        </p>
        <h1 className="font-display mt-1 text-2xl font-medium text-[#f5f8f6]">
          {zh ? "出口合规单据与商业发票" : "Customs Compliance & Commercial Invoices"}
        </h1>
      </div>

      {trades.length === 0 ? (
        <div className="sr-panel-calm rounded-2xl p-12 text-center text-xs text-[#92a099]">
          {zh ? "暂无已生成的合规商业发票。" : "No commercial invoices generated yet."}
        </div>
      ) : (
        <div className="space-y-4">
          {trades.map((t) => {
            const c = t.invoice.complianceChecks;
            return (
              <article key={t.id} className="sr-panel-calm rounded-2xl p-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <FileCheck2 className="h-4 w-4 text-[#39ff14]" />
                      <span className="font-mono-code text-sm font-semibold text-[#f5f8f6]">
                        {t.invoice.invoiceNumber}
                      </span>
                      <span className="rounded-full border border-[#39ff14]/40 bg-[#39ff14]/12 px-2.5 py-0.5 font-mono-code text-[11px] font-semibold text-[#39ff14]">
                        SAFE {t.invoice.customsExportCode ?? "1039"} · {t.invoice.wireFeeMode ?? "LOCAL_CHATS"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#b4c0b9]">
                      {t.importerName} → {t.supplierName} · {t.invoice.incoterms} · $
                      {(t.invoice.totalUsdCents / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })} USD
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => downloadCommercialInvoice(t)}
                      className="sr-btn-neon rounded-xl px-3.5 py-2 text-xs"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{zh ? "下载商业发票" : "Download Invoice"}</span>
                    </button>
                    {t.ckbReceipt && (
                      <a
                        href={t.ckbReceipt.explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="sr-btn-ghost rounded-xl px-3 py-2 text-xs"
                      >
                        <span>CKB</span>
                        <ExternalLink className="h-3 w-3 text-[#39ff14]" />
                      </a>
                    )}
                  </div>
                </div>

                {/* 5-Point Compliance Matrix (fail closed if complianceChecks missing) */}
                <div className="mt-4 flex flex-wrap gap-3 text-xs">
                  {[
                    {
                      ok: c?.hsCodeValid ?? false,
                      label: zh ? `HS 编码 ${t.invoice.items[0]?.hsCode ?? "—"}` : `HS ${t.invoice.items[0]?.hsCode ?? "—"}`,
                    },
                    { ok: c?.arithmeticBalanced ?? false, label: zh ? "金额核对一致" : "Arithmetic Balanced" },
                    {
                      ok: c?.taxIdPresent ?? false,
                      label: zh ? `买方税号 ${t.invoice.importerKraPin}` : `Tax ID ${t.invoice.importerKraPin}`,
                    },
                    { ok: c?.incotermsValid ?? false, label: t.invoice.incoterms },
                    { ok: c?.beneficiaryRailMatched ?? false, label: `${t.invoice.beneficiaryBankRail}` },
                  ].map((chk) => (
                    <span
                      key={chk.label}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 ${
                        chk.ok
                          ? "border-white/10 bg-black/40 text-[#b4c0b9]"
                          : "border-amber-400/40 bg-amber-400/10 text-amber-200"
                      }`}
                    >
                      {chk.ok ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#39ff14]" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                      )}
                      <span>{chk.label}</span>
                    </span>
                  ))}
                </div>

                <div className="font-mono-code mt-4 border-t border-white/8 pt-3 text-[11px] text-[#92a099]">
                  blake2b-256 invoiceHash: <span className="text-[#f5f8f6]">{t.invoice.invoiceHash}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
