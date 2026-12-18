/**
 * ARCHITECTURE:
 *   ROLE: Dedicated layout for the Wholesale Chinese Exporter portal (/exporter/*) with collapsible Navigation Drawer (Dashboard, Compliance & Invoices, USD Bank Payouts, Settings) and bilingual EN | 中文 toggle.
 *   CALLED BY: Next.js App Router for /exporter/*.
 *   CALLS: PortalShell, RoleAuthGate, SilkRailContext.
 *   ASSETS & STATE: Gates exporter routes behind RoleAuthGate; preserves English default with instant 简体中文 switch.
 *   SECURITY INVARIANT: Surfaces only exporter escrow tracking, SAFE 1039/0110 compliance documents, and clean HK/Mainland USD payouts.
 */

"use client";

import React, { Suspense } from "react";
import { FileCheck2, Landmark, PackageCheck, Settings } from "lucide-react";
import { PortalShell, type PortalNavItem } from "../../components/PortalShell";
import { RoleAuthGate } from "../../components/RoleAuthGate";
import { useSilkRail } from "../../context/SilkRailContext";

const EXPORTER_NAV: PortalNavItem[] = [
  { href: "/exporter", labelEn: "Dashboard", labelZh: "概览与货款", icon: PackageCheck },
  {
    href: "/exporter/compliance",
    labelEn: "Compliance & Invoices",
    labelZh: "合规单据",
    icon: FileCheck2,
  },
  {
    href: "/exporter/payouts",
    labelEn: "USD Bank Payouts",
    labelZh: "美元银行汇款",
    icon: Landmark,
  },
  { href: "/exporter/settings", labelEn: "Settings", labelZh: "账户设置", icon: Settings },
];

export default function ExporterLayout({ children }: { children: React.ReactNode }) {
  const { sessions, hydrated } = useSilkRail();

  return (
    <PortalShell
      role="exporter"
      portalLabelEn="Exporter Portal"
      portalLabelZh="中国出口商工作台"
      navItems={EXPORTER_NAV}
    >
      {!hydrated ? (
        <div className="py-16 text-center text-sm text-[#92a099]">Loading exporter desk…</div>
      ) : sessions.exporter ? (
        children
      ) : (
        <Suspense
          fallback={<div className="py-16 text-center text-sm text-[#92a099]">Loading sign-in…</div>}
        >
          <RoleAuthGate role="exporter" />
        </Suspense>
      )}
    </PortalShell>
  );
}
