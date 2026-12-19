/**
 * ARCHITECTURE:
 *   ROLE: Minimalist Merchant Counter Dashboard (/merchant) highlighting Today's Sales as the hero figure, a no-fluff M-Pesa STK prompt box, post-success receipt generation, and explicit failed payment handling.
 *   CALLED BY: Next.js App Router at /merchant inside merchant/layout.tsx.
 *   CALLS: apps/web/src/lib/api.ts (createCheckout), SilkRailContext.
 *   ASSETS & STATE: Executes live Safaricom Daraja M-Pesa -> Base Sepolia USDC -> Fiber sUSD settlements, auto-checks active working-capital loans, and logs both SUCCESS and FAILED attempts cleanly.
 *   SECURITY INVARIANT: Scoped to KE_MPESA (+254); generates receipt strictly AFTER successful payment; failed payments settle $0 and deduct $0 from loan balances.
 */

"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  RotateCcw,
  Smartphone,
  Wallet,
} from "lucide-react";
import { CORRIDOR_CONFIG, EVM_RELAYER_CONFIG, type MerchantCheckoutEvent } from "@silkrail/shared";
import { useSilkRail } from "../../context/SilkRailContext";
import { api } from "../../lib/api";

const KES_PER_USD = CORRIDOR_CONFIG.KE_MPESA.defaultFxRatePerUsd;
const KENYA_PHONE_REGEX = /^(\+?254|0)[17]\d{8}$/;

function generateRandomKenyaPhone(): string {
  const suffix = String(Math.floor(10000000 + Math.random() * 89999999));
  return `+2547${suffix}`;
}

