/**
 * ARCHITECTURE:
 *   ROLE: Dedicated layout for the African Retail Merchant / Importer portal (/merchant/*) with minimalist navigation and role auth gate.
 *   CALLED BY: Next.js App Router for /merchant, /merchant/transactions, /merchant/loans, /merchant/pay-supplier.
 *   CALLS: PortalShell, RoleAuthGate, SilkRailContext.
 *   ASSETS & STATE: Gates merchant routes behind RoleAuthGate until merchant session is active; exposes 4 focused navigation destinations.
 *   SECURITY INVARIANT: Scopes UI strictly to Kenya M-Pesa retail merchant operations (no investor pool controls or exporter payout releases mixed in).
 */

"use client";

import React, { Suspense } from "react";
import { ArrowUpRight, Banknote, LayoutDashboard, ReceiptText } from "lucide-react";
import { PortalShell, type PortalNavItem } from "../../components/PortalShell";
import { RoleAuthGate } from "../../components/RoleAuthGate";
import { useSilkRail } from "../../context/SilkRailContext";

const MERCHANT_NAV: PortalNavItem[] = [
  { href: "/merchant", labelEn: "Dashboard", labelZh: "概览收银", icon: LayoutDashboard },
  {
    href: "/merchant/transactions",
    labelEn: "Transactions",
    labelZh: "交易记录",
    icon: ReceiptText,
  },
  { href: "/merchant/loans", labelEn: "Loans", labelZh: "补货贷款", icon: Banknote },
  {
    href: "/merchant/pay-supplier",
    labelEn: "Pay Supplier",
    labelZh: "支付工厂",
    icon: ArrowUpRight,
  },
];

export default function MerchantLayout({ children }: { children: React.ReactNode }) {
  const { sessions, hydrated } = useSilkRail();

  return (
    <PortalShell
      role="merchant"
      portalLabelEn="Merchant Portal"
      portalLabelZh="非洲商户工作台"
      navItems={MERCHANT_NAV}
    >
      {!hydrated ? (
        <div className="py-16 text-center text-sm text-[#92a099]">Loading merchant workspace…</div>
      ) : sessions.merchant ? (
        children
      ) : (
        <Suspense
          fallback={<div className="py-16 text-center text-sm text-[#92a099]">Loading sign-in…</div>}
        >
          <RoleAuthGate role="merchant" />
        </Suspense>
      )}
    </PortalShell>
  );
}
