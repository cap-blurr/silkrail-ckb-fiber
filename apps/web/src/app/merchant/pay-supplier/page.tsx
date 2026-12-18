/**
 * ARCHITECTURE:
 *   ROLE: Minimalist AI-First Merchant Pay-Supplier flow (/merchant/pay-supplier): attach supplier invoice -> OpenRouter GLM 5.3 Flash auto-fills all details -> choose Wallet sUSD / Loan / Hybrid -> settle with animated success & failure flows (zero manual rail selection).
 *   CALLED BY: Next.js App Router at /merchant/pay-supplier inside merchant/layout.tsx.
 *   CALLS: apps/web/src/lib/api.ts (parseProforma, createTrade, triggerOnrampWebhook, cancelHold), downloadCommercialInvoice, SilkRailContext.
 *   ASSETS & STATE: Eliminates complex form bloat & rail dropdown; executes live Fiber Hold Escrow + Airwallex HK/CN USD payout + 145B CKB receipt anchoring.
 *   SECURITY INVARIANT: SilkRail automatically selects optimal settlement rail; supports zero-gas atomic Fiber refund on bank failure.
 */

"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Download,
  ExternalLink,
  FileUp,
  Layers,
  Loader2,
  Lock,
  RotateCcw,
  Sparkles,
  Wallet,
} from "lucide-react";
import {
  type ProformaExtractionResult,
  type SupplierFundingMode,
  type TradeOrder,
} from "@silkrail/shared";
import { useSilkRail } from "../../../context/SilkRailContext";
import { api } from "../../../lib/api";
import { downloadCommercialInvoice } from "../../../lib/invoice-download";

const SAMPLE_PROFORMA_TEXT =
  "供应商/Supplier: Huaqiangbei Mobile HK Ltd\n15台 iPhone 16 Pro Max 256GB 港版 (Factory Sealed) FOB 深圳\nTotal: USD 12,500\nAccount: XT-USD-880291402 · SWIFT: DHBKHKHHXXX";

