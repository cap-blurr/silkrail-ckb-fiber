/**
 * ARCHITECTURE:
 *   ROLE: Merchant Pay-Supplier flow (/merchant/pay-supplier) pairing GLM-5.3-Flash proforma parsing with Kenya M-Pesa -> Fiber Hold Escrow -> Hong Kong/China USD settlement & 145B CKB receipts.
 *   CALLED BY: Next.js App Router at /merchant/pay-supplier inside merchant/layout.tsx.
 *   CALLS: apps/web/src/lib/api.ts (parseProforma, createTrade, triggerOnrampWebhook, cancelHold), downloadCommercialInvoice, SilkRailContext.
 *   ASSETS & STATE: Supports locking Fiber Hold escrow for exporter release (/exporter), instant E2E settlement, earmarked loan disbursement, and zero-gas atomic bank-failure refund proofs.
 *   SECURITY INVARIANT: Locked to KE_MPESA corridor; enforces checkoutRouteIssue liquidity guard before initiating multi-hop Fiber Hold settlement.
 */

"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Download,
  ExternalLink,
  ImagePlus,
  Loader2,
  Lock,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import {
  checkoutRouteIssue,
  type BankRail,
  type CustomsExportCode,
  type ProformaExtractionResult,
  type TradeOrder,
} from "@silkrail/shared";
import { useSilkRail } from "../../../context/SilkRailContext";
import { api } from "../../../lib/api";
import { downloadCommercialInvoice } from "../../../lib/invoice-download";

const SAMPLE_HK_PROFORMA =
  "供应商/Supplier: Huaqiangbei Mobile HK Ltd\n20台 iPhone 16 Pro Max 256GB 港版/HK Dual-SIM (Factory Sealed) FOB 深圳\nTotal: USD 16,800\nPayout: XTransfer USD · Account: XT-USD-880291402 · SWIFT: DHBKHKHHXXX";

const SAMPLE_MAINLAND_PROFORMA =
  "供应商/Supplier: Shenzhen BYD Solar OEM Co., Ltd\n30套 5kW Hybrid Solar Inverter (LiFePO4 Ready) FOB 深圳 0110 General Trade\nTotal: US$ 19,500\nPayout: Mainland Corporate USD 外汇账户 SWIFT OUR · Account: CN-FX-44201001040088192 · SWIFT: BKCHCNBJ45A";

