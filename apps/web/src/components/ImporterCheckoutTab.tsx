/**
 * ARCHITECTURE:
 *   ROLE: Tab 1 (Loop 1 Merchant POS Checkout & Loop 2 HK->Mainland China Supplier Settlement) — full closed-loop fiat ingress, auto-bond split, GLM-5.3-Flash proforma intake, Rail A/B SAFE payout, and atomic refund testing.
 *   CALLED BY: apps/web/src/app/page.tsx.
 *   CALLS: apps/web/src/lib/api.ts (createCheckout, parseProforma, createTrade, triggerOnrampWebhook, cancelHold).
 *   ASSETS & STATE: Executes live hub->merchant Fiber sUSD POS checkouts with active-bond waterfall splits, plus multi-hop merchant->hub->hk-desk Hold Invoices anchored to 145B CKB receipts.
 *   SECURITY INVARIANT: Surfaces honest LIVE TESTNET vs SANDBOX SIMULATED/FALLBACK badges; hashes buyer phones server-side; proves zero-gas refund on bank compliance failure.
 */

"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  ImagePlus,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react";
import {
  checkoutRouteIssue,
  type BankRail,
  type MerchantBondRecord,
  type MerchantCheckoutEvent,
  type PaymentCorridor,
  type ProformaExtractionResult,
  type TradeOrder,
} from "@silkrail/shared";
import { api, type ClusterHealth } from "../lib/api";

interface Props {
  health: ClusterHealth | null;
  checkouts: MerchantCheckoutEvent[];
  trades: TradeOrder[];
  liveBonds: MerchantBondRecord[];
  onRefresh: () => Promise<void>;
  onOpenXRay: () => void;
}

const SAMPLE_RAIL_A_PROFORMA =
  "供应商/Supplier: Huaqiangbei Mobile HK Ltd\n20台 iPhone 16 Pro Max 256GB 港版/HK Dual-SIM (Factory Sealed) FOB 深圳\nTotal: USD 16,800\nPayout: XTransfer USD · Account: XT-USD-880291402 · SWIFT: DHBKHKHHXXX";

const SAMPLE_RAIL_B_PROFORMA =
  "供应商/Supplier: Shenzhen BYD Solar OEM Co., Ltd\n30套 5kW Hybrid Solar Inverter (LiFePO4 Ready) FOB 深圳 0110 General Trade\nTotal: US$ 19,500\nPayout: Mainland Corporate USD 外汇账户 SWIFT OUR · Account: CN-FX-44201001040088192 · SWIFT: BKCHCNBJ45A";

function getTradeCorridorMeta(trade: TradeOrder) {
  const corridor: PaymentCorridor = trade.corridor ?? "KE_MPESA";
  const localCurrency = trade.localCurrency ?? (corridor === "NG_BANK" ? "NGN" : "KES");
  const localAmount = trade.localAmount ?? trade.kesAmount;
  const fxRate = trade.fxRatePerUsd ?? trade.fxRateKesPerUsd;
  const provider = trade.onramp?.provider ?? (corridor === "NG_BANK" ? "QADI" : "FONBNK");
  const railLabel =
    corridor === "NG_BANK" ? "Qadi NGN Bank -> Base USDC" : "Fonbnk M-Pesa -> Base USDC";
  return { corridor, localCurrency, localAmount, fxRate, provider, railLabel };
}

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

