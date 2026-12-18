/**
 * ARCHITECTURE:
 *   ROLE: Investor CKB sUSD Wallet page (/investor/wallet) enabling instant Deposit & Withdraw of sUSD to/from connected CKB wallets anytime with full transfer ledger.
 *   CALLED BY: Next.js App Router at /investor/wallet inside investor/layout.tsx.
 *   CALLS: apps/web/src/lib/api.ts (depositInvestorSUsd, withdrawInvestorSUsd), @ckb-ccc/connector-react, SilkRailContext.
 *   ASSETS & STATE: Manages investor sUSD liquidity available for pooled bond allocations and withdrawals back to CKB L1 addresses.
 *   SECURITY INVARIANT: Strictly sUSD / CKB wallet rails (zero USD bank payouts); validates positive amounts & available withdrawal balance.
 */

"use client";

import React, { useEffect, useState } from "react";
import { ccc } from "@ckb-ccc/connector-react";
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, Loader2, Wallet } from "lucide-react";
import { useSilkRail } from "../../../context/SilkRailContext";
import { api } from "../../../lib/api";

export default function InvestorWalletPage() {
  const { open, signerInfo } = ccc.useCcc();
  const signer = ccc.useSigner();
  const { pools, refreshAll } = useSilkRail();
  const wallet = pools?.wallet;

  const [mode, setMode] = useState<"DEPOSIT" | "WITHDRAW">("DEPOSIT");
  const [amount, setAmount] = useState(1000);
  const [ckbAddress, setCkbAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!signer) return;
    void signer
      .getRecommendedAddress()
      .then((addr) => setCkbAddress(addr))
      .catch(() => {});
  }, [signer]);

  useEffect(() => {
    if (!ckbAddress && wallet?.ckbAddress) {
      setCkbAddress(wallet.ckbAddress);
    }
  }, [ckbAddress, wallet?.ckbAddress]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!Number.isFinite(amount) || amount < 10) {
      setError("Minimum transfer amount is $10.00 sUSD.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "DEPOSIT") {
        await api.depositInvestorSUsd({ amountSUsd: amount, ckbAddress: ckbAddress.trim() || undefined });
        setNotice(`Deposited $${amount.toLocaleString()} sUSD into your SilkRail Investor Account.`);
      } else {
        await api.withdrawInvestorSUsd({ amountSUsd: amount, ckbAddress: ckbAddress.trim() || undefined });
        setNotice(`Withdrew $${amount.toLocaleString()} sUSD to your CKB wallet.`);
      }
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-code text-xs uppercase tracking-wider text-[#2bff6e]">
            CKB STABLECOIN TREASURY · sUSD
          </p>
          <h1 className="font-display mt-1 text-2xl font-medium text-[#f5f8f6]">
            sUSD Wallet (Deposit &amp; Withdraw)
          </h1>
        </div>
        {!signerInfo && (
          <button type="button" onClick={open} className="sr-btn-ghost rounded-xl px-4 py-2 text-xs">
            <Wallet className="h-3.5 w-3.5 text-[#39ff14]" />
            <span>Connect CKB Wallet</span>
          </button>
        )}
      </div>

      {/* Balance Card */}
      <section className="sr-panel rounded-2xl p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <div className="text-xs text-[#92a099]">Available sUSD Balance</div>
            <div className="font-mono-code mt-1.5 text-3xl font-semibold text-[#39ff14]">
              ${((wallet?.availableSUsdCents ?? 0) / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#92a099]">Total Deposited</div>
            <div className="font-mono-code mt-1.5 text-xl font-semibold text-[#f5f8f6]">
              ${((wallet?.totalDepositedSUsdCents ?? 0) / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#92a099]">Total Withdrawn</div>
            <div className="font-mono-code mt-1.5 text-xl font-semibold text-[#f5f8f6]">
              ${((wallet?.totalWithdrawnSUsdCents ?? 0) / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
          </div>
        </div>
      </section>

      {/* Deposit / Withdraw Form */}
      <section className="sr-panel-calm rounded-2xl p-6">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setMode("DEPOSIT")}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold transition ${
              mode === "DEPOSIT"
                ? "bg-[#39ff14] text-[#021405]"
                : "border border-white/14 bg-white/[0.03] text-[#b4c0b9] hover:text-white"
            }`}
          >
            <ArrowDownLeft className="h-4 w-4" />
            <span>Deposit sUSD</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("WITHDRAW")}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold transition ${
              mode === "WITHDRAW"
                ? "bg-[#39ff14] text-[#021405]"
                : "border border-white/14 bg-white/[0.03] text-[#b4c0b9] hover:text-white"
            }`}
          >
            <ArrowUpRight className="h-4 w-4" />
            <span>Withdraw to CKB Wallet</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs text-[#b4c0b9]">Amount (sUSD)</label>
            <input
              type="number"
              required
              min={10}
              step={10}
              value={Number.isFinite(amount) ? amount : ""}
              onChange={(e) => setAmount(e.target.value === "" ? Number.NaN : Number(e.target.value))}
              className="sr-input font-mono-code text-lg"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs text-[#b4c0b9]">
              {mode === "DEPOSIT" ? "Source CKB Wallet Address" : "Destination CKB Wallet Address"}
            </label>
            <input
              value={ckbAddress}
              onChange={(e) => setCkbAddress(e.target.value)}
              placeholder="ckt1q..."
              className="sr-input font-mono-code text-xs"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}
          {notice && (
            <div className="flex items-center gap-2 rounded-xl border border-[#39ff14]/40 bg-[#39ff14]/10 px-4 py-2.5 text-xs text-[#eafff0]">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#39ff14]" />
              <span>{notice}</span>
            </div>
          )}

          <button type="submit" disabled={busy} className="sr-btn-neon w-full rounded-xl px-5 py-3 text-sm font-semibold">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>
              {mode === "DEPOSIT"
                ? `Deposit $${(Number.isFinite(amount) ? amount : 0).toLocaleString()} sUSD`
                : `Withdraw $${(Number.isFinite(amount) ? amount : 0).toLocaleString()} sUSD to CKB`}
            </span>
          </button>
        </form>
      </section>

      {/* Recent Wallet Activity */}
      <section className="sr-panel-calm overflow-hidden rounded-2xl">
        <div className="border-b border-white/10 px-5 py-4 text-sm font-medium text-[#f5f8f6]">
          Wallet Activity
        </div>
        <div className="divide-y divide-white/8">
          {(wallet?.transactions ?? []).slice(0, 12).map((tx) => {
            const isCredit = tx.type === "DEPOSIT" || tx.type === "COUPON_CREDIT";
            return (
              <div key={tx.id} className="flex items-center justify-between gap-4 px-5 py-3.5 text-xs">
                <div>
                  <div className="font-medium text-[#f5f8f6]">{tx.note}</div>
                  <div className="font-mono-code mt-0.5 text-[11px] text-[#92a099]">
                    {new Date(tx.timestamp).toLocaleString()} · {tx.type}
                  </div>
                </div>
                <div className="text-right">
                  <div className={`font-mono-code font-semibold ${isCredit ? "text-[#2bff6e]" : "text-[#f5f8f6]"}`}>
                    {isCredit ? "+" : "-"}${(tx.amountSUsdCents / 100).toFixed(2)} sUSD
                  </div>
                  <div className="font-mono-code text-[11px] text-[#92a099]">
                    Bal: ${(tx.balanceAfterSUsdCents / 100).toFixed(2)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
