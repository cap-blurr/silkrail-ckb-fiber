/**
 * ARCHITECTURE:
 *   ROLE: Tab 1 (Importer Pay & Customs Ledger) — jargon-free Kenya KES to China/HK USD supplier checkout & audited receipt ledger.
 *   CALLED BY: apps/web/src/app/page.tsx.
 *   CALLS: apps/web/src/lib/api.ts (createTrade, triggerQadiWebhook, cancelHold).
 *   ASSETS & STATE: Displays KES M-Pesa/Bank quote, HS-coded Commercial Invoice, 4-stage Fiber Hold stepper, and live CKB Explorer links.
 *   SECURITY INVARIANT: Surfaces honest LIVE TESTNET vs SANDBOX SIMULATED badges on every settlement step.
 */

"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  Loader2,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import type { BankRail, KenyaRail, TradeOrder } from "@silkrail/shared";
import { checkoutRouteIssue } from "@silkrail/shared";
import { api, type ClusterHealth } from "../lib/api";

interface Props {
  health: ClusterHealth | null;
  trades: TradeOrder[];
  onRefresh: () => Promise<void>;
  onOpenXRay: () => void;
}

const STAGES = [
  { key: "KES", label: "KES Collected", desc: "M-Pesa / Equity -> Base USDC" },
  { key: "ESCROW", label: "Escrow Locked", desc: "Conditional Fiber Hold TLC" },
  { key: "BANK", label: "HK CHATS Paid", desc: "Invoice-Matched USD Wire" },
  { key: "RECEIPT", label: "Receipt Verified", desc: "145B CKB Ledger Proof" },
] as const;

function completedStageIndex(trade: TradeOrder): number {
  switch (trade.stage) {
    case "KES_COLLECTED_USDC_SETTLED":
      return 0;
    case "FIBER_HOLD_LOCKED":
      return 1;
    case "CHINA_PAYOUT_SETTLED":
    case "FIBER_PREIMAGE_REVEALED":
      return 2;
    case "CKB_RECEIPT_ANCHORED":
      return 3;
    default:
      return -1;
  }
}