function downloadCommercialInvoice(trade: TradeOrder) {
  const inv = trade.invoice;
  const meta = getTradeCorridorMeta(trade);
  const taxLabel = inv.importerTaxIdLabel ?? (meta.corridor === "NG_BANK" ? "FIRS TIN" : "KRA PIN");
  const countryLabel = meta.corridor === "NG_BANK" ? "Nigeria" : "Kenya";
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Commercial Invoice ${inv.invoiceNumber}</title>
<style>body{font-family:system-ui,sans-serif;max-width:760px;margin:32px auto;color:#111;line-height:1.5}
h1{color:#0B4F3E;margin-bottom:4px}table{width:100%;border-collapse:collapse;margin:20px 0}
th,td{border:1px solid #ddd;padding:10px;text-align:left}th{background:#f4f7f6}
.mono{font-family:monospace;font-size:12px;word-break:break-all;background:#f8f9fa;padding:8px;border-radius:6px}</style>
</head><body>
<h1>COMMERCIAL INVOICE &amp; PACKING LIST (SAFE ${inv.customsExportCode ?? "1039"})</h1>
<p><strong>Invoice #:</strong> ${inv.invoiceNumber} &nbsp;|&nbsp; <strong>Issued:</strong> ${inv.issuedAt} &nbsp;|&nbsp; <strong>Incoterms:</strong> ${inv.incoterms}</p>
<p><strong>Importer (${countryLabel}):</strong> ${inv.importerName} (${taxLabel}: ${inv.importerKraPin})<br/>
<strong>Exporter (Supplier):</strong> ${inv.supplierName} (${inv.supplierRegistration})<br/>
<strong>Beneficiary Rail:</strong> ${inv.beneficiaryBankRail} (${inv.wireFeeMode ?? "LOCAL_CHATS"}) · Account: ${inv.beneficiaryAccount} · SWIFT: ${inv.beneficiarySwift}<br/>
<strong>AI Classifier:</strong> ${inv.aiModel ?? inv.generatorMode} · <strong>On-Ramp:</strong> ${meta.provider} (${meta.localCurrency})</p>
<table><thead><tr><th>Item Description</th><th>HS Code</th><th>Qty</th><th>Unit USD</th><th>Total USD</th></tr></thead>
<tbody>${inv.items
    .map(
      (i) =>
        `<tr><td>${i.description}</td><td>${i.hsCode}</td><td>${i.quantity}</td><td>$${(i.unitUsdCents / 100).toFixed(2)}</td><td>$${((i.lineTotalUsdCents ?? i.unitUsdCents * i.quantity) / 100).toFixed(2)}</td></tr>`,
    )
    .join("")}</tbody></table>
<p><strong>Total Invoice Value:</strong> USD $${(inv.totalUsdCents / 100).toFixed(2)} (Paid ${meta.localCurrency} ${meta.localAmount.toLocaleString()} via ${meta.provider})</p>
<p><strong>CKB blake2b-256 Invoice Hash (Three-Way Match Provenance):</strong></p>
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

export function ImporterCheckoutTab({
  health,
  checkouts,
  trades,
  liveBonds,
  onRefresh,
  onOpenXRay,
}: Props) {
  // Loop 1: Merchant POS Checkout State
  const [posCorridor, setPosCorridor] = useState<PaymentCorridor>("KE_MPESA");
  const [posLocalAmount, setPosLocalAmount] = useState(155000);
  const [posSku, setPosSku] = useState("iPhone 16 Pro Max 256GB (Luthuli Ave Retail POS)");
  const [posPhone, setPosPhone] = useState("+254712345678");
  const [posSweepPct, setPosSweepPct] = useState(10);
  const [posEvmTxHash, setPosEvmTxHash] = useState("");
  const [latestCheckout, setLatestCheckout] = useState<MerchantCheckoutEvent | null>(
    checkouts[0] ?? null,
  );

  // Loop 2: Supplier Settlement State
  const [corridor, setCorridor] = useState<PaymentCorridor>("KE_MPESA");
  const [importerName, setImporterName] = useState("Luthuli Tech Hub Ltd");
  const [importerTaxId, setImporterTaxId] = useState("P051948271K");
  const [supplierName, setSupplierName] = useState("Huaqiangbei Mobile HK Ltd");
  const [itemDescription, setItemDescription] = useState("iPhone 16 Pro Max 256GB (Factory Sealed)");
  const [quantity, setQuantity] = useState(15);
  const [usdAmount, setUsdAmount] = useState(12500);
  const [hsCodeOverride, setHsCodeOverride] = useState<string>("");
  const [bankRail, setBankRail] = useState<BankRail>("HK_CHATS");
  const [beneficiaryAccount, setBeneficiaryAccount] = useState<string>("");
  const [beneficiarySwift, setBeneficiarySwift] = useState<string>("");
  const [useEarmarkedBondId, setUseEarmarkedBondId] = useState<string>("");

  const [proformaText, setProformaText] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState<string | undefined>(undefined);
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [extraction, setExtraction] = useState<ProformaExtractionResult | null>(null);

  const [activeTrade, setActiveTrade] = useState<TradeOrder | null>(trades[0] ?? null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const displayedTrade =
    (activeTrade ? trades.find((t) => t.id === activeTrade.id) : null) ||
    activeTrade ||
    trades[0] ||
    null;
  const routeIssue =
    health && displayedTrade
      ? checkoutRouteIssue(health.cluster.nodes, displayedTrade.fiberScaleSUsd)
      : "Waiting for payment route status.";
  const displayedCheckout = latestCheckout || checkouts[0] || null;
  const activeBond = liveBonds.find(
    (b) => b.status === 1 && b.repaidUsdCents < b.principalUsdCents,
  );
  const earmarkedBond = liveBonds.find((b) => (b.earmarkedSupplierCreditUsdCents ?? 0) > 0);

  function handlePosCorridorChange(next: PaymentCorridor) {
    setPosCorridor(next);
    if (next === "NG_BANK") {
      setPosLocalAmount(1850000);
      setPosSku("iPhone 16 Pro Max 256GB (Computer Village POS)");
      setPosPhone("+2348035550192");
    } else {
      setPosLocalAmount(155000);
      setPosSku("iPhone 16 Pro Max 256GB (Luthuli Ave Retail POS)");
      setPosPhone("+254712345678");
    }
  }

  async function handleMerchantCheckout(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy("checkout");
    try {
      const { checkout } = await api.createCheckout({
        corridor: posCorridor,
        localAmount: posLocalAmount,
        skuDescription: posSku,
        customerPhone: posPhone.trim() || undefined,
        sweepPct: posSweepPct,
        evmTxHash: posEvmTxHash.trim() || undefined,
      });
      setLatestCheckout(checkout);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  function handleSwitchCorridor(next: PaymentCorridor) {
    setCorridor(next);
    if (next === "NG_BANK") {
      if (importerName === "Luthuli Tech Hub Ltd") {
        setImporterName("Ikeja Computer Village Imports Ltd");
      }
      if (importerTaxId === "P051948271K") {
        setImporterTaxId("10482910-0001");
      }
    } else {
      if (importerName === "Ikeja Computer Village Imports Ltd") {
        setImporterName("Luthuli Tech Hub Ltd");
      }
      if (importerTaxId === "10482910-0001") {
        setImporterTaxId("P051948271K");
      }
    }
  }

  function handleProformaFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAttachmentName(file.name);
    setError(null);

    if (file.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = () => setImageDataUrl(String(reader.result));
      reader.readAsDataURL(file);
      return;
    }

    // Text / PDF proforma fallback extraction
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "")
        .replace(/[^\x20-\x7E\u4e00-\u9fff\n]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 1200);
      setImageDataUrl(undefined);
      if (text.length > 10) {
        setProformaText(text);
      }
    };
    reader.readAsText(file);
  }

  async function handleExtractProforma() {
    setError(null);
    setBusy("extract");
    try {
      const textToSend = proformaText.trim() || SAMPLE_RAIL_A_PROFORMA;
      if (!proformaText.trim() && !imageDataUrl) {
        setProformaText(SAMPLE_RAIL_A_PROFORMA);
      }
      const { extraction: res } = await api.parseProforma({
        proformaText: textToSend,
        imageDataUrl,
        corridor,
      });
      setExtraction(res);
      setSupplierName(res.supplierName);
      setItemDescription(res.itemDescription);
      setQuantity(res.quantity);
      setUsdAmount(Math.round(res.usdCents / 100));
      setHsCodeOverride(res.hsCode);
      setBankRail(res.bankRail);
      setBeneficiaryAccount(res.beneficiaryAccount ?? "");
      setBeneficiarySwift(res.beneficiarySwift ?? "");
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleCreateQuote(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy("quote");
    try {
      const { trade } = await api.createTrade({
        corridor,
        importerName,
        importerTaxId,
        supplierName,
        itemDescription,
        quantity,
        usdAmount,
        hsCodeOverride: hsCodeOverride || undefined,
        bankRail,
        beneficiaryAccount: beneficiaryAccount || undefined,
        beneficiarySwift: beneficiarySwift || undefined,
        fundedByBondId: useEarmarkedBondId || undefined,
      });
      setActiveTrade(trade);
      await onRefresh();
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
    setBusy(opts.simulateBankFailure ? "failbank" : opts.holdOnly ? "hold" : "settle");
    try {
      const { trade } = await api.triggerOnrampWebhook(tradeId, opts);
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

  const displayedMeta = displayedTrade ? getTradeCorridorMeta(displayedTrade) : null;
  const isQuotedStage =
    displayedTrade?.stage === "ONRAMP_QUOTED" || displayedTrade?.stage === "QADI_QUOTED";

  const stages = [
    {
      key: "FIAT",
      label: `${displayedMeta?.localCurrency ?? "KES"} Collected`,
      desc: displayedMeta?.railLabel ?? "Fonbnk M-Pesa -> Base USDC",
    },
    { key: "ESCROW", label: "Escrow Locked", desc: "Multi-Hop Fiber Hold TLC" },
    {
      key: "BANK",
      label:
        displayedTrade?.bankRail === "CN_SWIFT_OUR"
          ? "SWIFT MT103 (OUR)"
          : "HK CHATS / XTransfer",
      desc: `SAFE ${displayedTrade?.customsExportCode ?? "1039"} Three-Way Match`,
    },
    { key: "RECEIPT", label: "Receipt Verified", desc: "145B CKB Ledger Proof" },
  ] as const;

  return (
    <div className="space-y-6">
      {/* LOOP 1: Merchant POS Checkout & 4-Step Fiat -> EVM USDC -> Fiber sUSD Ingress (+ Active-Bond Auto-Split) */}
      <section className="rounded-2xl border border-emerald-200/80 bg-white p-6 shadow-xs">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#0b4f3e] px-2.5 py-0.5 text-[10px] font-bold text-white">
                LOOP 1
              </span>
              <h2 className="text-base font-semibold text-slate-900">
                Merchant POS Checkout &amp; 4-Step Fiber <code className="font-mono-code">sUSD</code> Ingress
              </h2>
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                {activeBond
                  ? `Active Bond Auto-Split (${posSweepPct}% -> Waterfall)`
                  : "No Active Bond (100% Net -> Merchant Fiber)"}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Customer pays locally via Fonbnk (KES M-Pesa STK) or Qadi (NGN NIP) → Step 3 Base USDC Relayer → Step 4 live{" "}
              <code className="font-mono-code">hub → merchant</code> Fiber <code className="font-mono-code">sUSD</code> delivery in &lt;250ms, automatically feeding Stock-to-Cash velocity &amp; bond repayments.
            </p>
          </div>
          <div className="text-right text-xs text-slate-500">
            <div className="font-semibold text-slate-800">{checkouts.length} Verified POS Sales</div>
            <div>Feeds Loop 4 Velocity Credit</div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form onSubmit={handleMerchantCheckout} className="grid grid-cols-2 gap-3 sm:grid-cols-6 lg:col-span-7">
            <div className="col-span-1 sm:col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-slate-600">Buyer Corridor</label>
              <select
                value={posCorridor}
                onChange={(e) => handlePosCorridorChange(e.target.value as PaymentCorridor)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium"
              >
                <option value="KE_MPESA">Kenya KES (Fonbnk M-Pesa)</option>
                <option value="NG_BANK">Nigeria NGN (Qadi NIP)</option>
              </select>
            </div>
            <div className="col-span-1 sm:col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                Amount ({posCorridor === "NG_BANK" ? "NGN" : "KES"})
              </label>
              <input
                type="number"
                min={1000}
                value={posLocalAmount}
                onChange={(e) => setPosLocalAmount(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs"
              />
            </div>
            <div className="col-span-1 sm:col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                Buyer Phone (Hashed Entropy)
              </label>
              <input
                value={posPhone}
                onChange={(e) => setPosPhone(e.target.value)}
                placeholder="+2547..."
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs"
              />
            </div>
            <div className="col-span-2 sm:col-span-3">
              <label className="mb-1 block text-[11px] font-medium text-slate-600">SKU Sold at Checkout</label>
              <input
                value={posSku}
                onChange={(e) => setPosSku(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs"
              />
            </div>
            <div className="col-span-1 sm:col-span-1">
              <label className="mb-1 block text-[11px] font-medium text-slate-600">Sweep %</label>
              <input
                type="number"
                min={5}
                max={20}
                value={posSweepPct}
                onChange={(e) => setPosSweepPct(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs"
              />
            </div>
            <div className="col-span-1 sm:col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                Optional Base Sepolia TxHash
              </label>
              <input
                value={posEvmTxHash}
                onChange={(e) => setPosEvmTxHash(e.target.value)}
                placeholder="0x... (optional live RPC check)"
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs"
              />
            </div>
            <div className="col-span-2 sm:col-span-6">
              <button
                type="submit"
                disabled={busy !== null}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0b4f3e] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#083c2f] disabled:opacity-60"
              >
                {busy === "checkout" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Smartphone className="h-3.5 w-3.5" />
                )}
                Collect Customer Payment → Step 3 EVM USDC Relayer → Land Live Fiber sUSD
              </button>
            </div>
          </form>

          {/* Latest Checkout Ingress & Auto-Split Proof Card */}
          <div className="rounded-xl border border-slate-200 bg-[#faf9f6] p-4 text-xs lg:col-span-5">
            {!displayedCheckout ? (
              <div className="flex h-full flex-col items-center justify-center py-4 text-center text-slate-500">
                <ArrowRightLeft className="mb-2 h-6 w-6 text-[#0b4f3e]/60" />
                <p className="font-medium text-slate-700">No POS checkout recorded yet</p>
                <p className="mt-0.5 text-[11px]">
                  Run a customer checkout on the left to watch live <code className="font-mono-code">hub → merchant</code> Fiber delivery and automated waterfall splitting.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    Latest POS Ingress · {displayedCheckout.provider} ({displayedCheckout.localCurrency})
                  </span>
                  <span className="font-mono-code rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                    +{displayedCheckout.merchantFiberDelivery.amountSUsd} sUSD · {displayedCheckout.merchantFiberDelivery.latencyMs}ms
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg bg-white p-2">
                    <div className="text-slate-500">Net to Merchant Fiber</div>
                    <div className="font-bold text-emerald-800">
                      ${(displayedCheckout.waterfall.netToMerchantUsdCents / 100).toFixed(2)} (
                      {100 - displayedCheckout.waterfall.sweepPct}%)
                    </div>
                  </div>
                  <div className="rounded-lg bg-white p-2">
                    <div className="text-slate-500">Auto-Bond Waterfall</div>
                    <div className="font-bold text-slate-900">
                      ${(displayedCheckout.waterfall.bondSliceUsdCents / 100).toFixed(2)} (
                      {displayedCheckout.waterfall.sweepPct}%)
                    </div>
                  </div>
                </div>
                {displayedCheckout.bondAutoDeducted && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[11px] text-emerald-900">
                    <strong>Waterfall:</strong> Principal $
                    {(displayedCheckout.waterfall.investorPrincipalUsdCents / 100).toFixed(2)} · Investor
                    Yield (82%) $
                    {(displayedCheckout.waterfall.investorInterestUsdCents / 100).toFixed(2)} · SilkRail
                    Treasury (18%) $
                    {(displayedCheckout.waterfall.protocolInterestShareUsdCents / 100).toFixed(2)}
                  </div>
                )}
                <div className="font-mono-code truncate text-[10px] text-slate-500">
                  EVM ({displayedCheckout.evmIngress.badge}): {displayedCheckout.evmIngress.evmTxHash.slice(0, 18)}... · Fiber:{" "}
                  {displayedCheckout.merchantFiberDelivery.paymentHash.slice(0, 18)}...
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* LOOP 2: Supplier Settlement (GLM-5.3-Flash + Rail A HK CHATS / Rail B Mainland SWIFT OUR + Atomic Refund) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-[#e4e7ec] bg-white p-6 shadow-xs lg:col-span-5">
          <div className="mb-4">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-[#0b4f3e] px-2.5 py-0.5 text-[10px] font-bold text-white">
                LOOP 2
              </span>
              <h2 className="text-lg font-semibold text-slate-900">Pay Shenzhen / HK Supplier in USD</h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Multi-hop Fiber Hold Invoice locked until <strong>Rail A (HK CHATS → XTransfer/LianLian 1039)</strong> or{" "}
              <strong>Rail B (Mainland SWIFT MT103 OUR 0110)</strong> clears SAFE Three-Way Match.
            </p>
          </div>

          {/* Corridor Switcher */}
          <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => handleSwitchCorridor("KE_MPESA")}
              className={`rounded-lg px-3 py-2 text-left text-xs font-semibold transition ${
                corridor === "KE_MPESA"
                  ? "bg-white text-[#0b4f3e] shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <div>Kenya · KES</div>
              <div className="text-[10px] font-normal text-slate-500">Fonbnk M-Pesa STK</div>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchCorridor("NG_BANK")}
              className={`rounded-lg px-3 py-2 text-left text-xs font-semibold transition ${
                corridor === "NG_BANK"
                  ? "bg-white text-[#0b4f3e] shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <div>Nigeria · NGN</div>
              <div className="text-[10px] font-normal text-slate-500">Qadi Bank Transfer</div>
            </button>
          </div>

          {/* GLM-5.3-Flash Multimodal Proforma Intake */}
          <div className="mb-4 rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0b4f3e]">
                <Sparkles className="h-3.5 w-3.5" />
                AI Proforma Auto-Fill (GLM-5.3-Flash)
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setProformaText(SAMPLE_RAIL_A_PROFORMA)}
                  className="text-[11px] font-medium text-[#0b4f3e] underline-offset-2 hover:underline"
                >
                  Rail A (1039)
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={() => setProformaText(SAMPLE_RAIL_B_PROFORMA)}
                  className="text-[11px] font-medium text-[#0b4f3e] underline-offset-2 hover:underline"
                >
                  Rail B SWIFT OUR (0110)
                </button>
              </div>
            </div>
            <textarea
              rows={2}
              value={proformaText}
              onChange={(e) => setProformaText(e.target.value)}
              placeholder="Paste bilingual Chinese/English WhatsApp/WeChat proforma or attach image/PDF..."
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-[#0b4f3e] focus:outline-none"
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50">
                <ImagePlus className="h-3.5 w-3.5 text-[#0b4f3e]" />
                {attachmentName ? attachmentName.slice(0, 18) : "Attach Image / PDF"}
                <input
                  type="file"
                  accept="image/*,.pdf,.txt"
                  onChange={handleProformaFileChange}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                disabled={busy !== null}
                onClick={handleExtractProforma}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b4f3e] px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-[#083c2f] disabled:opacity-60"
              >
                {busy === "extract" ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Sparkles className="h-3 w-3" />
                )}
                Extract &amp; Classify HS
              </button>
            </div>
            {extraction && (
              <div className="mt-2 rounded-lg bg-white/90 px-2.5 py-1.5 text-[11px] text-slate-600">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="font-semibold text-slate-800">
                    {extraction.aiModel} · HS {extraction.hsCode} · SAFE {extraction.customsExportCode} ({extraction.wireFeeMode})
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      extraction.generatorMode === "GLM_5_3_FLASH"
                        ? "bg-emerald-100 text-emerald-900"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {extraction.generatorMode === "GLM_5_3_FLASH"
                      ? "GLM-5.3-Flash Live"
                      : "Deterministic Fallback"}
                  </span>
                </div>
                <p className="mt-0.5 text-[10px] text-slate-500">{extraction.extractionNotes}</p>
              </div>
            )}
          </div>

          <form onSubmit={handleCreateQuote} className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  {corridor === "NG_BANK" ? "Nigerian Importer" : "Kenyan Importer"}
                </label>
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
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Shipment Goods (GLM-5.3-Flash HS Classification)
              </label>
              <input
                value={itemDescription}
                onChange={(e) => setItemDescription(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0b4f3e] focus:outline-none"
                required
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Qty</label>
                <input
                  type="number"
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0b4f3e] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Total (USD)</label>
                <input
                  type="number"
                  min={100}
                  step={50}
                  value={usdAmount}
                  onChange={(e) => setUsdAmount(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0b4f3e] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  {corridor === "NG_BANK" ? "FIRS TIN" : "KRA PIN"}
                </label>
                <input
                  value={importerTaxId}
                  onChange={(e) => setImporterTaxId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0b4f3e] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">HK → Mainland Rail</label>
                <select
                  value={bankRail}
                  onChange={(e) => setBankRail(e.target.value as BankRail)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium focus:border-[#0b4f3e] focus:outline-none"
                >
                  <option value="HK_CHATS">Rail A: HK CHATS USD (1039)</option>
                  <option value="XTRANSFER_USD">Rail A: XTransfer HK USD (1039)</option>
                  <option value="LIANLIAN_EXPORT">Rail A: LianLian Export (1039)</option>
                  <option value="CN_SWIFT_OUR">Rail B: Mainland SWIFT OUR (0110)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Funding Source
                </label>
                <select
                  value={useEarmarkedBondId}
                  onChange={(e) => setUseEarmarkedBondId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium focus:border-[#0b4f3e] focus:outline-none"
                >
                  <option value="">Merchant Local Fiat ({corridor === "NG_BANK" ? "Qadi" : "Fonbnk"})</option>
                  {earmarkedBond && (
                    <option value={earmarkedBond.id}>
                      Earmarked Bond Credit ($
                      {((earmarkedBond.earmarkedSupplierCreditUsdCents ?? 0) / 100).toFixed(0)})
                    </option>
                  )}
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
              Generate SAFE Invoice &amp; {corridor === "NG_BANK" ? "NGN (Qadi)" : "KES (Fonbnk)"} Quote
            </button>
          </form>
        </section>

        {/* Active Invoice Preview & 4-Stage Settlement Stepper */}
        <section className="rounded-2xl border border-[#e4e7ec] bg-white p-6 shadow-xs lg:col-span-7">
          {!displayedTrade || !displayedMeta ? (
            <div className="flex h-full flex-col items-center justify-center py-12 text-center text-slate-500">
              <ShieldCheck className="mb-3 h-10 w-10 text-emerald-700/60" />
              <p className="font-medium text-slate-800">No supplier payment initiated yet</p>
              <p className="mt-1 max-w-sm text-sm">
                Extract a bilingual proforma or generate a quote on the left to preview the SAFE 1039/0110 Commercial Invoice and run a live Fiber Hold settlement.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-semibold text-slate-900">
                      {displayedTrade.invoice.invoiceNumber}
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                      HS {displayedTrade.invoice.items[0]?.hsCode}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                      SAFE {displayedTrade.customsExportCode ?? displayedTrade.invoice.customsExportCode ?? "1039"} ·{" "}
                      {displayedTrade.wireFeeMode ?? displayedTrade.invoice.wireFeeMode ?? "LOCAL_CHATS"}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                      {displayedTrade.stage}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">
                    {displayedTrade.importerName} → <strong>{displayedTrade.supplierName}</strong> ({displayedTrade.bankRail})
                    {displayedTrade.fundedByBondId && (
                      <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900">
                        Closed-Loop Bond Draw
                      </span>
                    )}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-xl font-bold text-slate-900">
                    USD ${(displayedTrade.usdCents / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-xs text-slate-500">
                    {displayedMeta.localCurrency} {displayedMeta.localAmount.toLocaleString()} @ {displayedMeta.fxRate} {displayedMeta.localCurrency}/USD
                  </div>
                </div>
              </div>

              {/* 4-Stage Visual Stepper */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {stages.map((stage, idx) => {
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

              {/* Invoice Provenance & SAFE Three-Way Match Box */}
              <div className="rounded-xl border border-slate-200 bg-[#faf9f6] p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">
                    Customs Invoice Fingerprint (blake2b-256 · {displayedTrade.invoice.aiModel ?? displayedTrade.invoice.generatorMode})
                  </span>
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
                  <span>Fiber Escrow: {displayedTrade.fiberScaleSUsd} sUSD</span>
                  {displayedTrade.chinaPayout && (
                    <>
                      <span>·</span>
                      <span>
                        Payout Adapter: <strong>{displayedTrade.chinaPayout.adapter}</strong> ({displayedTrade.chinaPayout.chatsReference ?? displayedTrade.chinaPayout.status})
                      </span>
                    </>
                  )}
                </div>
                {displayedTrade.invoice.complianceChecks && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {[
                      { label: "8-Digit HS Valid", ok: displayedTrade.invoice.complianceChecks.hsCodeValid },
                      { label: "Cent-Balanced", ok: displayedTrade.invoice.complianceChecks.arithmeticBalanced },
                      { label: displayedTrade.invoice.importerTaxIdLabel ?? "Tax ID", ok: displayedTrade.invoice.complianceChecks.taxIdPresent },
                      { label: "SAFE Three-Way Match", ok: displayedTrade.invoice.complianceChecks.threeWayMatchReady ?? displayedTrade.invoice.complianceChecks.beneficiaryRailMatched },
                    ].map((chk) => (
                      <span
                        key={chk.label}
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          chk.ok ? "bg-emerald-100 text-emerald-900" : "bg-red-100 text-red-800"
                        }`}
                      >
                        {chk.ok ? "✓" : "✗"} {chk.label}
                      </span>
                    ))}
                  </div>
                )}
                {displayedTrade.chinaPayout?.failureReason && (
                  <div className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                    <strong>Atomic Refund Triggered:</strong> {displayedTrade.chinaPayout.failureReason}
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2.5">
                {isQuotedStage && (
                  <>
                    <button
                      type="button"
                      disabled={busy !== null || Boolean(routeIssue)}
                      onClick={() => handleSettle(displayedTrade.id, {})}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
                    >
                      {busy === "settle" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                      Confirm {displayedMeta.localCurrency} &amp; Settle Supplier
                    </button>
                    <button
                      type="button"
                      disabled={busy !== null || Boolean(routeIssue)}
                      onClick={() => handleSettle(displayedTrade.id, { simulateBankFailure: true })}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 disabled:opacity-60"
                    >
                      {busy === "failbank" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                      Test Bank Reject → Auto-Refund
                    </button>
                    <button
                      type="button"
                      disabled={busy !== null || Boolean(routeIssue)}
                      onClick={() => handleSettle(displayedTrade.id, { holdOnly: true })}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                    >
                      {busy === "hold" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Hold Only
                    </button>
                    {routeIssue && (
                      <p role="status" className="w-full text-sm text-amber-800">
                        {routeIssue}
                      </p>
                    )}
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
                    Cancel Hold &amp; Zero-Gas Atomic Refund
                  </button>
                )}

                {displayedTrade.ckbReceipt && (
                  <a
                    href={displayedTrade.ckbReceipt.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    View 145B Receipt on CKB Testnet
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}

                <button
                  type="button"
                  onClick={onOpenXRay}
                  className="ml-auto text-xs font-medium text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline"
                >
                  Verify Proof in X-Ray →
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Audited Triple-Entry Trade Ledger */}
      <section className="rounded-2xl border border-[#e4e7ec] bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Audited Triple-Entry Trade Ledger</h3>
            <p className="text-xs text-slate-500">
              Every settled trade anchors an immutable 145-byte receipt cell on Nervos CKB Testnet that powers Loop 4 Stock-to-Cash credit scores.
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
                <th className="pb-2.5 font-medium">Invoice / HS / SAFE</th>
                <th className="pb-2.5 font-medium">Corridor &amp; HK→CN Rail</th>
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
                trades.map((t) => {
                  const meta = getTradeCorridorMeta(t);
                  return (
                    <tr
                      key={t.id}
                      onClick={() => setActiveTrade(t)}
                      className="cursor-pointer transition hover:bg-slate-50"
                    >
                      <td className="py-3">
                        <div className="font-medium text-slate-900">{t.invoice.invoiceNumber}</div>
                        <div className="text-xs text-slate-500">
                          HS {t.invoice.items[0]?.hsCode} · SAFE {t.customsExportCode ?? "1039"}
                        </div>
                      </td>
                      <td className="py-3">
                        <div className="text-slate-800">{t.supplierName}</div>
                        <div className="text-xs text-slate-500">
                          {meta.provider} ({meta.localCurrency}) → {t.bankRail}
                        </div>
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
                          <span className="text-xs text-slate-400">
                            {t.stage === "CANCELLED_REFUNDED" ? "Refunded (0 gas)" : "Pending settlement"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