function completedStageIndex(trade: TradeOrder): number {
  switch (trade.stage) {
    case "FIAT_COLLECTED_USDC_SETTLED":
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

export default function MerchantPaySupplierPage() {
  const { lang, sessions, health, trades, liveBonds, refreshAll } = useSilkRail();
  const zh = lang === "zh";

  const [proformaText, setProformaText] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState<string | undefined>(undefined);
  const [pdfDataUrl, setPdfDataUrl] = useState<string | undefined>(undefined);
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [extraction, setExtraction] = useState<ProformaExtractionResult | null>(null);

  const [importerName, setImporterName] = useState(
    sessions.merchant?.companyName || "Luthuli Tech Hub Ltd",
  );
  const [importerTaxId, setImporterTaxId] = useState(sessions.merchant?.taxId || "P051948271K");
  const [supplierName, setSupplierName] = useState("Huaqiangbei Mobile HK Ltd");
  const [itemDescription, setItemDescription] = useState("iPhone 16 Pro Max 256GB (Factory Sealed)");
  const [quantity, setQuantity] = useState(15);
  const [usdAmount, setUsdAmount] = useState(12500);
  const [hsCodeOverride, setHsCodeOverride] = useState("");
  const [incoterms, setIncoterms] = useState<
    "FOB Shenzhen" | "CIF Mombasa" | "CIF Lagos" | "EXW Hong Kong"
  >("FOB Shenzhen");
  const [customsExportCode, setCustomsExportCode] = useState<CustomsExportCode | undefined>(
    undefined,
  );
  const [bankRail, setBankRail] = useState<BankRail>("HK_CHATS");
  const [beneficiaryAccount, setBeneficiaryAccount] = useState("XT-USD-880291402");
  const [beneficiarySwift, setBeneficiarySwift] = useState("DHBKHKHHXXX");
  const [fundedByBondId, setFundedByBondId] = useState("");

  const [selectedTradeId, setSelectedTradeId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const defaultKenyaTrade =
    trades.find((t) => (t.corridor ?? "KE_MPESA") === "KE_MPESA") ?? trades[0] ?? null;
  const activeTrade =
    (selectedTradeId ? trades.find((t) => t.id === selectedTradeId) : null) ?? defaultKenyaTrade;
  const earmarkedBonds = liveBonds.filter((b) => (b.earmarkedSupplierCreditUsdCents ?? 0) > 0);
  const routeIssue =
    health && activeTrade
      ? checkoutRouteIssue(health.cluster.nodes, activeTrade.fiberScaleSUsd)
      : null;

  // Clear stale bond selection if its earmarked credit drops to $0 after settlement
  useEffect(() => {
    if (fundedByBondId && !earmarkedBonds.some((b) => b.id === fundedByBondId)) {
      setFundedByBondId("");
    }
  }, [fundedByBondId, earmarkedBonds]);

  function handleBankRailChange(nextRail: BankRail) {
    setBankRail(nextRail);
    if (nextRail === "CN_SWIFT_OUR") {
      setCustomsExportCode("0110");
      if (beneficiaryAccount === "XT-USD-880291402") {
        setBeneficiaryAccount("CN-FX-44201001040088192");
      }
      if (beneficiarySwift === "DHBKHKHHXXX") {
        setBeneficiarySwift("BKCHCNBJ45A");
      }
    } else {
      setCustomsExportCode("1039");
      if (beneficiaryAccount === "CN-FX-44201001040088192") {
        setBeneficiaryAccount("XT-USD-880291402");
      }
      if (beneficiarySwift === "BKCHCNBJ45A") {
        setBeneficiarySwift("DHBKHKHHXXX");
      }
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError("Attachment exceeds 5 MB limit. Please upload a smaller PDF, invoice image, or .txt file.");
      return;
    }
    setError(null);
    setAttachmentName(file.name);
    if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
      const reader = new FileReader();
      reader.onload = () => {
        setImageDataUrl(undefined);
        setPdfDataUrl(String(reader.result));
      };
      reader.readAsDataURL(file);
      return;
    }
    if (file.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = () => {
        setPdfDataUrl(undefined);
        setImageDataUrl(String(reader.result));
      };
      reader.readAsDataURL(file);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "")
        .replace(/[^\x20-\x7E\u4e00-\u9fff\n]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 1200);
      setImageDataUrl(undefined);
      setPdfDataUrl(undefined);
      if (text.length > 10) setProformaText(text);
    };
    reader.readAsText(file);
  }

  async function handleExtract(overrideText?: string, clearAttachment = false) {
    setError(null);
    setBusy("extract");
    try {
      const hasAttachment = !clearAttachment && Boolean(imageDataUrl || pdfDataUrl);
      const textToSend =
        overrideText ?? (proformaText.trim() || (hasAttachment ? "" : SAMPLE_HK_PROFORMA));
      if (!proformaText.trim() && !hasAttachment) setProformaText(textToSend);
      const { extraction: res } = await api.parseProforma({
        proformaText: textToSend || undefined,
        imageDataUrl: clearAttachment ? undefined : imageDataUrl,
        pdfDataUrl: clearAttachment ? undefined : pdfDataUrl,
        corridor: "KE_MPESA",
      });
      setExtraction(res);
      setSupplierName(res.supplierName);
      setItemDescription(res.itemDescription);
      setQuantity(res.quantity);
      setUsdAmount(Number((res.usdCents / 100).toFixed(2)));
      setHsCodeOverride(res.hsCode);
      setIncoterms(res.incoterms);
      setCustomsExportCode(res.customsExportCode);
      setBankRail(res.bankRail);
      if (res.beneficiaryAccount) setBeneficiaryAccount(res.beneficiaryAccount);
      if (res.beneficiarySwift) setBeneficiarySwift(res.beneficiarySwift);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleCreateQuote(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!Number.isFinite(usdAmount) || usdAmount < 10) {
      setError("Order total must be at least $10.00 USD.");
      return;
    }
    if (!Number.isFinite(quantity) || quantity < 1) {
      setError("Quantity must be at least 1.");
      return;
    }
    setBusy("quote");
    try {
      const { trade } = await api.createTrade({
        corridor: "KE_MPESA",
        importerName,
        importerTaxId,
        supplierName,
        itemDescription,
        quantity: Math.round(quantity),
        usdAmount,
        hsCodeOverride: hsCodeOverride || undefined,
        incoterms,
        bankRail,
        customsExportCode,
        beneficiaryAccount: beneficiaryAccount || undefined,
        beneficiarySwift: beneficiarySwift || undefined,
        fundedByBondId: fundedByBondId || undefined,
      });
      setSelectedTradeId(trade.id);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleSettle(
    tradeId: string,
    opts: { holdOnly?: boolean; simulateBankFailure?: boolean } = {},
  ) {
    setError(null);
    setBusy(opts.simulateBankFailure ? "fail" : opts.holdOnly ? "hold" : "settle");
    try {
      const { trade } = await api.triggerOnrampWebhook(tradeId, opts);
      setSelectedTradeId(trade.id);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleCancelHold(tradeId: string) {
    setError(null);
    setBusy("cancel");
    try {
      const { trade } = await api.cancelHold(tradeId);
      setSelectedTradeId(trade.id);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  const isQuoted =
    activeTrade?.stage === "ONRAMP_QUOTED" || activeTrade?.stage === "QADI_QUOTED";
  const stageIdx = activeTrade ? completedStageIndex(activeTrade) : -1;

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono-code text-xs text-[#2bff6e]">
          {zh ? "肯尼亚 M-PESA → 香港 / 中国合规美元直结" : "KES M-PESA → CLEAN HK / CHINA USD WIRE"}
        </p>
        <h1 className="font-display mt-1 text-2xl font-medium text-[#f5f8f6]">
          {zh ? "向中国供应商发起美元结算" : "Pay Chinese Factory in Clean USD"}
        </h1>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: AI Proforma Intake + Quote Form */}
        <section className="sr-panel rounded-2xl p-6 lg:col-span-7">
          {/* AI Proforma Intake */}
          <div className="border-b border-white/10 pb-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-sm font-medium text-[#f5f8f6]">
                <Sparkles className="h-4 w-4 text-[#39ff14]" />
                <span>{zh ? "AI 智能解析形式发票 (GLM-5.3-Flash)" : "AI Proforma Auto-Fill (GLM-5.3-Flash)"}</span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setImageDataUrl(undefined);
                    setPdfDataUrl(undefined);
                    setAttachmentName(null);
                    setProformaText(SAMPLE_HK_PROFORMA);
                    void handleExtract(SAMPLE_HK_PROFORMA, true);
                  }}
                  className="text-[#2bff6e] hover:underline"
                >
                  HK CHATS Sample
                </button>
                <span className="text-white/20">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setImageDataUrl(undefined);
                    setPdfDataUrl(undefined);
                    setAttachmentName(null);
                    setProformaText(SAMPLE_MAINLAND_PROFORMA);
                    void handleExtract(SAMPLE_MAINLAND_PROFORMA, true);
                  }}
                  className="text-[#b4c0b9] hover:text-white hover:underline"
                >
                  SWIFT OUR Sample
                </button>
              </div>
            </div>

            <textarea
              rows={2}
              value={proformaText}
              onChange={(e) => setProformaText(e.target.value)}
              placeholder="Paste WeChat/WhatsApp proforma text (EN or 中文), or upload a PDF/image invoice…"
              className="sr-input mt-3 resize-none text-xs"
            />

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <label className="sr-btn-ghost cursor-pointer rounded-lg px-3 py-1.5 text-xs">
                <ImagePlus className="h-3.5 w-3.5 text-[#39ff14]" />
                <span>{attachmentName ?? "Attach Invoice PDF / Photo / TXT"}</span>
                <input
                  type="file"
                  accept="image/*,.pdf,application/pdf,.txt"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleExtract()}
                className="sr-btn-ghost rounded-lg px-3.5 py-1.5 text-xs font-semibold text-[#2bff6e]"
              >
                {busy === "extract" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>Extract &amp; Classify HS Code</span>
              </button>
            </div>

            {extraction && (
              <div className="mt-2.5 font-mono-code text-xs text-[#2bff6e]">
                Extracted HS {extraction.hsCode} · SAFE {extraction.customsExportCode} ·{" "}
                {extraction.bankRail} ({extraction.aiModel})
              </div>
            )}
          </div>

          {/* Supplier Quote Form */}
          <form onSubmit={handleCreateQuote} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-[#b4c0b9]">Chinese Factory / Exporter</label>
                <input
                  required
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  className="sr-input"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#b4c0b9]">USD Settlement Rail</label>
                <select
                  value={bankRail}
                  onChange={(e) => handleBankRailChange(e.target.value as BankRail)}
                  className="sr-input"
                >
                  <option value="HK_CHATS">HK CHATS (Hong Kong USD · SAFE 1039)</option>
                  <option value="XTRANSFER_USD">XTransfer USD (SAFE 1039)</option>
                  <option value="LIANLIAN_EXPORT">LianLian Export (SAFE 1039)</option>
                  <option value="CN_SWIFT_OUR">Mainland China SWIFT OUR (SAFE 0110)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#b4c0b9]">Goods Description</label>
              <input
                required
                value={itemDescription}
                onChange={(e) => setItemDescription(e.target.value)}
                className="sr-input"
              />
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-[#b4c0b9]">Order Total (USD)</label>
                <input
                  type="number"
                  required
                  min={10}
                  step="0.01"
                  value={Number.isFinite(usdAmount) ? usdAmount : ""}
                  onChange={(e) =>
                    setUsdAmount(e.target.value === "" ? Number.NaN : Number(e.target.value))
                  }
                  className="sr-input font-mono-code"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#b4c0b9]">Quantity</label>
                <input
                  type="number"
                  required
                  min={1}
                  step={1}
                  value={Number.isFinite(quantity) ? quantity : ""}
                  onChange={(e) =>
                    setQuantity(e.target.value === "" ? Number.NaN : Number(e.target.value))
                  }
                  className="sr-input font-mono-code"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#b4c0b9]">HS Code (auto if blank)</label>
                <input
                  value={hsCodeOverride}
                  onChange={(e) => setHsCodeOverride(e.target.value)}
                  placeholder="8517.13.00"
                  className="sr-input font-mono-code"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-[#b4c0b9]">Importer Name &amp; KRA PIN</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={importerName}
                    onChange={(e) => setImporterName(e.target.value)}
                    className="sr-input text-xs"
                  />
                  <input
                    value={importerTaxId}
                    onChange={(e) => setImporterTaxId(e.target.value)}
                    className="sr-input font-mono-code text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#b4c0b9]">Beneficiary Account &amp; SWIFT</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={beneficiaryAccount}
                    onChange={(e) => setBeneficiaryAccount(e.target.value)}
                    className="sr-input font-mono-code text-xs"
                  />
                  <input
                    value={beneficiarySwift}
                    onChange={(e) => setBeneficiarySwift(e.target.value)}
                    className="sr-input font-mono-code text-xs"
                  />
                </div>
              </div>
            </div>

            {earmarkedBonds.length > 0 && (
              <div>
                <label className="mb-1 block text-xs text-[#2bff6e]">
                  Fund with Earmarked Restocking Loan Credit (Optional)
                </label>
                <select
                  value={fundedByBondId}
                  onChange={(e) => setFundedByBondId(e.target.value)}
                  className="sr-input"
                >
                  <option value="">Pay directly via KES M-Pesa</option>
                  {earmarkedBonds.map((b) => (
                    <option key={b.id} value={b.id}>
                      Bond {b.id} — ${((b.earmarkedSupplierCreditUsdCents ?? 0) / 100).toLocaleString()} earmarked
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="submit"
              disabled={busy !== null}
              className="sr-btn-neon w-full rounded-xl px-5 py-3 text-sm"
            >
              {busy === "quote" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowUpRight className="h-4 w-4" />
              )}
              <span>Create KES M-Pesa Quote &amp; SAFE Invoice</span>
            </button>
          </form>
        </section>

        {/* Right: Active Settlement Execution & Live Status */}
        <section className="sr-panel-calm flex flex-col justify-between rounded-2xl p-6 lg:col-span-5">
          {!activeTrade ? (
            <div className="py-16 text-center text-xs text-[#92a099]">
              Create a supplier quote on the left to lock Fiber escrow or execute instant clean USD settlement.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-4">
                <div>
                  <div className="font-mono-code text-xs text-[#2bff6e]">
                    {activeTrade.invoice.invoiceNumber}
                  </div>
                  <h2 className="font-display mt-0.5 text-lg font-medium text-[#f5f8f6]">
                    {activeTrade.supplierName}
                  </h2>
                  <div className="font-mono-code mt-1 text-xs text-[#b4c0b9]">
                    {activeTrade.localCurrency ?? "KES"}{" "}
                    {(activeTrade.localAmount ?? activeTrade.kesAmount).toLocaleString()} → $
                    {(activeTrade.usdCents / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}{" "}
                    USD
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => downloadCommercialInvoice(activeTrade)}
                  className="sr-btn-ghost rounded-lg px-2.5 py-1.5 text-xs"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Invoice</span>
                </button>
              </div>

              {/* 4-Step Progress List */}
              <div className="space-y-2.5">
                {[
                  {
                    label:
                      activeTrade.corridor === "NG_BANK"
                        ? "NGN Bank Transfer Collected"
                        : "KES M-Pesa Collected",
                    desc:
                      activeTrade.corridor === "NG_BANK"
                        ? "Qadi NGN → Base USDC"
                        : "Fonbnk KES → Base USDC",
                  },
                  { label: "Fiber Hold Escrow Locked", desc: `Multi-hop ${activeTrade.fiberScaleSUsd} sUSD TLC` },
                  {
                    label:
                      activeTrade.bankRail === "CN_SWIFT_OUR"
                        ? "Mainland SWIFT OUR Wire"
                        : "Hong Kong USD Wire",
                    desc: `SAFE ${activeTrade.customsExportCode ?? "1039"} Three-Way Match`,
                  },
                  { label: "CKB 145B Receipt Anchored", desc: "Immutable on-chain audit proof" },
                ].map((step, i) => {
                  const done = stageIdx >= i;
                  return (
                    <div key={step.label} className="flex items-center gap-3 text-xs">
                      <CheckCircle2
                        className={`h-4 w-4 shrink-0 ${done ? "text-[#39ff14]" : "text-white/20"}`}
                      />
                      <div>
                        <div className={done ? "font-medium text-[#f5f8f6]" : "text-[#92a099]"}>
                          {step.label}
                        </div>
                        <div className="text-[11px] text-[#92a099]">{step.desc}</div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {routeIssue && isQuoted && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-400/10 p-3 text-xs text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{routeIssue}</span>
                </div>
              )}

              {/* Stage-Aware Action Controls */}
              {isQuoted && (
                <div className="space-y-2.5 border-t border-white/10 pt-4">
                  <button
                    type="button"
                    disabled={busy !== null || Boolean(routeIssue)}
                    onClick={() => void handleSettle(activeTrade.id, { holdOnly: false })}
                    className="sr-btn-neon w-full rounded-xl px-4 py-2.5 text-xs"
                  >
                    {busy === "settle" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    )}
                    <span>Pay M-Pesa &amp; Settle End-to-End</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy !== null || Boolean(routeIssue)}
                    onClick={() => void handleSettle(activeTrade.id, { holdOnly: true })}
                    className="sr-btn-ghost w-full rounded-xl px-4 py-2.5 text-xs"
                  >
                    {busy === "hold" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Lock className="h-3.5 w-3.5 text-[#39ff14]" />
                    )}
                    <span>Lock Escrow Only (Hand off to Exporter Portal)</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy !== null || Boolean(routeIssue)}
                    onClick={() => void handleSettle(activeTrade.id, { simulateBankFailure: true })}
                    className="w-full rounded-xl border border-amber-400/30 bg-amber-400/[0.06] px-4 py-2 text-xs font-medium text-amber-200 transition hover:bg-amber-400/12 disabled:opacity-50"
                  >
                    {busy === "fail" ? "Simulating…" : "Test Bank Rejection → 0-Gas Atomic Refund"}
                  </button>
                </div>
              )}

              {activeTrade.stage === "FIBER_HOLD_LOCKED" && (
                <div className="space-y-2.5 border-t border-white/10 pt-4 text-xs">
                  <div className="rounded-xl border border-[#39ff14]/35 bg-[#39ff14]/10 p-3 text-[#eafff0]">
                    Escrow is 100% locked on Fiber! The Chinese exporter can now confirm dispatch and release clean USD from the{" "}
                    <Link href="/exporter" className="font-semibold text-[#39ff14] underline">
                      Exporter Portal →
                    </Link>
                  </div>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void handleCancelHold(activeTrade.id)}
                    className="sr-btn-ghost w-full rounded-xl px-4 py-2.5 text-xs text-amber-200"
                  >
                    {busy === "cancel" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="h-3.5 w-3.5" />
                    )}
                    <span>Cancel Held Payment (0-Gas Atomic Refund)</span>
                  </button>
                </div>
              )}

              {activeTrade.stage === "CKB_RECEIPT_ANCHORED" && activeTrade.ckbReceipt && (
                <div className="border-t border-white/10 pt-4 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#2bff6e]">
                      Settled &amp; Anchored on CKB Testnet
                    </span>
                    <a
                      href={activeTrade.ckbReceipt.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#39ff14] hover:underline"
                    >
                      <span>View 145B Receipt</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  {activeTrade.chinaPayout?.chatsReference && (
                    <div className="font-mono-code mt-1.5 text-[11px] text-[#92a099]">
                      Bank Ref: {activeTrade.chinaPayout.chatsReference}
                    </div>
                  )}
                </div>
              )}

              {activeTrade.stage === "CANCELLED_REFUNDED" && (
                <div className="rounded-xl border border-amber-400/35 bg-amber-400/10 p-3 text-xs text-amber-200">
                  Hold Invoice cancelled — merchant funds atomically refunded with zero gas spent.
                </div>
              )}

              {(activeTrade.stage === "CHINA_PAYOUT_SETTLED" ||
                activeTrade.stage === "FIBER_PREIMAGE_REVEALED") && (
                <div className="rounded-xl border border-sky-400/35 bg-sky-400/10 p-3 text-xs text-sky-200">
                  Bank wire settled; final CKB 145B receipt anchoring was interrupted
                  {activeTrade.lastError ? ` (${activeTrade.lastError})` : ""}. Resume receipt anchoring from the{" "}
                  <Link href="/exporter" className="font-semibold text-[#39ff14] underline">
                    Exporter Portal →
                  </Link>
                </div>
              )}

              {activeTrade.stage === "FAILED" && (
                <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
                  Settlement failed before escrow lock
                  {activeTrade.lastError ? `: ${activeTrade.lastError}` : "."} Create a fresh quote on the left to retry.
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
