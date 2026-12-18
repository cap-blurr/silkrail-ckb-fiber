/**
 * ARCHITECTURE:
 *   ROLE: Investor Portal Settings page (/investor/settings) inside the Investor Nav Drawer.
 *   CALLED BY: Next.js App Router at /investor/settings inside investor/layout.tsx.
 *   CALLS: SilkRailContext (sessions, pools).
 *   ASSETS & STATE: Shows investor identity, connected CKB address, and sUSD settlement defaults.
 *   SECURITY INVARIANT: No USD bank payouts or private keys exposed.
 */

"use client";

import React from "react";
import { Settings, ShieldCheck, Wallet } from "lucide-react";
import { useSilkRail } from "../../../context/SilkRailContext";

export default function InvestorSettingsPage() {
  const { sessions, pools } = useSilkRail();
  const inv = sessions.investor;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <p className="font-mono-code text-xs uppercase tracking-wider text-[#2bff6e]">
          INVESTOR ACCOUNT
        </p>
        <h1 className="font-display mt-1 flex items-center gap-2 text-2xl font-medium text-[#f5f8f6]">
          <Settings className="h-5 w-5 text-[#39ff14]" />
          <span>Settings</span>
        </h1>
      </div>

      <section className="sr-panel-calm space-y-4 rounded-2xl p-6 text-xs">
        <h2 className="font-display text-base font-medium text-[#f5f8f6]">Investor Profile</h2>
        <div className="grid grid-cols-1 gap-3 border-t border-white/10 pt-4 sm:grid-cols-2">
          <div>
            <div className="text-[#92a099]">Desk / Name</div>
            <div className="mt-1 font-medium text-[#f5f8f6]">{inv?.companyName ?? "SilkRail Capital Desk"}</div>
          </div>
          <div>
            <div className="text-[#92a099]">Email</div>
            <div className="font-mono-code mt-1 text-[#f5f8f6]">{inv?.email ?? "investor@silkrail.demo"}</div>
          </div>
        </div>
      </section>

      <section className="sr-panel-calm space-y-3 rounded-2xl p-6 text-xs">
        <h2 className="font-display text-base font-medium text-[#f5f8f6]">sUSD Settlement Wallet</h2>
        <div className="flex items-center justify-between border-t border-white/10 pt-4">
          <div className="flex items-center gap-2 text-[#b4c0b9]">
            <Wallet className="h-4 w-4 text-[#39ff14]" />
            <span>CKB Testnet Address</span>
          </div>
          <span className="font-mono-code max-w-[260px] truncate text-[#f5f8f6]">
            {pools?.wallet?.ckbAddress ?? "Not linked"}
          </span>
        </div>
        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-2 text-[#b4c0b9]">
            <ShieldCheck className="h-4 w-4 text-[#39ff14]" />
            <span>Pool Risk Safeguard</span>
          </div>
          <span className="font-mono-code text-[#2bff6e]">5–50 SME Pooled Bonds Only</span>
        </div>
      </section>
    </div>
  );
}
