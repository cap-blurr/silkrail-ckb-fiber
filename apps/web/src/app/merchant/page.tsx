/**
 * ARCHITECTURE:
 *   ROLE: Merchant Portal Dashboard (/merchant) combining core business metrics with a minimalist counter-ready Kenya M-Pesa (+254) customer checkout prompt.
 *   CALLED BY: Next.js App Router at /merchant inside merchant/layout.tsx.
 *   CALLS: apps/web/src/lib/api.ts (createCheckout), SilkRailContext (checkouts, credit, liveBonds, treasury, refreshAll).
 *   ASSETS & STATE: Executes live Loop 1 Kenya M-Pesa -> Base USDC -> hub->merchant Fiber sUSD checkouts with automatic active-bond repayment splits.
 *   SECURITY INVARIANT: Scoped strictly to KE_MPESA (+254); buyer phone numbers are hashed server-side; surfaces honest LIVE_TESTNET vs SANDBOX badges.
 */

"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  ReceiptText,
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
  const { lang, sessions, checkouts, trades, credit, liveBonds, treasury, refreshAll } =
    useSilkRail();
  const zh = lang === "zh";

  const [customerPhone, setCustomerPhone] = useState("+254712345678");
  const [lastSubmittedPhone, setLastSubmittedPhone] = useState<string | null>(null);
  const [kesAmount, setKesAmount] = useState(155000);
  const [skuDescription, setSkuDescription] = useState("iPhone 16 Pro Max 256GB (Retail Counter)");
  const [sweepPct, setSweepPct] = useState(15);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [evmTxHash, setEvmTxHash] = useState("");
  const [sendingUsdc, setSendingUsdc] = useState(false);
  const [latestCheckout, setLatestCheckout] = useState<MerchantCheckoutEvent | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      setError("No EVM browser wallet found. Install MetaMask or paste a Base Sepolia USDC txHash below.");
      return;
    }
    setSendingUsdc(true);
    try {
      const accounts = (await eth.request({ method: "eth_requestAccounts" })) as string[];
      const from = accounts?.[0];
      if (!from) throw new Error("No wallet account selected.");

      const chainIdHex = "0x14a34"; // Base Sepolia (84532)
      try {
        await eth.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: chainIdHex }],
        });
      } catch (switchErr) {
        const code = (switchErr as { code?: number })?.code;
        if (code === 4902) {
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

      // ERC-20 transfer(address to, uint256 amount): 0.10 USDC = 100,000 base units (6 decimals)
      const toHex = EVM_RELAYER_CONFIG.DEFAULT_TREASURY_ADDRESS.toLowerCase()
        .replace(/^0x/, "")
        .padStart(64, "0");
      const amountHex = (100_000n).toString(16).padStart(64, "0");
      const data = `0xa9059cbb${toHex}${amountHex}`;

      const txHash = (await eth.request({
        method: "eth_sendTransaction",
        params: [
          {
            from,
            to: EVM_RELAYER_CONFIG.DEFAULT_USDC_CONTRACT,
            data,
          },
        ],
      })) as string;
      setEvmTxHash(txHash);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSendingUsdc(false);
    }
  }

  const activeBond = liveBonds.find(
    (b) => b.status === 1 && b.repaidUsdCents < b.principalUsdCents,
  );
  const earmarkedCreditCents = liveBonds.reduce(
    (sum, b) => sum + (b.earmarkedSupplierCreditUsdCents ?? 0),
    0,
  );
  const maxLoanUsd = credit ? Math.floor(credit.maxBondCapUsdCents / 100) : 0;
  // Separate CKB 90d wholesale import backing from Loop 1 retail POS revenue (zero double-counting!)
  const verified90dVolumeUsd = (credit?.verified90dVolumeCents ?? 0) / 100;
  const kenyaCheckouts = checkouts.filter((c) => c.corridor === "KE_MPESA");
  const retailPosSalesUsd =
    kenyaCheckouts.reduce((acc, c) => acc + c.grossUsdCents, 0) / 100;
  const displayedCheckout = latestCheckout ?? kenyaCheckouts[0] ?? checkouts[0] ?? null;
  const safeKesAmount = Number.isFinite(kesAmount) && kesAmount > 0 ? Math.round(kesAmount) : 0;

  async function handlePromptCustomer(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmedPhone = customerPhone.trim();
    if (!KENYA_PHONE_REGEX.test(trimmedPhone)) {
      setError(
        zh
          ? "请输入有效的肯尼亚 M-Pesa 手机号（例如 +254712345678）。"
          : "Enter a valid Kenya M-Pesa phone number (e.g. +254712345678).",
      );
      return;
    }
    if (!Number.isFinite(kesAmount) || kesAmount < 1000) {
      setError(
        zh
          ? "M-Pesa 单笔收款最低金额为 KES 1,000。"
          : "Minimum Kenya M-Pesa checkout amount is KES 1,000.",
      );
      return;
    }
    setBusy(true);
    try {
      const { checkout } = await api.createCheckout({
        corridor: "KE_MPESA",
        localAmount: Math.max(1000, Math.round(kesAmount)),
        skuDescription: skuDescription.trim() || "Electronics Retail Sale",
        customerPhone: trimmedPhone,
        sweepPct,
        evmTxHash: evmTxHash.trim() || undefined,
      });
      setLatestCheckout(checkout);
      setLastSubmittedPhone(trimmedPhone);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-code text-xs text-[#2bff6e]">
            {zh ? "肯尼亚 M-PESA 门店工作台" : "KENYA M-PESA COUNTER · +254"}
          </p>
          <h1 className="font-display mt-1 text-2xl font-medium tracking-tight text-[#f5f8f6] sm:text-3xl">
            {sessions.merchant?.companyName ?? "Luthuli Tech Hub Ltd"}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/merchant/loans" className="sr-btn-ghost rounded-xl px-4 py-2 text-xs">
            <Banknote className="h-3.5 w-3.5 text-[#39ff14]" />
            <span>{zh ? "申请补货贷款" : "Request Restocking Loan"}</span>
          </Link>
          <Link href="/merchant/pay-supplier" className="sr-btn-neon rounded-xl px-4 py-2 text-xs">
            <ArrowUpRight className="h-3.5 w-3.5" />
            <span>{zh ? "支付中国工厂" : "Pay Chinese Factory"}</span>
          </Link>
        </div>
      </div>

      {/* 4 Core Minimalist Metrics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="sr-panel-calm rounded-2xl p-5">
          <div className="text-xs text-[#92a099]">
            {zh ? "90 天链上采购背书量" : "Verified 90d Trade Volume"}
          </div>
          <div className="font-mono-code mt-1.5 text-2xl font-semibold text-[#f5f8f6]">
            ${verified90dVolumeUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}
          </div>
          <div className="mt-1 text-xs text-[#b4c0b9]">
            {zh ? "M-Pesa 零售" : "M-Pesa POS"} $
            {retailPosSalesUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })} (
            {kenyaCheckouts.length}) · {credit?.receiptCount ?? 0} {zh ? "份 CKB 回执" : "CKB receipts"}
          </div>
        </div>

        <div className="sr-panel-calm rounded-2xl p-5">
          <div className="text-xs text-[#92a099]">
            {zh ? "可用补货贷款额度" : "Available Loan Limit"}
          </div>
          <div className="font-mono-code mt-1.5 text-2xl font-semibold text-[#2bff6e]">
            ${maxLoanUsd.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-[#b4c0b9]">
            {zh ? "信用等级" : "Credit"} {credit?.totalScore ?? 0}/100 · Tier {credit?.tier ?? "D"}
          </div>
        </div>

        <div className="sr-panel-calm rounded-2xl p-5">
          <div className="text-xs text-[#92a099]">
            {zh ? "已获批工厂采购额度" : "Earmarked Factory Credit"}
          </div>
          <div className="font-mono-code mt-1.5 text-2xl font-semibold text-[#f5f8f6]">
            ${(earmarkedCreditCents / 100).toLocaleString(undefined, { maximumFractionDigits: 0 })}
          </div>
          <div className="mt-1 text-xs text-[#b4c0b9]">
            {activeBond
              ? `${zh ? "当前活跃债券" : "Active loan"}: $${(activeBond.principalUsdCents / 100).toLocaleString()}`
              : zh
                ? "无未还活跃贷款"
                : "No active loan balance"}
          </div>
        </div>

        <div className="sr-panel-calm rounded-2xl p-5">
          <div className="text-xs text-[#92a099]">
            {zh ? "Fiber 实收净额 (sUSD)" : "Net Delivered (Fiber sUSD)"}
          </div>
          <div className="font-mono-code mt-1.5 text-2xl font-semibold text-[#f5f8f6]">
            $
            {((treasury?.totalMerchantNetDeliveredUsdCents ?? 0) / 100).toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </div>
          <div className="mt-1 text-xs text-[#b4c0b9]">
            {trades.filter((t) => t.stage === "CKB_RECEIPT_ANCHORED").length}{" "}
            {zh ? "笔中国工厂已结清" : "factory wires settled"}
          </div>
        </div>
      </div>

      {/* Main Workspace Grid: M-Pesa STK Checkout Prompt + Latest Receipt & Recent Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Counter-Ready M-Pesa Customer Prompt */}
        <section className="sr-panel rounded-2xl p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-4">
            <div className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-xl border border-[#39ff14]/40 bg-[#39ff14]/10 text-[#39ff14]">
                <Smartphone className="h-4 w-4" />
              </span>
              <div>
                <h2 className="font-display text-lg font-medium text-[#f5f8f6]">
                  {zh ? "向顾客发起 M-Pesa 收款提示" : "Prompt Customer via M-Pesa"}
                </h2>
                <p className="text-xs text-[#92a099]">
                  {zh
                    ? "顾客手机弹出 M-Pesa 确认，实时入账并累计您的补货信用流水"
                    : "Send an M-Pesa STK prompt to your customer's phone — settles via Fiber sUSD & builds your loan limit."}
                </p>
              </div>
            </div>
            <span className="rounded-full border border-[#39ff14]/35 bg-[#39ff14]/10 px-2.5 py-1 font-mono-code text-xs text-[#2bff6e]">
              {activeBond
                ? `${sweepPct}% Auto-Repay Active`
                : "100% Net to Merchant"}
            </span>
          </div>

          <form onSubmit={handlePromptCustomer} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 flex items-center justify-between text-xs font-medium text-[#b4c0b9]">
                  <span>{zh ? "顾客 M-Pesa 手机号 (+254)" : "Customer M-Pesa Phone (+254)"}</span>
                  <button
                    type="button"
                    onClick={() => setCustomerPhone(generateRandomKenyaPhone())}
                    className="font-mono-code text-[11px] text-[#2bff6e] hover:underline"
                  >
                    {zh ? "换新顾客号码" : "New buyer #"}
                  </button>
                </label>
                <input
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="+254712345678"
                  className="sr-input font-mono-code"
                />
                {lastSubmittedPhone && customerPhone.trim() === lastSubmittedPhone && (
                  <p className="mt-1 text-[11px] text-amber-300">
                    {zh
                      ? "提示：连续使用同一手机号 3 次将触发防刷单风控冻结；正常收银请点“换新顾客号码”。"
                      : "Same phone as last sale — repeating 1 buyer 3× triggers anti-wash-sale guard."}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1.5 flex items-center justify-between text-xs font-medium text-[#b4c0b9]">
                  <span>{zh ? "收款金额 (KES)" : "Amount (KES)"}</span>
                  <span className="font-mono-code text-[#2bff6e]">
                    ≈ ${(safeKesAmount / KES_PER_USD).toFixed(2)} USD
                  </span>
                </label>
                <input
                  type="number"
                  required
                  min={1000}
                  step={1}
                  value={Number.isFinite(kesAmount) ? kesAmount : ""}
                  onChange={(e) =>
                    setKesAmount(e.target.value === "" ? Number.NaN : Number(e.target.value))
                  }
                  className="sr-input font-mono-code"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#b4c0b9]">
                {zh ? "商品 / 订单说明" : "Item / Receipt Description"}
              </label>
              <input
                required
                value={skuDescription}
                onChange={(e) => setSkuDescription(e.target.value)}
                placeholder="iPhone 16 Pro Max 256GB"
                className="sr-input"
              />
            </div>

            {activeBond && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-3.5 text-xs">
                <span className="text-[#b4c0b9]">
                  {zh ? "活跃贷款自动划扣比例" : "Active loan auto-repayment slice"}
                </span>
                <div className="flex items-center gap-1.5">
                  {[10, 15, 20].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setSweepPct(pct)}
                      className={`rounded-full px-3 py-1 font-mono-code text-xs font-semibold transition ${
                        sweepPct === pct
                          ? "bg-[#39ff14] text-[#021405]"
                          : "border border-white/15 text-[#b4c0b9] hover:text-white"
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Collapsible Advanced Base Sepolia Proof Field */}
            <div>
              <button
                type="button"
                onClick={() => setShowAdvanced((s) => !s)}
                className="inline-flex items-center gap-1 text-xs text-[#92a099] transition hover:text-[#f5f8f6]"
              >
                {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                <span>
                  {zh
                    ? "高级选项：绑定自定义 Base Sepolia USDC 交易哈希"
                    : "Advanced: attach real Base Sepolia USDC txHash (optional)"}
                </span>
              </button>
              {showAdvanced && (
                <div className="mt-2.5 space-y-2 rounded-xl border border-white/10 bg-black/35 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[#b4c0b9]">
                      {zh
                        ? "使用 Base Sepolia 测试网 USDC 触发真实链上中继验证"
                        : "Broadcast real Base Sepolia Testnet USDC (0.10 USDC) to verify live via RPC"}
                    </span>
                    <button
                      type="button"
                      disabled={sendingUsdc || busy}
                      onClick={() => void handleSendLiveBaseSepoliaUsdc()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#39ff14]/45 bg-[#39ff14]/12 px-2.5 py-1 text-[11px] font-semibold text-[#39ff14] transition hover:bg-[#39ff14]/20"
                    >
                      {sendingUsdc ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Wallet className="h-3 w-3" />
                      )}
                      <span>{sendingUsdc ? "Confirm in MetaMask…" : "Send 0.10 Testnet USDC"}</span>
                    </button>
                  </div>
                  <input
                    value={evmTxHash}
                    onChange={(e) => setEvmTxHash(e.target.value)}
                    placeholder="0x... Base Sepolia USDC txHash (auto-filled above or paste manually)"
                    className="sr-input font-mono-code text-xs"
                  />
                </div>
              )}
            </div>

            {error && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="sr-btn-neon w-full rounded-xl px-5 py-3 text-sm"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Smartphone className="h-4 w-4" />
              )}
              <span>
                {busy
                  ? zh
                    ? "正在推送 M-Pesa 并通过 Fiber 清算…"
                    : "Sending M-Pesa prompt & settling on Fiber…"
                  : zh
                    ? `向 ${customerPhone} 发起 KES ${safeKesAmount.toLocaleString()} 收款`
                    : `Send M-Pesa Prompt · KES ${safeKesAmount.toLocaleString()}`}
              </span>
            </button>
          </form>
        </section>

        {/* Right: Latest Live Checkout Confirmation + Recent Activity */}
        <section className="sr-panel-calm flex flex-col justify-between rounded-2xl p-6 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
              <h2 className="font-display text-base font-medium text-[#f5f8f6]">
                {zh ? "最新收银回执" : "Latest Counter Receipt"}
              </h2>
              {displayedCheckout && (
                <span className="rounded-full border border-[#39ff14]/40 bg-[#39ff14]/12 px-2.5 py-0.5 font-mono-code text-[11px] text-[#39ff14]">
                  {displayedCheckout.merchantFiberDelivery.latencyMs}ms Fiber
                </span>
              )}
            </div>

            {!displayedCheckout ? (
              <div className="py-10 text-center text-xs text-[#92a099]">
                {zh
                  ? "尚未有 M-Pesa 收银记录。请在左侧发起第一笔门店收款。"
                  : "No counter checkouts yet. Send your first M-Pesa prompt on the left."}
              </div>
            ) : (
              <div className="mt-4 space-y-3 text-xs">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#39ff14]" />
                  <div>
                    <div className="text-sm font-medium text-[#f5f8f6]">
                      {displayedCheckout.localCurrency} {displayedCheckout.localAmount.toLocaleString()} → $
                      {(displayedCheckout.grossUsdCents / 100).toFixed(2)}
                    </div>
                    <div className="mt-0.5 text-[#92a099]">{displayedCheckout.skuDescription}</div>
                  </div>
                </div>

                <div className="space-y-2 border-t border-white/8 pt-3">
                  <div className="flex justify-between">
                    <span className="text-[#92a099]">Net to Merchant</span>
                    <span className="font-mono-code font-semibold text-[#2bff6e]">
                      ${(displayedCheckout.waterfall.netToMerchantUsdCents / 100).toFixed(2)} (
                      {displayedCheckout.merchantFiberDelivery.amountSUsd} sUSD)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#92a099]">Auto Loan Repayment</span>
                    <span className="font-mono-code text-[#f5f8f6]">
                      {displayedCheckout.bondAutoDeducted
                        ? `$${(displayedCheckout.waterfall.bondSliceUsdCents / 100).toFixed(2)} (${displayedCheckout.waterfall.sweepPct}%)`
                        : "$0.00 (No active loan)"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#92a099]">M-Pesa / Fonbnk Ref</span>
                    <span className="font-mono-code text-[#b4c0b9]">
                      {displayedCheckout.onrampQuoteId.slice(0, 18)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#92a099]">Base Sepolia USDC</span>
                    {displayedCheckout.evmIngress.verifiedOnRpc ? (
                      <a
                        href={`https://sepolia.basescan.org/tx/${displayedCheckout.evmIngress.evmTxHash}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono-code inline-flex items-center gap-1 text-[#39ff14] hover:underline"
                      >
                        <span>LIVE ({displayedCheckout.evmIngress.usdcAmountDisplay} USDC)</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="font-mono-code text-[#b4c0b9]">
                        Sandbox ({displayedCheckout.evmIngress.usdcAmountDisplay} USDC)
                      </span>
                    )}
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#92a099]">Fiber Payment Hash</span>
                    <span className="font-mono-code text-[#b4c0b9]">
                      {displayedCheckout.merchantFiberDelivery.paymentHash.slice(0, 16)}…
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Quick Recent History Footer */}
          <div className="mt-6 border-t border-white/10 pt-4">
            <div className="mb-2.5 flex items-center justify-between text-xs">
              <span className="font-medium text-[#b4c0b9]">
                {zh ? "最近收银流水" : "Recent Checkouts"}
              </span>
              <Link
                href="/merchant/transactions"
                className="inline-flex items-center gap-1 font-medium text-[#2bff6e] hover:underline"
              >
                <ReceiptText className="h-3.5 w-3.5" />
                <span>{zh ? "查看全部" : "View all"}</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="space-y-2">
              {(kenyaCheckouts.length > 0 ? kenyaCheckouts : checkouts).slice(0, 3).map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between border-b border-white/6 pb-2 text-xs last:border-b-0 last:pb-0"
                >
                  <span className="max-w-[190px] truncate text-[#f5f8f6]">{c.skuDescription}</span>
                  <span className="font-mono-code text-[#2bff6e]">
                    {c.localCurrency} {c.localAmount.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