export default function MerchantDashboardPage() {
  const { lang, sessions, checkouts, liveBonds, health, refreshAll } = useSilkRail();
  const zh = lang === "zh";

  const [customerPhone, setCustomerPhone] = useState("+254743931827");
  const [skuDescription, setSkuDescription] = useState("iPhone 16 Pro Max 256GB");
  const [kesAmount, setKesAmount] = useState<number>(15500);
  const [showUsdcProof, setShowUsdcProof] = useState(false);
  const [evmTxHash, setEvmTxHash] = useState("");
  const [sendingUsdc, setSendingUsdc] = useState(false);

  const [sessionResult, setSessionResult] = useState<MerchantCheckoutEvent | null>(null);
  const [busy, setBusy] = useState<"prompt" | "fail" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeBond = liveBonds.find(
    (b) => b.status === 1 && b.repaidUsdCents < b.principalUsdCents,
  );
  const merchantNode = health?.cluster.nodes.find((n) => n.role === "merchant");

  // Compute Today's Successful Sales cleanly in local calendar day (KES + USD/sUSD)
  const todayStats = useMemo(() => {
    const localDay = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const todayKey = localDay(new Date());
    const successful = checkouts.filter((c) => c.status !== "FAILED");
    const activeRows = successful.filter((c) => localDay(new Date(c.timestamp)) === todayKey);
    const totalKes = activeRows.reduce((s, c) => s + c.localAmount, 0);
    const totalUsdCents = activeRows.reduce((s, c) => s + c.grossUsdCents, 0);
    const netSUsdCents = activeRows.reduce((s, c) => s + c.waterfall.netToMerchantUsdCents, 0);
    return {
      count: activeRows.length,
      totalKes,
      totalUsd: totalUsdCents / 100,
      netSUsd: netSUsdCents / 100,
    };
  }, [checkouts]);

  const safeKesAmount = Number.isFinite(kesAmount) && kesAmount > 0 ? Math.round(kesAmount) : 0;

  async function handleSendLiveBaseSepoliaUsdc() {
    setError(null);
    const eth = (
      window as unknown as {
        ethereum?: {
          request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
        };
      }
    ).ethereum;
    if (!eth) {
      setError("No EVM wallet found. Install MetaMask or paste a Base Sepolia USDC txHash.");
      return;
    }
    setSendingUsdc(true);
    try {
      const accounts = (await eth.request({ method: "eth_requestAccounts" })) as string[];
      const from = accounts?.[0];
      if (!from) throw new Error("No wallet account selected.");
      const chainIdHex = "0x14a34";
      try {
        await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: chainIdHex }] });
      } catch (switchErr) {
        if ((switchErr as { code?: number })?.code === 4902) {
          await eth.request({
            method: "wallet_addEthereumChain",
            params: [
              {
                chainId: chainIdHex,
                chainName: "Base Sepolia",
                nativeCurrency: { name: "Sepolia ETH", symbol: "ETH", decimals: 18 },
                rpcUrls: ["https://sepolia.base.org"],
                blockExplorerUrls: ["https://sepolia.basescan.org"],
              },
            ],
          });
        } else {
          throw switchErr;
        }
      }
      const toHex = EVM_RELAYER_CONFIG.DEFAULT_TREASURY_ADDRESS.toLowerCase()
        .replace(/^0x/, "")
        .padStart(64, "0");
      const amountHex = (100_000n).toString(16).padStart(64, "0");
      const txHash = (await eth.request({
        method: "eth_sendTransaction",
        params: [{ from, to: EVM_RELAYER_CONFIG.DEFAULT_USDC_CONTRACT, data: `0xa9059cbb${toHex}${amountHex}` }],
      })) as string;
      setEvmTxHash(txHash);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSendingUsdc(false);
    }
  }

  async function submitCheckout(simulateFailure = false) {
    setError(null);
    const trimmedPhone = customerPhone.trim();
    if (!KENYA_PHONE_REGEX.test(trimmedPhone)) {
      setError(zh ? "请输入有效的肯尼亚 M-Pesa 号码 (+254...)" : "Enter a valid Kenya M-Pesa phone number (e.g. +254708374149).");
      return;
    }
    if (!Number.isFinite(kesAmount) || kesAmount < 100) {
      setError(zh ? "最低收款金额为 KES 100。" : "Enter an amount of at least KES 100.");
      return;
    }
    setBusy(simulateFailure ? "fail" : "prompt");
    try {
      const { checkout } = await api.createCheckout({
        corridor: "KE_MPESA",
        localAmount: Math.max(100, Math.round(kesAmount)),
        skuDescription: skuDescription.trim() || "Counter Electronics Purchase",
        customerPhone: trimmedPhone,
        evmTxHash: evmTxHash.trim() || undefined,
        simulateFailure,
        waitForStk: !simulateFailure,
      });
      setSessionResult(checkout);
      if (checkout.status !== "FAILED") {
        setSkuDescription("");
        setEvmTxHash("");
      }
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {/* Big Hero Stat: Today's Sales */}
      <section className="sr-panel rounded-2xl p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono-code text-xs uppercase tracking-wider text-[#2bff6e]">
              {zh ? "今日销售额" : "Today's Sales"} · {sessions.merchant?.companyName ?? "Luthuli Tech Hub Ltd"}
            </p>
            <div className="font-mono-code mt-2 text-4xl font-semibold tracking-tight text-[#f5f8f6] sm:text-5xl">
              KES {todayStats.totalKes.toLocaleString()}
            </div>
            <p className="mt-2 text-sm text-[#92a099]">
              ≈ <span className="font-mono-code text-[#2bff6e]">${todayStats.totalUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>{" "}
              {zh ? `(${todayStats.count} 笔已结算)` : `across ${todayStats.count} settled sale${todayStats.count === 1 ? "" : "s"} today`}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-right">
            <div className="text-[11px] text-[#92a099]">Fiber sUSD Wallet</div>
            <div className="font-mono-code mt-0.5 text-base font-semibold text-[#2bff6e]">
              {merchantNode?.totalLocalBalance ?? "0.00"} sUSD
            </div>
            <div className="mt-0.5 text-[11px] text-[#92a099]">
              {activeBond
                ? `Auto-repay active`
                : "No active loan · 100% net"}
            </div>
          </div>
        </div>
      </section>

      {/* No-Fluff M-Pesa Customer Prompt Box */}
      <section className="sr-panel-calm rounded-2xl p-6">
        <div className="flex items-center justify-between gap-2 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl border border-[#39ff14]/40 bg-[#39ff14]/10 text-[#39ff14]">
              <Smartphone className="h-4 w-4" />
            </span>
            <h1 className="font-display text-lg font-medium text-[#f5f8f6]">
              {zh ? "发起 M-Pesa 收款" : "Prompt Customer via M-Pesa"}
            </h1>
          </div>
          {health?.adapters?.mpesaLive && (
            <span className="rounded-full border border-[#39ff14]/35 bg-[#39ff14]/10 px-2.5 py-0.5 font-mono-code text-[11px] text-[#39ff14]">
              Daraja Live
            </span>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitCheckout(false);
          }}
          className="space-y-4"
        >
          <div>
            <label className="mb-1.5 flex items-center justify-between text-xs text-[#b4c0b9]">
              <span>{zh ? "顾客 M-Pesa 手机号" : "Customer Phone Number"}</span>
              <button
                type="button"
                onClick={() => setCustomerPhone(generateRandomKenyaPhone())}
                className="font-mono-code text-[11px] text-[#2bff6e] hover:underline"
              >
                {zh ? "随机新号码" : "New customer #"}
              </button>
            </label>
            <input
              required
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="+254708374149"
              className="sr-input font-mono-code text-base"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs text-[#b4c0b9]">
              {zh ? "购买商品" : "What did the customer purchase?"}
            </label>
            <input
              required
              value={skuDescription}
              onChange={(e) => setSkuDescription(e.target.value)}
              placeholder="e.g. Samsung Galaxy S25 Ultra 256GB"
              className="sr-input"
            />
          </div>

          <div>
            <label className="mb-1.5 flex items-center justify-between text-xs text-[#b4c0b9]">
              <span>{zh ? "金额 (KES)" : "Amount (KES)"}</span>
              <span className="font-mono-code text-[#2bff6e]">
                ≈ ${(safeKesAmount / KES_PER_USD).toFixed(2)} sUSD
              </span>
            </label>
            <input
              type="number"
              required
              min={100}
              step={1}
              value={Number.isFinite(kesAmount) ? kesAmount : ""}
              onChange={(e) =>
                setKesAmount(e.target.value === "" ? Number.NaN : Number(e.target.value))
              }
              className="sr-input font-mono-code text-lg"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy !== null}
            className="sr-btn-neon w-full rounded-xl px-5 py-3.5 text-sm font-semibold"
          >
            {busy === "prompt" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Smartphone className="h-4 w-4" />
            )}
            <span>
              {busy === "prompt"
                ? zh
                  ? "正在等待手机 M-Pesa 确认并清算 sUSD…"
                  : `Waiting for M-Pesa confirmation on ${customerPhone}…`
                : zh
                  ? `发起收款 · KES ${safeKesAmount.toLocaleString()}`
                  : `Send M-Pesa Prompt · KES ${safeKesAmount.toLocaleString()}`}
            </span>
          </button>

          {/* Subtle footer: Demo failed-payment test + optional live Base Sepolia USDC proof */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
            <button
              type="button"
              onClick={() => setShowUsdcProof((s) => !s)}
              className="inline-flex items-center gap-1 text-[#92a099] hover:text-[#f5f8f6]"
            >
              {showUsdcProof ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              <span>Attach live Base Sepolia USDC tx</span>
            </button>

            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void submitCheckout(true)}
              className="text-amber-300/80 transition hover:text-amber-200 hover:underline disabled:opacity-50"
            >
              {busy === "fail" ? "Simulating…" : "Test failed payment"}
            </button>
          </div>

          {showUsdcProof && (
            <div className="space-y-2 rounded-xl border border-white/10 bg-black/40 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[#b4c0b9]">
                  Broadcast real Base Sepolia Circle USDC (0.10 USDC) to verify live on-chain
                </span>
                <button
                  type="button"
                  disabled={sendingUsdc || busy !== null}
                  onClick={() => void handleSendLiveBaseSepoliaUsdc()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#39ff14]/45 bg-[#39ff14]/12 px-2.5 py-1 text-[11px] font-semibold text-[#39ff14] hover:bg-[#39ff14]/20"
                >
                  {sendingUsdc ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wallet className="h-3 w-3" />}
                  <span>{sendingUsdc ? "Confirm in MetaMask…" : "Send 0.10 Testnet USDC"}</span>
                </button>
              </div>
              <input
                value={evmTxHash}
                onChange={(e) => setEvmTxHash(e.target.value)}
                placeholder="0x... Base Sepolia USDC txHash"
                className="sr-input font-mono-code text-xs"
              />
            </div>
          )}
        </form>
      </section>

      {/* Post-Payment Result: Receipt generated ONLY after successful payment, OR explicit Failed Payment Card */}
      {sessionResult && sessionResult.status === "FAILED" && (
        <section className="rounded-2xl border border-red-500/45 bg-red-950/25 p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-red-400/40 bg-red-500/15 text-red-400">
                <AlertCircle className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display text-base font-medium text-red-200">
                  {zh ? "M-Pesa 付款失败" : "Payment Failed — Customer Did Not Complete"}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-red-200/80">
                  {sessionResult.failureReason}
                </p>
                <div className="font-mono-code mt-2.5 text-xs text-red-300/80">
                  Attempted: KES {sessionResult.localAmount.toLocaleString()} · Settled: $0.00 sUSD · Loan Deducted: $0.00
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSessionResult(null)}
              className="sr-btn-ghost shrink-0 rounded-xl px-3 py-1.5 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Retry</span>
            </button>
          </div>
        </section>
      )}

      {sessionResult && sessionResult.status !== "FAILED" && (
        <section className="rounded-2xl border border-[#39ff14]/45 bg-[#39ff14]/[0.06] p-6">
          <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-[#39ff14]/20 text-[#39ff14]">
                <CheckCircle2 className="h-5 w-5" />
              </span>
              <div>
                <div className="font-mono-code text-xs text-[#2bff6e]">
                  Receipt {sessionResult.receiptNumber ?? sessionResult.id} ·{" "}
                  {sessionResult.merchantFiberDelivery.latencyMs}ms Fiber
                </div>
                <h2 className="font-display text-lg font-medium text-[#f5f8f6]">
                  KES {sessionResult.localAmount.toLocaleString()} → $
                  {(sessionResult.grossUsdCents / 100).toFixed(2)} Settled
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSessionResult(null)}
              className="sr-btn-ghost rounded-lg px-2.5 py-1 text-xs"
            >
              New Sale
            </button>
          </div>

          <div className="mt-4 space-y-2.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#92a099]">Item Purchased</span>
              <span className="text-[#f5f8f6]">{sessionResult.skuDescription}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#92a099]">M-Pesa / Daraja Ref</span>
              <span className="font-mono-code text-[#f5f8f6]">{sessionResult.onrampQuoteId}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#92a099]">USDC → sUSD Bridge</span>
              {sessionResult.evmIngress.verifiedOnRpc ? (
                <a
                  href={`https://sepolia.basescan.org/tx/${sessionResult.evmIngress.evmTxHash}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono-code inline-flex items-center gap-1 text-[#39ff14] hover:underline"
                >
                  <span>Base Sepolia Live ({sessionResult.evmIngress.usdcAmountDisplay} USDC)</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              ) : (
                <span className="font-mono-code text-[#b4c0b9]">
                  {sessionResult.evmIngress.usdcAmountDisplay} USDC → sUSD
                </span>
              )}
            </div>
            <div className="flex justify-between">
              <span className="text-[#92a099]">Working Capital Loan Deduction</span>
              <span className="font-mono-code text-[#f5f8f6]">
                {sessionResult.bondAutoDeducted
                  ? `-$${(sessionResult.waterfall.bondSliceUsdCents / 100).toFixed(2)} (${sessionResult.waterfall.sweepPct}% auto-repay)`
                  : "$0.00 (No active loan)"}
              </span>
            </div>
            <div className="flex justify-between border-t border-white/10 pt-2.5 text-sm">
              <span className="font-medium text-[#f5f8f6]">Settled to Fiber Wallet</span>
              <span className="font-mono-code font-semibold text-[#2bff6e]">
                +${(sessionResult.waterfall.netToMerchantUsdCents / 100).toFixed(2)} (
                {sessionResult.merchantFiberDelivery.amountSUsd} sUSD)
              </span>
            </div>
          </div>

          <div className="mt-4 flex justify-end">
            <Link href="/merchant/transactions" className="text-xs text-[#2bff6e] hover:underline">
              View all transactions →
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