export default function MerchantPaySupplierPage() {
  const { lang, sessions, credit, health, liveBonds, refreshAll } = useSilkRail();
  const zh = lang === "zh";

  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [extraction, setExtraction] = useState<ProformaExtractionResult | null>(null);
  const [fundingMode, setFundingMode] = useState<SupplierFundingMode>("WALLET_ONLY");
  const [hybridWalletPct, setHybridWalletPct] = useState(50);

  const [settledTrade, setSettledTrade] = useState<TradeOrder | null>(null);
  const [failedState, setFailedState] = useState<{ reason: string; refunded?: boolean } | null>(null);
  const [busy, setBusy] = useState<"extract" | "pay" | "hold" | "fail" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const merchantNode = health?.cluster.nodes.find((n) => n.role === "merchant");
  const maxLoanUsd = credit ? Math.floor(credit.maxBondCapUsdCents / 100) : 0;
  const earmarkedBond = liveBonds.find((b) => (b.earmarkedSupplierCreditUsdCents ?? 0) > 0);

  const orderTotalUsd = extraction ? extraction.usdCents / 100 : 0;
  const hybridSplit = useMemo(() => {
    const walletUsd = Number(((orderTotalUsd * hybridWalletPct) / 100).toFixed(2));
    const loanUsd = Number(Math.max(0, orderTotalUsd - walletUsd).toFixed(2));
    return { walletUsd, loanUsd };
  }, [orderTotalUsd, hybridWalletPct]);

  async function runExtraction(payload: {
    proformaText?: string;
    imageDataUrl?: string;
    pdfDataUrl?: string;
  }) {
    setError(null);
    setSettledTrade(null);
    setFailedState(null);
    setBusy("extract");
    try {
      const { extraction: res } = await api.parseProforma({
        ...payload,
        corridor: "KE_MPESA",
      });
      setExtraction(res);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError("File exceeds 5 MB limit.");
      return;
    }
    setAttachmentName(file.name);
    if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
      const reader = new FileReader();
      reader.onload = () => void runExtraction({ pdfDataUrl: String(reader.result) });
      reader.readAsDataURL(file);
      return;
    }
    if (file.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = () => void runExtraction({ imageDataUrl: String(reader.result) });
      reader.readAsDataURL(file);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => void runExtraction({ proformaText: String(reader.result || "").slice(0, 1800) });
    reader.readAsText(file);
  }

  async function handleExecutePayment(opts: { holdOnly?: boolean; simulateBankFailure?: boolean } = {}) {
    if (!extraction) return;
    setError(null);
    setSettledTrade(null);
    setFailedState(null);

    const neededLoan =
      fundingMode === "LOAN_ONLY"
        ? orderTotalUsd
        : fundingMode === "HYBRID"
          ? hybridSplit.loanUsd
          : 0;
    if (neededLoan > 0 && maxLoanUsd > 0 && neededLoan > maxLoanUsd) {
      setFailedState({
        reason: `Requested loan portion ($${neededLoan.toLocaleString()}) exceeds your approved credit limit ($${maxLoanUsd.toLocaleString()}). Adjust the Hybrid slider or use sUSD Wallet.`,
      });
      return;
    }

    setBusy(opts.simulateBankFailure ? "fail" : opts.holdOnly ? "hold" : "pay");
    try {
      const { trade: created } = await api.createTrade({
        corridor: "KE_MPESA",
        importerName: sessions.merchant?.companyName || "Luthuli Tech Hub Ltd",
        importerTaxId: sessions.merchant?.taxId || "P051948271K",
        supplierName: extraction.supplierName,
        itemDescription: extraction.itemDescription,
        quantity: extraction.quantity,
        usdAmount: orderTotalUsd,
        hsCodeOverride: extraction.hsCode,
        incoterms: extraction.incoterms,
        beneficiaryAccount: extraction.beneficiaryAccount,
        beneficiarySwift: extraction.beneficiarySwift,
        fundingMode,
        walletAmountUsd: fundingMode === "HYBRID" ? hybridSplit.walletUsd : fundingMode === "WALLET_ONLY" ? orderTotalUsd : 0,
        loanAmountUsd: neededLoan,
        fundedByBondId: neededLoan > 0 && earmarkedBond ? earmarkedBond.id : undefined,
      });

      const res = await api.triggerOnrampWebhook(created.id, opts);
      if (res.refunded || res.trade.stage === "CANCELLED_REFUNDED" || res.trade.stage === "FAILED") {
        setFailedState({
          reason:
            res.reason ||
            res.trade.chinaPayout?.failureReason ||
            res.trade.lastError ||
            "Supplier bank rejected the wire. Fiber escrow was atomically cancelled with zero gas spent.",
          refunded: true,
        });
      } else {
        setSettledTrade(res.trade);
      }
      await refreshAll();
    } catch (err) {
      setFailedState({
        reason: err instanceof Error ? err.message : String(err),
        refunded: false,
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <p className="font-mono-code text-xs uppercase tracking-wider text-[#2bff6e]">
          {zh ? "AI 自动解析发票 · 一键支付中国工厂" : "AI-POWERED SUPPLIER SETTLEMENT"}
        </p>
        <h1 className="font-display mt-1 text-2xl font-medium text-[#f5f8f6] sm:text-3xl">
          {zh ? "支付供应商" : "Pay Supplier"}
        </h1>
        <p className="mt-1 text-xs text-[#92a099]">
          Attach your supplier invoice — SilkRail AI extracts all details and automatically routes clean USD settlement.
        </p>
      </div>

      {/* Step 1: Drop / Attach Supplier Invoice */}
      <section className="sr-panel rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-sm font-medium text-[#f5f8f6]">
            <Sparkles className="h-4 w-4 text-[#39ff14]" />
            <span>1. Attach Supplier Invoice</span>
          </div>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => {
              setAttachmentName("Huaqiangbei_Proforma_Sample.txt");
              void runExtraction({ proformaText: SAMPLE_PROFORMA_TEXT });
            }}
            className="font-mono-code text-xs text-[#2bff6e] hover:underline"
          >
            Load sample invoice
          </button>
        </div>

        <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[#39ff14]/40 bg-black/40 px-6 py-8 text-center transition hover:border-[#39ff14] hover:bg-[#39ff14]/[0.04]">
          {busy === "extract" ? (
            <>
              <Loader2 className="h-7 w-7 animate-spin text-[#39ff14]" />
              <div className="mt-2.5 text-sm font-medium text-[#f5f8f6]">
                Reading invoice with GLM 5.3 Flash…
              </div>
              <div className="mt-1 text-xs text-[#92a099]">
                Extracting supplier, USD amount, HS code &amp; bank details
              </div>
            </>
          ) : (
            <>
              <FileUp className="h-7 w-7 text-[#39ff14]" />
              <div className="mt-2.5 text-sm font-medium text-[#f5f8f6]">
                {attachmentName ? `Attached: ${attachmentName}` : "Drop PDF, Photo, or Invoice File"}
              </div>
              <div className="mt-1 text-xs text-[#92a099]">
                Supports English &amp; Chinese (中文) proforma invoices up to 5 MB
              </div>
            </>
          )}
          <input
            type="file"
            accept="image/*,.pdf,application/pdf,.txt"
            onChange={handleFileUpload}
            className="hidden"
          />
        </label>

        {error && (
          <div className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
            {error}
          </div>
        )}

        {/* AI Auto-Filled Summary Card (Zero Manual Form Bloat & Zero Rail Selector!) */}
        {extraction && (
          <div className="mt-5 rounded-xl border border-white/10 bg-black/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3">
              <div>
                <div className="text-xs text-[#92a099]">Supplier</div>
                <div className="text-base font-medium text-[#f5f8f6]">{extraction.supplierName}</div>
              </div>
              <div className="text-right">
                <div className="text-xs text-[#92a099]">Invoice Total</div>
                <div className="font-mono-code text-xl font-semibold text-[#39ff14]">
                  ${orderTotalUsd.toLocaleString(undefined, { minimumFractionDigits: 2 })} USD
                </div>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
              <div>
                <div className="text-[#92a099]">Goods</div>
                <div className="mt-0.5 truncate text-[#f5f8f6]">
                  {extraction.quantity}× {extraction.itemDescription}
                </div>
              </div>
              <div>
                <div className="text-[#92a099]">HS Code · SAFE</div>
                <div className="font-mono-code mt-0.5 text-[#f5f8f6]">
                  {extraction.hsCode} · {extraction.customsExportCode}
                </div>
              </div>
              <div>
                <div className="text-[#92a099]">Beneficiary Account</div>
                <div className="font-mono-code mt-0.5 truncate text-[#f5f8f6]">
                  {extraction.beneficiaryAccount ?? "Auto-matched"} ({extraction.beneficiarySwift ?? "SWIFT"})
                </div>
              </div>
            </div>
            <div className="mt-3 text-[11px] text-[#92a099]">
              Auto-filled by <span className="font-mono-code text-[#2bff6e]">{extraction.aiModel}</span> · Settlement routing handled automatically by SilkRail.
            </div>
          </div>
        )}
      </section>

      {/* Step 2: Payment Source Selection (Wallet / Loan / Hybrid) */}
      {extraction && !settledTrade && (
        <section className="sr-panel-calm rounded-2xl p-6">
          <div className="text-sm font-medium text-[#f5f8f6]">2. How would you like to pay?</div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              {
                id: "WALLET_ONLY" as const,
                title: "sUSD Wallet",
                sub: `${merchantNode?.totalLocalBalance ?? "0.00"} sUSD live`,
                icon: Wallet,
              },
              {
                id: "LOAN_ONLY" as const,
                title: "Request Loan",
                sub: `Limit: $${maxLoanUsd.toLocaleString()}`,
                icon: Banknote,
              },
              {
                id: "HYBRID" as const,
                title: "Hybrid Split",
                sub: "Wallet + Loan mix",
                icon: Layers,
              },
            ].map((opt) => {
              const Icon = opt.icon;
              const active = fundingMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFundingMode(opt.id)}
                  className={`rounded-xl border p-4 text-left transition ${
                    active
                      ? "border-[#39ff14] bg-[#39ff14]/10"
                      : "border-white/10 bg-black/40 hover:border-white/25"
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? "text-[#39ff14]" : "text-[#92a099]"}`} />
                  <div className="mt-2 text-sm font-medium text-[#f5f8f6]">{opt.title}</div>
                  <div className="font-mono-code mt-0.5 text-[11px] text-[#92a099]">{opt.sub}</div>
                </button>
              );
            })}
          </div>

          {fundingMode === "HYBRID" && (
            <div className="mt-4 rounded-xl border border-white/10 bg-black/40 p-4">
              <div className="mb-2 flex justify-between text-xs">
                <span className="text-[#2bff6e]">
                  Wallet Cash: ${hybridSplit.walletUsd.toLocaleString()} ({hybridWalletPct}%)
                </span>
                <span className="text-[#f5f8f6]">
                  Loan Draw: ${hybridSplit.loanUsd.toLocaleString()} ({100 - hybridWalletPct}%)
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={90}
                step={5}
                value={hybridWalletPct}
                onChange={(e) => setHybridWalletPct(Number(e.target.value))}
                className="h-2 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-[#39ff14]"
              />
            </div>
          )}

          {/* Action Buttons */}
          <div className="mt-5 space-y-2.5">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleExecutePayment({ holdOnly: false })}
              className="sr-btn-neon w-full rounded-xl px-5 py-3.5 text-sm font-semibold"
            >
              {busy === "pay" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowUpRight className="h-4 w-4" />
              )}
              <span>
                {busy === "pay"
                  ? "Settling via Fiber Escrow & Clean USD Wire…"
                  : `Pay $${orderTotalUsd.toLocaleString(undefined, { minimumFractionDigits: 2 })} Now`}
              </span>
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleExecutePayment({ holdOnly: true })}
                className="inline-flex items-center gap-1.5 text-[#b4c0b9] hover:text-[#39ff14]"
              >
                {busy === "hold" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lock className="h-3.5 w-3.5 text-[#39ff14]" />}
                <span>Lock Escrow Only (Exporter releases upon shipping)</span>
              </button>

              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleExecutePayment({ simulateBankFailure: true })}
                className="text-amber-300/80 hover:text-amber-200 hover:underline"
              >
                {busy === "fail" ? "Testing…" : "Test failed wire"}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Animated Success Card */}
      {settledTrade && (
        <section className="relative overflow-hidden rounded-2xl border border-[#39ff14]/50 bg-[#39ff14]/[0.07] p-7 text-center">
          <div className="relative mx-auto flex h-16 w-16 items-center justify-center">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#39ff14]/30" />
            <span className="relative grid h-14 w-14 place-items-center rounded-full border border-[#39ff14] bg-[#041406] text-[#39ff14]">
              <CheckCircle2 className="h-7 w-7" />
            </span>
          </div>

          <h2 className="font-display mt-4 text-xl font-semibold text-[#f5f8f6]">
            {settledTrade.stage === "FIBER_HOLD_LOCKED"
              ? "Escrow Locked on Fiber Network"
              : "Supplier Paid & CKB Receipt Anchored"}
          </h2>
          <p className="mt-1.5 text-sm text-[#b4c0b9]">
            ${(settledTrade.usdCents / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })} USD to{" "}
            <span className="text-[#f5f8f6]">{settledTrade.supplierName}</span>
            {settledTrade.chinaPayout?.chatsReference ? ` · Ref ${settledTrade.chinaPayout.chatsReference}` : ""}
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => downloadCommercialInvoice(settledTrade)}
              className="sr-btn-ghost rounded-xl px-4 py-2"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download Invoice</span>
            </button>
            {settledTrade.ckbReceipt && (
              <a
                href={settledTrade.ckbReceipt.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="sr-btn-neon rounded-xl px-4 py-2"
              >
                <span>View 145B CKB Receipt</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            {settledTrade.stage === "FIBER_HOLD_LOCKED" && (
              <Link href="/exporter" className="sr-btn-neon rounded-xl px-4 py-2">
                <span>Open Exporter Portal →</span>
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                setSettledTrade(null);
                setExtraction(null);
                setAttachmentName(null);
              }}
              className="sr-btn-ghost rounded-xl px-4 py-2"
            >
              Pay Another Supplier
            </button>
          </div>
        </section>
      )}

      {/* Failure Flow Card */}
      {failedState && (
        <section className="rounded-2xl border border-red-500/45 bg-red-950/25 p-6">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-red-400/40 bg-red-500/15 text-red-400">
              <AlertCircle className="h-5 w-5" />
            </span>
            <div className="flex-1">
              <h2 className="font-display text-base font-semibold text-red-200">
                {failedState.refunded ? "Supplier Wire Rejected — Funds Atomically Refunded" : "Payment Could Not Complete"}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-red-200/85">{failedState.reason}</p>
              {failedState.refunded && (
                <p className="mt-2 font-mono-code text-[11px] text-[#2bff6e]">
                  Zero-gas Fiber Hold Invoice cancelled · 100% returned to your sUSD wallet.
                </p>
              )}
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => setFailedState(null)}
                  className="sr-btn-ghost rounded-xl px-4 py-2 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Try Again</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
