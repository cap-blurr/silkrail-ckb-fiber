/**
 * ARCHITECTURE:
 *   ROLE: Simplified Wholesale Chinese Exporter Dashboard (/exporter) displaying Paid USD side-by-side with Unpaid USD and clickable invoice cards that open an inline detail card modal (no page navigation) with Release/Cancel controls.
 *   CALLED BY: Next.js App Router at /exporter inside exporter/layout.tsx.
 *   CALLS: apps/web/src/lib/api.ts (releasePayout, cancelHold), downloadCommercialInvoice, SilkRailContext.
 *   ASSETS & STATE: Filters settled vs unpaid buyer invoices, executes Airwallex HK/CN USD release + Fiber preimage reveal + 145B CKB receipt anchoring inline.
 *   SECURITY INVARIANT: Bilingual EN / 简体中文; discloses zero-crypto clean HK/Mainland bank settlement.
 */

"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Lock,
  RotateCcw,
  X,
} from "lucide-react";
import type { TradeOrder } from "@silkrail/shared";
import { useSilkRail } from "../../context/SilkRailContext";
import { api } from "../../lib/api";
import { downloadCommercialInvoice } from "../../lib/invoice-download";

export default function ExporterDashboardPage() {
  const { lang, sessions, trades, refreshAll } = useSilkRail();
  const zh = lang === "zh";

  const [activeInvoiceId, setActiveInvoiceId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const paidOrders = trades.filter((t) => t.stage === "CKB_RECEIPT_ANCHORED");
  const unpaidOrders = trades.filter(
    (t) =>
      t.stage !== "CKB_RECEIPT_ANCHORED" &&
      t.stage !== "CANCELLED_REFUNDED" &&
      t.stage !== "FAILED",
  );
  const lockedOrders = trades.filter(
    (t) =>
      t.stage === "FIBER_HOLD_LOCKED" ||
      t.stage === "CHINA_PAYOUT_SETTLED" ||
      t.stage === "FIBER_PREIMAGE_REVEALED",
  );

  const paidUsd = paidOrders.reduce((s, t) => s + t.usdCents, 0) / 100;
  const unpaidUsd = unpaidOrders.reduce((s, t) => s + t.usdCents, 0) / 100;

  const selectedTrade: TradeOrder | null =
    (activeInvoiceId ? trades.find((t) => t.id === activeInvoiceId) : null) ?? null;

  async function handleRelease(tradeId: string) {
    setError(null);
    setNotice(null);
    setBusy(`release:${tradeId}`);
    try {
      const res = await api.releasePayout(tradeId);
      if (res.refunded) {
        setError(res.reason || "Bank payout rejected; escrow atomically refunded.");
      } else {
        setNotice(
          zh
            ? `已释放美元汇款并完成 CKB 145B 回执上链（单号 ${res.trade.chinaPayout?.chatsReference ?? res.trade.id}）。`
            : `Clean USD wire released and 145B CKB receipt anchored (${res.trade.chinaPayout?.chatsReference ?? res.trade.id}).`,
        );
      }
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleCancel(tradeId: string) {
    setError(null);
    setNotice(null);
    setBusy(`cancel:${tradeId}`);
    try {
      await api.cancelHold(tradeId);
      setNotice(
        zh
          ? "已取消托管锁定，货款零 Gas 退回买方。"
          : "Escrow cancelled — buyer funds refunded atomically with zero gas.",
      );
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  function statusPill(stage: string) {
    if (stage === "CKB_RECEIPT_ANCHORED") {
      return {
        label: zh ? "已结清" : "Paid",
        cls: "border-[#39ff14]/40 bg-[#39ff14]/12 text-[#39ff14]",
      };
    }
    if (stage === "FIBER_HOLD_LOCKED") {
      return {
        label: zh ? "托管已锁 · 待放款" : "Escrow Locked",
        cls: "border-sky-400/40 bg-sky-400/10 text-sky-300",
      };
    }
    if (stage === "CANCELLED_REFUNDED") {
      return {
        label: zh ? "已退款" : "Refunded",
        cls: "border-amber-400/40 bg-amber-400/10 text-amber-300",
      };
    }
    if (stage === "FAILED") {
      return {
        label: zh ? "失败" : "Failed",
        cls: "border-red-400/40 bg-red-500/12 text-red-300",
      };
    }
    return {
      label: zh ? "未付款" : "Unpaid",
      cls: "border-white/15 bg-white/5 text-[#b4c0b9]",
    };
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono-code text-xs uppercase tracking-wider text-[#2bff6e]">
          {zh ? "中国批发出口商美元结算台" : "WHOLESALE EXPORTER DESK · HK & MAINLAND USD"}
        </p>
        <h1 className="font-display mt-1 text-2xl font-medium tracking-tight text-[#f5f8f6] sm:text-3xl">
          {sessions.exporter?.companyName ?? "Huaqiangbei Mobile HK Ltd"}
        </h1>
      </div>

      {/* 2 Side-by-Side Hero Metrics: Paid Invoices USD vs Unpaid Invoices USD */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sr-panel rounded-2xl p-6">
          <div className="text-xs text-[#92a099]">
            {zh ? "已收款发票总额 (USD)" : "Paid Invoices (USD)"}
          </div>
          <div className="font-mono-code mt-2 text-3xl font-semibold text-[#39ff14] sm:text-4xl">
            ${paidUsd.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </div>
          <div className="mt-1.5 text-xs text-[#b4c0b9]">
            {paidOrders.length} {zh ? "笔银行电汇已结清 · 零冻卡风险" : "settled bank wires · Zero P2P freeze risk"}
          </div>
        </div>

        <div className="sr-panel rounded-2xl p-6">
          <div className="text-xs text-[#92a099]">
            {zh ? "未收款 / 托管中发票总额 (USD)" : "Unpaid Invoices (USD)"}
          </div>
          <div className="font-mono-code mt-2 text-3xl font-semibold text-[#f5f8f6] sm:text-4xl">
            ${unpaidUsd.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </div>
          <div className="mt-1.5 text-xs text-[#b4c0b9]">
            {lockedOrders.length} {zh ? "笔已锁定待发货释放" : "locked in Fiber escrow ready for dispatch"} ·{" "}
            {Math.max(0, unpaidOrders.length - lockedOrders.length)} {zh ? "笔待买方付款" : "awaiting buyer"}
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

      {/* Clickable Invoice Cards Grid (clicking opens inline detail card, no page navigation!) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-medium text-[#f5f8f6]">
            {zh ? "客户发票与货款卡片（点击查看详情）" : "Customer Invoices (Click any card for details)"}
          </h2>
          <span className="font-mono-code text-xs text-[#92a099]">
            {trades.length} {zh ? "份发票" : "invoices"}
          </span>
        </div>

        {trades.length === 0 ? (
          <div className="sr-panel-calm rounded-2xl p-12 text-center text-xs text-[#92a099]">
            {zh
              ? "暂无买方发票记录。非洲买方在商户端下单后将实时同步至此。"
              : "No customer invoices yet. Orders submitted in the Merchant Portal stream here in real time."}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {trades.map((t) => {
              const pill = statusPill(t.stage);
              const isActionable =
                t.stage === "FIBER_HOLD_LOCKED" ||
                t.stage === "CHINA_PAYOUT_SETTLED" ||
                t.stage === "FIBER_PREIMAGE_REVEALED";
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveInvoiceId(t.id)}
                  className={`sr-panel-calm group rounded-2xl p-5 text-left transition hover:border-[#39ff14]/45 ${
                    isActionable ? "border-sky-400/35" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 shrink-0 text-[#39ff14]" />
                        <span className="font-mono-code text-xs text-[#b4c0b9]">
                          {t.invoice.invoiceNumber}
                        </span>
                      </div>
                      <div className="mt-1.5 truncate text-base font-medium text-[#f5f8f6]">
                        {t.importerName}
                      </div>
                      <div className="mt-0.5 truncate text-xs text-[#92a099]">
                        {t.invoice.items[0]?.description} × {t.invoice.items[0]?.quantity}
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="font-mono-code text-lg font-semibold text-[#2bff6e]">
                        ${(t.usdCents / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </div>
                      <span
                        className={`mt-1 inline-block rounded-full border px-2.5 py-0.5 font-mono-code text-[10px] font-semibold ${pill.cls}`}
                      >
                        {pill.label}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-white/8 pt-2.5 font-mono-code text-[11px] text-[#92a099]">
                    <span>
                      SAFE {t.customsExportCode ?? "1039"} · {new Date(t.createdAt).toLocaleDateString()}
                    </span>
                    <span className="text-[#2bff6e] group-hover:underline">
                      {zh ? "查看详情 →" : "Inspect card →"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Inline Invoice Detail Card Overlay (No Page Navigation!) */}
      {selectedTrade && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="sr-panel w-full max-w-lg rounded-2xl p-6">
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <div className="font-mono-code text-xs text-[#2bff6e]">
                  {selectedTrade.invoice.invoiceNumber} · SAFE {selectedTrade.customsExportCode ?? "1039"}
                </div>
                <h3 className="font-display mt-1 text-lg font-medium text-[#f5f8f6]">
                  {selectedTrade.importerName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveInvoiceId(null)}
                className="rounded-lg p-1.5 text-[#92a099] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div className="flex justify-between">
                <span className="text-[#92a099]">{zh ? "发票总额" : "Invoice Amount"}</span>
                <span className="font-mono-code text-base font-semibold text-[#39ff14]">
                  ${(selectedTrade.usdCents / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })} USD
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#92a099]">{zh ? "货物与数量" : "Goods"}</span>
                <span className="text-right text-[#f5f8f6]">
                  {selectedTrade.invoice.items[0]?.quantity}× {selectedTrade.invoice.items[0]?.description}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#92a099]">{zh ? "HS 编码 / 贸易条款" : "HS Code / Incoterms"}</span>
                <span className="font-mono-code text-[#f5f8f6]">
                  {selectedTrade.invoice.items[0]?.hsCode} · {selectedTrade.invoice.incoterms}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#92a099]">{zh ? "收款账户 / SWIFT" : "Beneficiary Account"}</span>
                <span className="font-mono-code text-[#f5f8f6]">
                  {selectedTrade.invoice.beneficiaryAccount} ({selectedTrade.invoice.beneficiarySwift})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#92a099]">{zh ? "当前状态" : "Status"}</span>
                <span className="font-mono-code text-[#2bff6e]">{statusPill(selectedTrade.stage).label}</span>
              </div>
              {selectedTrade.chinaPayout?.chatsReference && (
                <div className="flex justify-between">
                  <span className="text-[#92a099]">{zh ? "银行电汇号" : "Bank Reference"}</span>
                  <span className="font-mono-code text-[#f5f8f6]">
                    {selectedTrade.chinaPayout.chatsReference} ({selectedTrade.chinaPayout.adapter})
                  </span>
                </div>
              )}
              {selectedTrade.fiber && (
                <div className="flex justify-between">
                  <span className="text-[#92a099]">Fiber Hold Hash</span>
                  <span className="font-mono-code text-[#b4c0b9]">
                    {selectedTrade.fiber.paymentHash.slice(0, 18)}…
                  </span>
                </div>
              )}
              <div className="rounded-xl border border-white/8 bg-black/40 p-2.5 font-mono-code text-[11px] text-[#92a099] break-all">
                blake2b-256: <span className="text-[#f5f8f6]">{selectedTrade.invoice.invoiceHash}</span>
              </div>
            </div>

            {/* Inline Action Controls */}
            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/10 pt-4">
              {(selectedTrade.stage === "FIBER_HOLD_LOCKED" ||
                selectedTrade.stage === "CHINA_PAYOUT_SETTLED" ||
                selectedTrade.stage === "FIBER_PREIMAGE_REVEALED") && (
                <>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void handleRelease(selectedTrade.id)}
                    className="sr-btn-neon flex-1 rounded-xl px-4 py-2.5 text-xs font-semibold"
                  >
                    {busy === `release:${selectedTrade.id}` ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    <span>{zh ? "确认发货并释放美元" : "Confirm Dispatch & Release USD"}</span>
                  </button>
                  {selectedTrade.stage === "FIBER_HOLD_LOCKED" && (
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void handleCancel(selectedTrade.id)}
                      className="sr-btn-ghost rounded-xl px-3 py-2.5 text-xs text-amber-200"
                    >
                      {busy === `cancel:${selectedTrade.id}` ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5" />
                      )}
                      <span>{zh ? "退回" : "Refund"}</span>
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() => downloadCommercialInvoice(selectedTrade)}
                className="sr-btn-ghost rounded-xl px-3.5 py-2.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{zh ? "下载发票" : "Invoice"}</span>
              </button>

              {selectedTrade.ckbReceipt && (
                <a
                  href={selectedTrade.ckbReceipt.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="sr-btn-ghost rounded-xl px-3.5 py-2.5 text-xs text-[#2bff6e]"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>{zh ? "CKB 凭证" : "CKB Proof"}</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
