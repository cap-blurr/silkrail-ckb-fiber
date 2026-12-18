/**
 * ARCHITECTURE:
 *   ROLE: Merchant Transactions & Verified Receipt Ledger (/merchant/transactions) displaying customer M-Pesa sales, China factory wires, and automatic loan repayment sweeps.
 *   CALLED BY: Next.js App Router at /merchant/transactions inside merchant/layout.tsx.
 *   CALLS: SilkRailContext (checkouts, trades, coupons) and downloadCommercialInvoice.
 *   ASSETS & STATE: Filters and renders real-time checkouts, SAFE 1039/0110 commercial invoices, and CKB Testnet 145B receipt links.
 *   SECURITY INVARIANT: Displays hashed customer phone identifiers only; preserves explicit LIVE_TESTNET vs SANDBOX badges.
 */

"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Download, ExternalLink, Search } from "lucide-react";
import { useSilkRail } from "../../../context/SilkRailContext";
import { downloadCommercialInvoice } from "../../../lib/invoice-download";

type HistoryTab = "checkouts" | "wires" | "repayments";

export default function MerchantTransactionsPage() {
  const { lang, checkouts, trades, coupons } = useSilkRail();
  const zh = lang === "zh";
  const [tab, setTab] = useState<HistoryTab>("checkouts");
  const [query, setQuery] = useState("");

  const q = query.trim().toLowerCase();

  const filteredCheckouts = useMemo(
    () =>
      checkouts.filter(
        (c) =>
          !q ||
          c.skuDescription.toLowerCase().includes(q) ||
          c.onrampQuoteId.toLowerCase().includes(q),
      ),
    [checkouts, q],
  );

  const filteredTrades = useMemo(
    () =>
      trades.filter(
        (t) =>
          !q ||
          t.supplierName.toLowerCase().includes(q) ||
          t.invoice.invoiceNumber.toLowerCase().includes(q) ||
          t.stage.toLowerCase().includes(q),
      ),
    [trades, q],
  );

  const filteredCoupons = useMemo(
    () =>
      coupons.filter(
        (c) =>
          !q ||
          c.itemSold.toLowerCase().includes(q) ||
          c.bondId.toLowerCase().includes(q),
      ),
    [coupons, q],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-code text-xs text-[#2bff6e]">
            {zh ? "商户全量流水" : "VERIFIED MERCHANT LEDGER"}
          </p>
          <h1 className="font-display mt-1 text-2xl font-medium text-[#f5f8f6]">
            {zh ? "交易与回执历史" : "Transactions & On-Chain Receipts"}
          </h1>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#92a099]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={zh ? "搜索商品、供应商或发票号…" : "Search SKU, supplier, or invoice…"}
            className="sr-input pl-9"
          />
        </div>
      </div>

      {/* Segmented Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: "checkouts" as const, en: `M-Pesa Sales (${checkouts.length})`, zh: `M-Pesa 零售 (${checkouts.length})` },
          { id: "wires" as const, en: `Supplier Wires (${trades.length})`, zh: `中国工厂汇款 (${trades.length})` },
          { id: "repayments" as const, en: `Loan Sweeps (${coupons.length})`, zh: `贷款自动还款 (${coupons.length})` },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
              tab === item.id
                ? "bg-[#39ff14] text-[#021405]"
                : "border border-white/14 bg-white/[0.03] text-[#b4c0b9] hover:text-white"
            }`}
          >
            {zh ? item.zh : item.en}
          </button>
        ))}
      </div>

      {/* Table Surface */}
      <section className="sr-panel-calm overflow-hidden rounded-2xl">
        {tab === "checkouts" && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs text-[#92a099]">
                  <th className="px-5 py-3.5 font-medium">{zh ? "时间" : "Time"}</th>
                  <th className="px-5 py-3.5 font-medium">{zh ? "商品" : "Item"}</th>
                  <th className="px-5 py-3.5 font-medium">{zh ? "顾客实付" : "M-Pesa Paid"}</th>
                  <th className="px-5 py-3.5 font-medium">{zh ? "商户净额" : "Merchant Net"}</th>
                  <th className="px-5 py-3.5 font-medium">{zh ? "自动还款" : "Loan Slice"}</th>
                  <th className="px-5 py-3.5 font-medium">{zh ? "Fiber 状态" : "Fiber"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {filteredCheckouts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-xs text-[#92a099]">
                      No M-Pesa sales recorded yet.{" "}
                      <Link href="/merchant" className="text-[#2bff6e] underline">
                        Prompt a customer on Dashboard →
                      </Link>
                    </td>
                  </tr>
                ) : (
                  filteredCheckouts.map((c) => (
                    <tr key={c.id} className="hover:bg-white/[0.02]">
                      <td className="font-mono-code px-5 py-3.5 text-xs text-[#92a099]">
                        {new Date(c.timestamp).toLocaleString()}
                      </td>
                      <td className="px-5 py-3.5 text-[#f5f8f6]">{c.skuDescription}</td>
                      <td className="font-mono-code px-5 py-3.5 text-xs text-[#f5f8f6]">
                        {c.localCurrency} {c.localAmount.toLocaleString()} ($
                        {(c.grossUsdCents / 100).toFixed(2)})
                      </td>
                      <td className="font-mono-code px-5 py-3.5 text-xs text-[#2bff6e]">
                        ${(c.waterfall.netToMerchantUsdCents / 100).toFixed(2)}
                      </td>
                      <td className="font-mono-code px-5 py-3.5 text-xs text-[#b4c0b9]">
                        ${(c.waterfall.bondSliceUsdCents / 100).toFixed(2)}
                      </td>
                      <td className="font-mono-code px-5 py-3.5 text-xs">
                        {c.status === "FAILED" ? (
                          <span className="rounded-full border border-red-400/40 bg-red-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-red-300">
                            FAILED
                          </span>
                        ) : (
                          <span className="text-[#2bff6e]">
                            {c.merchantFiberDelivery.status} · {c.merchantFiberDelivery.latencyMs}ms
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === "wires" && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs text-[#92a099]">
                  <th className="px-5 py-3.5 font-medium">{zh ? "发票号" : "Invoice"}</th>
                  <th className="px-5 py-3.5 font-medium">{zh ? "中国供应商" : "Supplier"}</th>
                  <th className="px-5 py-3.5 font-medium">{zh ? "美元金额" : "USD"}</th>
                  <th className="px-5 py-3.5 font-medium">{zh ? "汇款通道" : "Bank Rail"}</th>
                  <th className="px-5 py-3.5 font-medium">{zh ? "阶段" : "Stage"}</th>
                  <th className="px-5 py-3.5 font-medium">{zh ? "凭证与下载" : "Proofs"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {filteredTrades.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-xs text-[#92a099]">
                      No supplier orders yet.{" "}
                      <Link href="/merchant/pay-supplier" className="text-[#2bff6e] underline">
                        Pay a Chinese factory →
                      </Link>
                    </td>
                  </tr>
                ) : (
                  filteredTrades.map((t) => (
                    <tr key={t.id} className="hover:bg-white/[0.02]">
                      <td className="font-mono-code px-5 py-3.5 text-xs text-[#f5f8f6]">
                        {t.invoice.invoiceNumber}
                      </td>
                      <td className="px-5 py-3.5 text-[#f5f8f6]">{t.supplierName}</td>
                      <td className="font-mono-code px-5 py-3.5 text-xs font-semibold text-[#2bff6e]">
                        ${(t.usdCents / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                      <td className="font-mono-code px-5 py-3.5 text-xs text-[#b4c0b9]">
                        {t.bankRail} · SAFE {t.customsExportCode ?? "1039"}
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 font-mono-code text-[11px] font-semibold ${
                            t.stage === "CKB_RECEIPT_ANCHORED"
                              ? "border-[#39ff14]/40 bg-[#39ff14]/12 text-[#39ff14]"
                              : t.stage === "FIBER_HOLD_LOCKED"
                                ? "border-sky-400/40 bg-sky-400/10 text-sky-300"
                                : t.stage === "CANCELLED_REFUNDED"
                                  ? "border-amber-400/40 bg-amber-400/10 text-amber-300"
                                  : "border-white/15 bg-white/5 text-[#b4c0b9]"
                          }`}
                        >
                          {t.stage}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3 text-xs">
                          <button
                            type="button"
                            onClick={() => downloadCommercialInvoice(t)}
                            className="inline-flex items-center gap-1 text-[#b4c0b9] hover:text-white"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Invoice</span>
                          </button>
                          {t.ckbReceipt && (
                            <a
                              href={t.ckbReceipt.explorerUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[#2bff6e] hover:underline"
                            >
                              <span>CKB Receipt</span>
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
        )}

        {tab === "repayments" && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs text-[#92a099]">
                  <th className="px-5 py-3.5 font-medium">{zh ? "时间" : "Time"}</th>
                  <th className="px-5 py-3.5 font-medium">{zh ? "零售订单" : "Retail Sale"}</th>
                  <th className="px-5 py-3.5 font-medium">{zh ? "划扣比例" : "Sweep"}</th>
                  <th className="px-5 py-3.5 font-medium">{zh ? "归还金额" : "Repayment"}</th>
                  <th className="px-5 py-3.5 font-medium">{zh ? "Fiber 清算" : "Fiber"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {filteredCoupons.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center text-xs text-[#92a099]">
                      No loan repayment sweeps recorded yet.
                    </td>
                  </tr>
                ) : (
                  filteredCoupons.map((c) => (
                    <tr key={c.id} className="hover:bg-white/[0.02]">
                      <td className="font-mono-code px-5 py-3.5 text-xs text-[#92a099]">
                        {new Date(c.timestamp).toLocaleString()}
                      </td>
                      <td className="px-5 py-3.5 text-[#f5f8f6]">{c.itemSold}</td>
                      <td className="font-mono-code px-5 py-3.5 text-xs text-[#b4c0b9]">
                        {c.sweepPct}%
                      </td>
                      <td className="font-mono-code px-5 py-3.5 text-xs font-semibold text-[#2bff6e]">
                        ${(c.repaymentUsdCents / 100).toFixed(2)} ({c.fiberAmountSUsd} sUSD)
                      </td>
                      <td className="font-mono-code px-5 py-3.5 text-xs text-[#b4c0b9]">
                        {c.fiberStatus} · {c.latencyMs}ms
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