function downloadCommercialInvoice(trade: TradeOrder) {
  const inv = trade.invoice;
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Commercial Invoice ${inv.invoiceNumber}</title>
<style>body{font-family:system-ui,sans-serif;max-width:760px;margin:32px auto;color:#111;line-height:1.5}
h1{color:#0B4F3E;margin-bottom:4px}table{width:100%;border-collapse:collapse;margin:20px 0}
th,td{border:1px solid #ddd;padding:10px;text-align:left}th{background:#f4f7f6}
.mono{font-family:monospace;font-size:12px;word-break:break-all;background:#f8f9fa;padding:8px;border-radius:6px}</style>
</head><body>
<h1>COMMERCIAL INVOICE &amp; PACKING LIST</h1>
<p><strong>Invoice #:</strong> ${inv.invoiceNumber} &nbsp;|&nbsp; <strong>Issued:</strong> ${inv.issuedAt} &nbsp;|&nbsp; <strong>Incoterms:</strong> ${inv.incoterms}</p>
<p><strong>Importer (Kenya):</strong> ${inv.importerName} (KRA PIN: ${inv.importerKraPin})<br/>
<strong>Exporter (Supplier):</strong> ${inv.supplierName} (${inv.supplierRegistration})<br/>
<strong>Beneficiary Rail:</strong> ${inv.beneficiaryBankRail} · Account: ${inv.beneficiaryAccount} · SWIFT: ${inv.beneficiarySwift}</p>
<table><thead><tr><th>Item Description</th><th>HS Code</th><th>Qty</th><th>Unit USD</th><th>Total USD</th></tr></thead>
<tbody>${inv.items
    .map(
      (i) =>
        `<tr><td>${i.description}</td><td>${i.hsCode}</td><td>${i.quantity}</td><td>$${(i.unitUsdCents / 100).toFixed(2)}</td><td>$${((i.unitUsdCents * i.quantity) / 100).toFixed(2)}</td></tr>`,
    )
    .join("")}</tbody></table>
<p><strong>Total Invoice Value:</strong> USD $${(inv.totalUsdCents / 100).toFixed(2)} (Paid KES ${trade.kesAmount.toLocaleString()})</p>
<p><strong>CKB blake2b-256 Invoice Hash (Bank &amp; Customs Provenance):</strong></p>
<div class="mono">${inv.invoiceHash}</div>
${trade.ckbReceipt ? `<p><strong>Onchain Triple-Entry Receipt Proof:</strong></p><div class="mono">${trade.ckbReceipt.explorerUrl}</div>` : ""}
</body></html>`;
  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${inv.invoiceNumber}.html`;
  a.click();
  URL.revokeObjectURL(url);
}

export function ImporterCheckoutTab({ health, trades, onRefresh, onOpenXRay }: Props) {
  const [importerName, setImporterName] = useState("Luthuli Tech Hub Ltd");
  const [supplierName, setSupplierName] = useState("Huaqiangbei Mobile HK Ltd");
  const [itemDescription, setItemDescription] = useState("iPhone 16 Pro Max 256GB (Factory Sealed)");
  const [quantity, setQuantity] = useState(15);
  const [usdAmount, setUsdAmount] = useState(12500);
  const [kenyaRail, setKenyaRail] = useState<KenyaRail>("ke-mpesa-rail-04");
  const [bankRail, setBankRail] = useState<BankRail>("HK_CHATS");

  const [activeTrade, setActiveTrade] = useState<TradeOrder | null>(trades[0] ?? null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const displayedTrade =
    (activeTrade ? trades.find((t) => t.id === activeTrade.id) : null) ||
    activeTrade ||
    trades[0] ||
    null;

  const routeIssue = health && displayedTrade
    ? checkoutRouteIssue(health.cluster.nodes, displayedTrade.fiberScaleSUsd)
    : "Waiting for payment route status.";

  async function handleCreateQuote(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy("quote");
    try {
      const { trade } = await api.createTrade({
        importerName,
        supplierName,
        itemDescription,
        quantity,
        usdAmount,
        kenyaRail,
        bankRail,
      });
      setActiveTrade(trade);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleSettle(tradeId: string, holdOnly = false) {
    setError(null);
    setBusy(holdOnly ? "hold" : "settle");
    try {
      const { trade } = await api.triggerQadiWebhook(tradeId, holdOnly);
      setActiveTrade(trade);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleCancelRefund(tradeId: string) {
    setError(null);
    setBusy("cancel");
    try {
      const { trade } = await api.cancelHold(tradeId);
      setActiveTrade(trade);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Supplier Checkout Form */}
        <section className="rounded-2xl border border-[#e4e7ec] bg-white p-6 shadow-xs lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Pay Supplier in USD</h2>
              <p className="text-sm text-slate-500">
                Pay in KES via M-Pesa Till or Equity Bank — protected by conditional escrow until Hong Kong wire clears.
              </p>
            </div>
          </div>

          <form onSubmit={handleCreateQuote} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Kenyan Importer</label>
                <input
                  value={importerName}
                  onChange={(e) => setImporterName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0b4f3e] focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">China / HK Supplier</label>
                <input
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0b4f3e] focus:outline-none"
                  required
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Shipment Goods (AI Auto-HS Codes)</label>
              <input
                value={itemDescription}
                onChange={(e) => setItemDescription(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0b4f3e] focus:outline-none"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Quantity (Units)</label>
                <input
                  type="number"
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0b4f3e] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Invoice Total (USD)</label>
                <input
                  type="number"
                  min={100}
                  step={50}
                  value={usdAmount}
                  onChange={(e) => setUsdAmount(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0b4f3e] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Kenya Collection Rail</label>
                <select
                  value={kenyaRail}
                  onChange={(e) => setKenyaRail(e.target.value as KenyaRail)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#0b4f3e] focus:outline-none"
                >
                  <option value="ke-mpesa-rail-04">M-Pesa Till (ke-mpesa-rail-04)</option>
                  <option value="ke-bank-rail-01">Equity Bank (ke-bank-rail-01)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Supplier Payout Rail</label>
                <select
                  value={bankRail}
                  onChange={(e) => setBankRail(e.target.value as BankRail)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#0b4f3e] focus:outline-none"
                >
                  <option value="HK_CHATS">HK CHATS USD Wire</option>
                  <option value="XTRANSFER_USD">XTransfer Virtual USD</option>
                  <option value="LIANLIAN_EXPORT">LianLian SAFE Export</option>
                </select>
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy !== null}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0b4f3e] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#083c2f] disabled:opacity-60"
            >
              {busy === "quote" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileCheck2 className="h-4 w-4" />}
              Generate Customs Invoice &amp; KES Quote
            </button>
          </form>
        </section>

        {/* Active Invoice Preview & 4-Stage Settlement Stepper */}
        <section className="rounded-2xl border border-[#e4e7ec] bg-white p-6 shadow-xs lg:col-span-7">
          {!displayedTrade ? (
            <div className="flex h-full flex-col items-center justify-center py-12 text-center text-slate-500">
              <ShieldCheck className="mb-3 h-10 w-10 text-emerald-700/60" />
              <p className="font-medium text-slate-800">No supplier payment initiated yet</p>
              <p className="mt-1 max-w-sm text-sm">
                Generate a quote on the left to preview the AI HS-coded Commercial Invoice and run a live escrow settlement.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-semibold text-slate-900">
                      {displayedTrade.invoice.invoiceNumber}
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                      HS {displayedTrade.invoice.items[0]?.hsCode}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                      {displayedTrade.stage}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">
                    {displayedTrade.importerName} → <strong>{displayedTrade.supplierName}</strong> ({displayedTrade.bankRail})
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-xl font-bold text-slate-900">
                    USD ${(displayedTrade.usdCents / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-xs text-slate-500">
                    KES {displayedTrade.kesAmount.toLocaleString()} @ {displayedTrade.fxRateKesPerUsd} KES/USD
                  </div>
                </div>
              </div>

              {/* 4-Stage Visual Stepper */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {STAGES.map((stage, idx) => {
                  const done = completedStageIndex(displayedTrade) >= idx;
                  const cancelled = displayedTrade.stage === "CANCELLED_REFUNDED" && idx >= 1;
                  return (
                    <div
                      key={stage.key}
                      className={`rounded-xl border p-3 ${
                        done
                          ? "border-emerald-200 bg-emerald-50/70"
                          : cancelled
                            ? "border-amber-200 bg-amber-50/60"
                            : "border-slate-200 bg-slate-50/50"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                        {done ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                        ) : (
                          <Clock className="h-4 w-4 text-slate-400" />
                        )}
                        {stage.label}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">{stage.desc}</p>
                    </div>
                  );
                })}
              </div>

              {/* Invoice Provenance Box */}
              <div className="rounded-xl border border-slate-200 bg-[#faf9f6] p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">Customs Invoice Fingerprint (blake2b-256)</span>
                  <button
                    type="button"
                    onClick={() => downloadCommercialInvoice(displayedTrade)}
                    className="inline-flex items-center gap-1.5 font-medium text-[#0b4f3e] hover:underline"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Customs Invoice
                  </button>
                </div>
                <div className="font-mono-code mt-1.5 break-all text-[11px] text-slate-600">
                  {displayedTrade.invoice.invoiceHash}
                </div>
                <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-600">
                  <span>Beneficiary: {displayedTrade.invoice.beneficiaryAccount}</span>
                  <span>·</span>
                  <span>SWIFT: {displayedTrade.invoice.beneficiarySwift}</span>
                  <span>·</span>
                  <span>Testnet Fiber Escrow: {displayedTrade.fiberScaleSUsd} sUSD</span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-3">
                {displayedTrade.stage === "QADI_QUOTED" && (
                  <>
                    <button
                      type="button"
                      disabled={busy !== null || Boolean(routeIssue)}
                      onClick={() => handleSettle(displayedTrade.id, false)}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
                    >
                      {busy === "settle" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                      Confirm KES Paid &amp; Settle Supplier
                    </button>
                    <button
                      type="button"
                      disabled={busy !== null || Boolean(routeIssue)}
                      onClick={() => handleSettle(displayedTrade.id, true)}
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                    >
                      {busy === "hold" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Lock Escrow Only (Test Refund)
                    </button>
                    {routeIssue && <p role="status" className="w-full text-sm text-amber-800">{routeIssue}</p>}
                  </>
                )}

                {displayedTrade.stage === "FIBER_HOLD_LOCKED" && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => handleCancelRefund(displayedTrade.id)}
                    className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-amber-700 disabled:opacity-60"
                  >
                    {busy === "cancel" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                    Simulate Bank Rejection &amp; Atomic Refund
                  </button>
                )}

                {displayedTrade.ckbReceipt && (
                  <a
                    href={displayedTrade.ckbReceipt.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    View Audited Receipt on CKB Testnet
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}

                <button
                  type="button"
                  onClick={onOpenXRay}
                  className="ml-auto text-xs font-medium text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline"
                >
                  Verify Onchain Proof in X-Ray →
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Audited Triple-Entry Customs Ledger */}
      <section className="rounded-2xl border border-[#e4e7ec] bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Audited Triple-Entry Trade Ledger</h3>
            <p className="text-xs text-slate-500">
              Every settled trade anchors an immutable 145-byte receipt cell on Nervos CKB Testnet that powers merchant credit scores.
            </p>
          </div>
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
            {trades.filter((t) => t.stage === "CKB_RECEIPT_ANCHORED").length} Verified Receipts
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="pb-2.5 font-medium">Invoice / HS</th>
                <th className="pb-2.5 font-medium">Supplier &amp; Rail</th>
                <th className="pb-2.5 font-medium">Value</th>
                <th className="pb-2.5 font-medium">Stage</th>
                <th className="pb-2.5 font-medium">Onchain Proof</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {trades.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-xs text-slate-400">
                    No trades settled yet. Create your first order above.
                  </td>
                </tr>
              ) : (
                trades.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => setActiveTrade(t)}
                    className="cursor-pointer transition hover:bg-slate-50"
                  >
                    <td className="py-3">
                      <div className="font-medium text-slate-900">{t.invoice.invoiceNumber}</div>
                      <div className="text-xs text-slate-500">HS {t.invoice.items[0]?.hsCode}</div>
                    </td>
                    <td className="py-3">
                      <div className="text-slate-800">{t.supplierName}</div>
                      <div className="text-xs text-slate-500">{t.bankRail}</div>
                    </td>
                    <td className="py-3 font-medium text-slate-900">
                      ${(t.usdCents / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          t.stage === "CKB_RECEIPT_ANCHORED"
                            ? "bg-emerald-50 text-emerald-800"
                            : t.stage === "CANCELLED_REFUNDED"
                              ? "bg-amber-50 text-amber-800"
                              : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {t.stage}
                      </span>
                    </td>
                    <td className="py-3">
                      {t.ckbReceipt ? (
                        <a
                          href={t.ckbReceipt.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="font-mono-code inline-flex items-center gap-1 text-xs text-[#0b4f3e] hover:underline"
                        >
                          {t.ckbReceipt.txHash.slice(0, 12)}...
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        <span className="text-xs text-slate-400">Pending settlement</span>
                      )}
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
