/**
 * ARCHITECTURE:
 *   ROLE: Wholesale Chinese Exporter Dashboard (/exporter) for tracking African buyer payments, confirming 100% locked Fiber escrows, and releasing clean Hong Kong / Mainland USD bank wires.
 *   CALLED BY: Next.js App Router at /exporter inside exporter/layout.tsx.
 *   CALLS: apps/web/src/lib/api.ts (releasePayout, cancelHold), downloadCommercialInvoice, SilkRailContext.
 *   ASSETS & STATE: Filters live FIBER_HOLD_LOCKED orders ready for exporter dispatch, executes HK CHATS / SWIFT OUR settlement + preimage reveal + 145B CKB receipt anchoring.
 *   SECURITY INVARIANT: Fully bilingual (English default + instant 简体中文 toggle); discloses bank proof attestation & zero-crypto mainland wire path per docs/06.
 */

"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Landmark,
  Loader2,
  Lock,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { useSilkRail } from "../../context/SilkRailContext";
import { api } from "../../lib/api";
import { downloadCommercialInvoice } from "../../lib/invoice-download";

export default function ExporterDashboardPage() {
  const { lang, sessions, trades, refreshAll } = useSilkRail();
  const zh = lang === "zh";

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const lockedOrders = trades.filter((t) => t.stage === "FIBER_HOLD_LOCKED");
  const resumableOrders = trades.filter(
    (t) =>
      t.stage === "FIBER_HOLD_LOCKED" ||
      t.stage === "CHINA_PAYOUT_SETTLED" ||
      t.stage === "FIBER_PREIMAGE_REVEALED",
  );
  const settledOrders = trades.filter((t) => t.stage === "CKB_RECEIPT_ANCHORED");
  const pendingOrders = trades.filter(
    (t) => t.stage === "ONRAMP_QUOTED" || t.stage === "QADI_QUOTED",
  );

  const settledUsd = settledOrders.reduce((s, t) => s + t.usdCents, 0) / 100;
  const lockedUsd = lockedOrders.reduce((s, t) => s + t.usdCents, 0) / 100;
  const pendingUsd = pendingOrders.reduce((s, t) => s + t.usdCents, 0) / 100;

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
          ? "已取消该笔托管锁定，货款已零 Gas 原路退回非洲买方。"
          : "Escrow cancelled — buyer funds refunded atomically with zero gas.",
      );
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  function stageLabel(stage: string): string {
    switch (stage) {
      case "CKB_RECEIPT_ANCHORED":
        return zh ? "美元已结清" : "Settled (CKB Anchored)";
      case "FIBER_HOLD_LOCKED":
        return zh ? "100% 托管已锁定" : "100% Escrow Locked";
      case "CHINA_PAYOUT_SETTLED":
        return zh ? "银行已出款·待释放原像" : "Bank Wired (Resume)";
      case "FIBER_PREIMAGE_REVEALED":
        return zh ? "已清算·待补链上回执" : "Fiber Settled (Resume CKB)";
      case "FIAT_COLLECTED_USDC_SETTLED":
      case "KES_COLLECTED_USDC_SETTLED":
        return zh ? "买方已付款·锁定中" : "Buyer Paid (Locking)";
      case "ONRAMP_QUOTED":
      case "QADI_QUOTED":
        return zh ? "待买方付款" : "Awaiting Buyer";
      case "CREATED":
      case "INVOICE_HASHED":
        return zh ? "已建单" : "Draft";
      case "CANCELLED_REFUNDED":
        return zh ? "已取消退回" : "Cancelled & Refunded";
      case "FAILED":
        return zh ? "结算失败" : "Failed";
      default:
        return stage;
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-code text-xs text-[#2bff6e]">
            {zh ? "中国批发出口商 · 深圳 / 香港美元收款台" : "SHENZHEN & HONG KONG WHOLESALE EXPORTER DESK"}
          </p>
          <h1 className="font-display mt-1 text-2xl font-medium tracking-tight text-[#f5f8f6] sm:text-3xl">
            {sessions.exporter?.companyName ?? "Huaqiangbei Mobile HK Ltd"}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/exporter/compliance" className="sr-btn-ghost rounded-xl px-4 py-2 text-xs">
            {zh ? "SAFE 1039 / 0110 单据" : "SAFE 1039 / 0110 Docs"}
          </Link>
          <Link href="/exporter/payouts" className="sr-btn-ghost rounded-xl px-4 py-2 text-xs">
            <Landmark className="h-3.5 w-3.5 text-[#39ff14]" />
            <span>{zh ? "查看香港美元汇款" : "USD Bank Ledger"}</span>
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

      {/* 4 Core Exporter Metrics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="sr-panel-calm rounded-2xl p-5">
          <div className="text-xs text-[#92a099]">
            {zh ? "已结清合规美元" : "Clean USD Settled"}
          </div>
          <div className="font-mono-code mt-1.5 text-2xl font-semibold text-[#2bff6e]">
            ${settledUsd.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </div>
          <div className="mt-1 text-xs text-[#b4c0b9]">
            {settledOrders.length} {zh ? "笔银行电汇已到账" : "bank wires settled"}
          </div>
        </div>

        <div className="sr-panel-calm rounded-2xl p-5">
          <div className="text-xs text-[#92a099]">
            {zh ? "100% 锁定待发货托管" : "Locked Escrow (Ready to Ship)"}
          </div>
          <div className="font-mono-code mt-1.5 text-2xl font-semibold text-[#f5f8f6]">
            ${lockedUsd.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </div>
          <div className="mt-1 text-xs text-[#b4c0b9]">
            {lockedOrders.length} {zh ? "笔订单等待您确认发货" : "orders awaiting dispatch"}
          </div>
        </div>

        <div className="sr-panel-calm rounded-2xl p-5">
          <div className="text-xs text-[#92a099]">
            {zh ? "待买方付款报价" : "Pending Buyer Quotes"}
          </div>
          <div className="font-mono-code mt-1.5 text-2xl font-semibold text-[#f5f8f6]">
            ${pendingUsd.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </div>
          <div className="mt-1 text-xs text-[#b4c0b9]">
            {pendingOrders.length} {zh ? "笔报价单待入账" : "quotes awaiting buyer funds"}
          </div>
        </div>

        <div className="sr-panel-calm rounded-2xl p-5">
          <div className="text-xs text-[#92a099]">
            {zh ? "银行账户安全与合规" : "Bank Account Safety"}
          </div>
          <div className="mt-1.5 inline-flex items-center gap-1.5 font-mono-code text-xl font-semibold text-[#2bff6e]">
            <ShieldCheck className="h-5 w-5 text-[#39ff14]" />
            <span>{zh ? "无 OTC 冻卡风险" : "No P2P Freeze Risk"}</span>
          </div>
          <div className="mt-1 text-xs text-[#b4c0b9]">
            {zh ? "纯香港/内地银行美元电汇 · 零加密货币入账" : "Pure TradFi HK/CN USD wire · SAFE 1039/0110"}
          </div>
        </div>
      </div>

      {/* Action-Required Escrow & Resume Queue */}
      {resumableOrders.length > 0 && (
        <section className="sr-panel rounded-2xl border-[#39ff14]/40 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-4">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-[#39ff14]" />
              <h2 className="font-display text-lg font-medium text-[#f5f8f6]">
                {zh
                  ? `待出口商处理 — 确认发货并领取美元 (${resumableOrders.length})`
                  : `Action Required — Confirm Dispatch & Claim USD (${resumableOrders.length})`}
              </h2>
            </div>
            <span className="font-mono-code text-xs text-[#2bff6e]">
              {zh ? "Fiber 托管资金已全额保障" : "Fiber Hold Invoice protected"}
            </span>
          </div>

          <div className="mt-4 divide-y divide-white/10">
            {resumableOrders.map((t) => {
              const isHeldOnly = t.stage === "FIBER_HOLD_LOCKED";
              return (
                <div
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-1 last:pb-0"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-[#f5f8f6]">{t.importerName}</span>
                      <span className="font-mono-code text-xs text-[#2bff6e]">
                        ${(t.usdCents / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })} USD
                      </span>
                      <span className="rounded-full border border-white/15 px-2 py-0.5 font-mono-code text-[11px] text-[#b4c0b9]">
                        {t.bankRail} · SAFE {t.customsExportCode ?? "1039"}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-[#b4c0b9]">
                      {t.invoice.items[0]?.description} × {t.invoice.items[0]?.quantity} · Invoice{" "}
                      <span className="font-mono-code">{t.invoice.invoiceNumber}</span>
                    </div>
                    {t.fiber && (
                      <div className="font-mono-code mt-1 text-[11px] text-[#92a099]">
                        Fiber Hold: {t.fiber.paymentHash.slice(0, 22)}… ({t.fiber.amountSUsd} sUSD)
                      </div>
                    )}
                    {t.lastError && (
                      <div className="mt-1 text-[11px] text-amber-300">
                        {zh ? "上次中断原因：" : "Last error: "}
                        {t.lastError}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void handleRelease(t.id)}
                      className="sr-btn-neon rounded-xl px-4 py-2 text-xs"
                    >
                      {busy === `release:${t.id}` ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {isHeldOnly
                          ? zh
                            ? "确认发货并释放美元汇款"
                            : "Confirm Dispatch & Release USD"
                          : zh
                            ? "恢复完成链上回执存证"
                            : "Resume & Anchor CKB Receipt"}
                      </span>
                    </button>
                    {isHeldOnly && (
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void handleCancel(t.id)}
                        className="sr-btn-ghost rounded-xl px-3 py-2 text-xs text-amber-200"
                      >
                        {busy === `cancel:${t.id}` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5" />
                        )}
                        <span>{zh ? "取消退回" : "Cancel"}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Incoming Customer Payments Table */}
      <section className="sr-panel-calm overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-5 py-4">
          <h2 className="font-display text-base font-medium text-[#f5f8f6]">
            {zh ? "非洲买方订单与回款跟踪" : "Incoming Buyer Payments"}
          </h2>
          <span className="font-mono-code text-xs text-[#92a099]">
            {trades.length} {zh ? "笔贸易记录" : "orders"}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs text-[#92a099]">
                <th className="px-5 py-3 font-medium">{zh ? "非洲买方" : "African Buyer"}</th>
                <th className="px-5 py-3 font-medium">{zh ? "货物与发票" : "Goods & Invoice"}</th>
                <th className="px-5 py-3 font-medium">{zh ? "美元货款" : "USD Value"}</th>
                <th className="px-5 py-3 font-medium">{zh ? "收款通道" : "USD Rail"}</th>
                <th className="px-5 py-3 font-medium">{zh ? "当前状态" : "Status"}</th>
                <th className="px-5 py-3 font-medium">{zh ? "单据与凭证" : "Docs & Proof"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {trades.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-xs text-[#92a099]">
                    {zh
                      ? "暂无非洲买方订单。请在商户端 (/merchant/pay-supplier) 发起一笔采购付款或托管锁定。"
                      : "No buyer orders yet. Create or lock an order in the Merchant Portal (/merchant/pay-supplier) to see it stream here."}
                  </td>
                </tr>
              ) : (
                trades.map((t) => (
                  <tr key={t.id} className="hover:bg-white/[0.02]">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-[#f5f8f6]">{t.importerName}</div>
                      <div className="font-mono-code text-[11px] text-[#92a099]">
                        {new Date(t.createdAt).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="text-[#f5f8f6]">{t.invoice.items[0]?.description}</div>
                      <div className="font-mono-code text-[11px] text-[#92a099]">
                        {t.invoice.invoiceNumber} · HS {t.invoice.items[0]?.hsCode}
                      </div>
                    </td>
                    <td className="font-mono-code px-5 py-3.5 font-semibold text-[#2bff6e]">
                      ${(t.usdCents / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                    <td className="font-mono-code px-5 py-3.5 text-xs text-[#b4c0b9]">
                      <div>{t.bankRail}</div>
                      <div className="text-[11px] text-[#92a099]">
                        SAFE {t.customsExportCode ?? "1039"}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <span
                        className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 font-mono-code text-[11px] font-semibold ${
                          t.stage === "CKB_RECEIPT_ANCHORED"
                            ? "border-[#39ff14]/40 bg-[#39ff14]/12 text-[#39ff14]"
                            : t.stage === "FIBER_HOLD_LOCKED"
                              ? "border-sky-400/40 bg-sky-400/10 text-sky-300"
                              : t.stage === "CANCELLED_REFUNDED"
                                ? "border-amber-400/40 bg-amber-400/10 text-amber-300"
                                : "border-white/15 bg-white/5 text-[#b4c0b9]"
                        }`}
                      >
                        {stageLabel(t.stage)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <div className="flex items-center gap-3 text-xs">
                        <button
                          type="button"
                          onClick={() => downloadCommercialInvoice(t)}
                          className="inline-flex items-center gap-1 whitespace-nowrap text-[#b4c0b9] hover:text-white"
                        >
                          <Download className="h-3.5 w-3.5 shrink-0" />
                          <span>{zh ? "商业发票" : "Invoice"}</span>
                        </button>
                        {t.ckbReceipt && (
                          <a
                            href={t.ckbReceipt.explorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 whitespace-nowrap text-[#2bff6e] hover:underline"
                          >
                            <span>{zh ? "链上回执" : "CKB Proof"}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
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
    </div>
  );
}
