/**
 * ARCHITECTURE:
 *   ROLE: Dedicated layout for the Bond Investor portal (/investor/*) with Navigation Drawer (Dashboard, sUSD Wallet, History & Performance, Settings) and prominent CKB Wallet Connect.
 *   CALLED BY: Next.js App Router for /investor/*.
 *   CALLS: PortalShell, RoleAuthGate, SilkRailContext.
 *   ASSETS & STATE: Gates investor routes behind RoleAuthGate; removes USD bank payouts and focuses strictly on sUSD pooled bonds (5-50 businesses).
 *   SECURITY INVARIANT: Investors only participate in diversified risk-matched pools; CKB sUSD deposits/withdrawals are available anytime.
 */

"use client";

import React, { Suspense } from "react";
import { Layers, LineChart, Settings, Wallet } from "lucide-react";
import { PortalShell, type PortalNavItem } from "../../components/PortalShell";
import { RoleAuthGate } from "../../components/RoleAuthGate";
import { useSilkRail } from "../../context/SilkRailContext";

const INVESTOR_NAV: PortalNavItem[] = [
  { href: "/investor", labelEn: "Pooled Bonds", labelZh: "债券池市场", icon: Layers },
  { href: "/investor/wallet", labelEn: "sUSD Wallet", labelZh: "sUSD 钱包", icon: Wallet },
  {
    href: "/investor/history",
    labelEn: "History & Performance",
    labelZh: "历史与收益表现",
    icon: LineChart,
  },
  { href: "/investor/settings", labelEn: "Settings", labelZh: "账户设置", icon: Settings },
];

export default function InvestorLayout({ children }: { children: React.ReactNode }) {
  const { sessions, hydrated } = useSilkRail();

  return (
    <PortalShell
      role="investor"
      portalLabelEn="Investor Portal"
      portalLabelZh="债券投资人工作台"
      navItems={INVESTOR_NAV}
      showWalletProminent
    >
      {!hydrated ? (
        <div className="py-16 text-center text-sm text-[#92a099]">Loading investor desk…</div>
      ) : sessions.investor ? (
        children
      ) : (
        <Suspense
          fallback={<div className="py-16 text-center text-sm text-[#92a099]">Loading sign-in…</div>}
        >
          <RoleAuthGate role="investor" />
        </Suspense>
      )}
    </PortalShell>
  );
}
