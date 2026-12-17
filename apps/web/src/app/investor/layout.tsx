/**
 * ARCHITECTURE:
 *   ROLE: Dedicated layout for the Bond Investor portal (/investor/*) featuring prominent CKB CCC Wallet Connect and minimalist pool/bond navigation.
 *   CALLED BY: Next.js App Router for /investor, /investor/bonds, /investor/yield.
 *   CALLS: PortalShell, RoleAuthGate, SilkRailContext.
 *   ASSETS & STATE: Gates investor routes behind RoleAuthGate until investor session is active; connects directly to CCC Testnet wallets.
 *   SECURITY INVARIANT: Surfaces investor capital deployment, <=5% diversification metrics, and real-time yield accrual without mixing retail POS forms.
 */

"use client";

import React, { Suspense } from "react";
import { Layers, LineChart, ShieldCheck } from "lucide-react";
import { PortalShell, type PortalNavItem } from "../../components/PortalShell";
import { RoleAuthGate } from "../../components/RoleAuthGate";
import { useSilkRail } from "../../context/SilkRailContext";

const INVESTOR_NAV: PortalNavItem[] = [
  {
    href: "/investor",
    labelEn: "Portfolio & Pools",
    labelZh: "组合与债池",
    icon: Layers,
  },
  {
    href: "/investor/bonds",
    labelEn: "Merchant Bonds",
    labelZh: "商户债券市场",
    icon: ShieldCheck,
  },
  {
    href: "/investor/yield",
    labelEn: "Yield Ledger",
    labelZh: "实时收益流水",
    icon: LineChart,
  },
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
