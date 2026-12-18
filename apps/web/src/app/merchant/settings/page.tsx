/**
 * ARCHITECTURE:
 *   ROLE: Merchant Portal Settings page (/merchant/settings) inside the Merchant Navigation Drawer showing business identity, live M-Pesa Daraja status, CKB/Fiber wallet info, and auto-repay status.
 *   CALLED BY: Next.js App Router at /merchant/settings inside merchant/layout.tsx.
 *   CALLS: SilkRailContext (sessions, health, liveBonds, credit).
 *   ASSETS & STATE: Read-only operational profile and adapter verification panel for the merchant counter.
 *   SECURITY INVARIANT: Never exposes raw API keys or private keys in browser state.
 */

"use client";

import React from "react";
import { CheckCircle2, Settings, ShieldCheck, Smartphone, Wallet } from "lucide-react";
import { useSilkRail } from "../../../context/SilkRailContext";

export default function MerchantSettingsPage() {
  const { sessions, health, liveBonds, credit } = useSilkRail();
  const merchant = sessions.merchant;
  const merchantWallet = health?.wallets?.find((w) => w.role === "merchant");
  const activeBond = liveBonds.find((b) => b.status === 1 && b.repaidUsdCents < b.principalUsdCents);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <p className="font-mono-code text-xs uppercase tracking-wider text-[#2bff6e]">
          MERCHANT CONFIGURATION
        </p>
        <h1 className="font-display mt-1 flex items-center gap-2 text-2xl font-medium text-[#f5f8f6]">
          <Settings className="h-5 w-5 text-[#39ff14]" />
          <span>Settings</span>
        </h1>
      </div>

      <section className="sr-panel-calm space-y-4 rounded-2xl p-6 text-sm">
        <h2 className="font-display text-base font-medium text-[#f5f8f6]">Business Profile</h2>
        <div className="grid grid-cols-1 gap-3 border-t border-white/10 pt-4 text-xs sm:grid-cols-2">
          <div>
            <div className="text-[#92a099]">Business Name</div>
            <div className="mt-1 font-medium text-[#f5f8f6]">{merchant?.companyName ?? "Luthuli Tech Hub Ltd"}</div>
          </div>
          <div>
            <div className="text-[#92a099]">Account Email</div>
            <div className="mt-1 font-mono-code text-[#f5f8f6]">{merchant?.email ?? "merchant@silkrail.demo"}</div>
          </div>
          <div>
            <div className="text-[#92a099]">Country &amp; Corridor</div>
            <div className="mt-1 text-[#f5f8f6]">{merchant?.country ?? "Kenya"} · KES M-Pesa</div>
          </div>
          <div>
            <div className="text-[#92a099]">Tax ID / KRA PIN</div>
            <div className="mt-1 font-mono-code text-[#f5f8f6]">{merchant?.taxId ?? "P051948271K"}</div>
          </div>
        </div>
      </section>

      <section className="sr-panel-calm space-y-4 rounded-2xl p-6 text-xs">
        <h2 className="font-display text-base font-medium text-[#f5f8f6]">Connected Settlement Rails</h2>
        <div className="space-y-3 border-t border-white/10 pt-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[#b4c0b9]">
              <Smartphone className="h-4 w-4 text-[#39ff14]" />
              <span>M-Pesa STK Push Gateway</span>
            </div>
            <span className="inline-flex items-center gap-1 font-mono-code text-[#2bff6e]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {health?.adapters?.mpesaProvider ?? "SAFARICOM_DARAJA"}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[#b4c0b9]">
              <Wallet className="h-4 w-4 text-[#39ff14]" />
              <span>CKB / Fiber Merchant Address</span>
            </div>
            <span className="font-mono-code max-w-[260px] truncate text-[#f5f8f6]">
              {merchantWallet?.address ?? "Connected on CKB Testnet"}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[#b4c0b9]">
              <ShieldCheck className="h-4 w-4 text-[#39ff14]" />
              <span>Working Capital Auto-Repay</span>
            </div>
            <span className="font-mono-code text-[#f5f8f6]">
              {activeBond
                ? `Active (${credit?.riskModel?.recommendedSweepPct ?? 15}% POS auto-slice)`
                : "Inactive (0% deducted)"}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
