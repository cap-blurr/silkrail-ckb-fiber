/**
 * ARCHITECTURE:
 *   ROLE: Shared minimalist obsidian workspace chrome (top navbar, role-specific navigation, EN/中文 toggle, CCC Wallet connect, discreet On-Chain Proof pill, and session menu) for Merchant, Exporter, and Investor portals.
 *   CALLED BY: apps/web/src/app/merchant/layout.tsx, exporter/layout.tsx, investor/layout.tsx.
 *   CALLS: next/navigation (usePathname), next/link, @ckb-ccc/connector-react (ccc.useCcc), SilkRailContext, BlackGalaxyBackdrop.
 *   ASSETS & STATE: Reads active role session, cluster health, and X-Ray count; renders only the navigation items relevant to the active portal.
 *   SECURITY INVARIANT: Never mixes unrelated portal controls into another role's primary navigation; keeps wallet connection non-blocking for Merchant/Exporter.
 */

"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ccc } from "@ckb-ccc/connector-react";
import {
  Activity,
  LogOut,
  RefreshCw,
  Wallet,
} from "lucide-react";
import type { PortalRole } from "@silkrail/shared";
import { useSilkRail } from "../context/SilkRailContext";
import { BlackGalaxyBackdrop } from "./BlackGalaxyBackdrop";

export interface PortalNavItem {
  href: string;
  labelEn: string;
  labelZh: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface Props {
  role: PortalRole;
  portalLabelEn: string;
  portalLabelZh: string;
  navItems: PortalNavItem[];
  showWalletProminent?: boolean;
  children: React.ReactNode;
}

export function PortalShell({
  role,
  portalLabelEn,
  portalLabelZh,
  navItems,
  showWalletProminent = false,
  children,
}: Props) {
  const pathname = usePathname();
  const { open, disconnect, wallet, signerInfo } = ccc.useCcc();
  const {
    lang,
    setLang,
    sessions,
    signOut,
    setXrayOpen,
    health,
    apiOnline,
    xrayEvents,
    loading,
    refreshAll,
  } = useSilkRail();

  const account = sessions[role];
  const onlineNodes = health?.cluster.nodes.filter((n) => n.online).length ?? 0;

  return (
    <div className="min-h-screen text-[#f5f8f6]">
      <BlackGalaxyBackdrop calm />

      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#030504]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand + Active Portal Badge */}
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-lg border border-[#39ff14]/50 bg-[#050806]">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M2 11.5L14 4.5M2 7.5L10 3M6 13L14 8.5"
                    stroke="#39FF14"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              <span className="font-display text-lg font-semibold tracking-tight text-[#f5f8f6]">
                SilkRail
              </span>
            </Link>
            <span className="hidden h-4 w-px bg-white/15 sm:inline-block" />
            <span className="rounded-full border border-[#39ff14]/35 bg-[#39ff14]/10 px-2.5 py-0.5 text-xs font-medium text-[#2bff6e]">
              {lang === "zh" ? portalLabelZh : portalLabelEn}
            </span>
          </div>

          {/* Right Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Bilingual Toggle */}
            <div
              className="inline-flex rounded-full border border-white/14 bg-white/[0.03] p-0.5"
              role="group"
              aria-label="Language switch"
            >
              <button
                type="button"
                onClick={() => setLang("en")}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                  lang === "en" ? "bg-[#39ff14]/18 text-[#39ff14]" : "text-[#b4c0b9] hover:text-white"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang("zh")}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                  lang === "zh" ? "bg-[#39ff14]/18 text-[#39ff14]" : "text-[#b4c0b9] hover:text-white"
                }`}
              >
                中文
              </button>
            </div>

            {/* Refresh */}
            <button
              type="button"
              onClick={() => void refreshAll()}
              title={lang === "zh" ? "刷新链上与节点状态" : "Refresh live chain state"}
              className="rounded-full border border-white/14 bg-white/[0.03] p-2 text-[#b4c0b9] transition hover:border-[#39ff14]/45 hover:text-white"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>

            {/* Discreet On-Chain Proof / X-Ray Trigger */}
            <button
              type="button"
              onClick={() => setXrayOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/14 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-[#b4c0b9] transition hover:border-[#39ff14]/45 hover:text-white"
            >
              <Activity className="h-3.5 w-3.5 text-[#39ff14]" />
              <span>{lang === "zh" ? "链上验证" : "On-Chain Proof"}</span>
              <span className="font-mono-code rounded-full bg-white/10 px-1.5 py-0.5 text-[11px] text-[#f5f8f6]">
                {onlineNodes}/3 · {xrayEvents.length}
              </span>
            </button>

            {/* CCC Wallet Connect */}
            {signerInfo ? (
              <button
                type="button"
                onClick={disconnect}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#39ff14]/45 bg-[#39ff14]/12 px-3 py-1.5 text-xs font-semibold text-[#2bff6e] transition hover:bg-[#39ff14]/20"
              >
                <Wallet className="h-3.5 w-3.5" />
                <span>{wallet?.name ?? "CKB Connected"}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={open}
                className={
                  showWalletProminent
                    ? "sr-btn-neon rounded-full px-3.5 py-1.5 text-xs"
                    : "sr-btn-ghost rounded-full px-3 py-1.5 text-xs"
                }
              >
                <Wallet className="h-3.5 w-3.5" />
                <span>{lang === "zh" ? "连接 CKB 钱包" : "Connect Wallet"}</span>
              </button>
            )}

            {/* Active Session & Sign Out */}
            {account && (
              <div className="flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.03] py-1 pl-3 pr-1.5 text-xs">
                <span className="max-w-[140px] truncate text-[#f5f8f6]">{account.companyName}</span>
                <button
                  type="button"
                  onClick={() => signOut(role)}
                  title={lang === "zh" ? "退出当前工作台" : "Sign out"}
                  className="rounded-full p-1 text-[#92a099] transition hover:bg-white/10 hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Clean Role-Specific Sub-Navigation */}
        {account && (
          <div className="border-t border-white/8">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 overflow-x-auto px-4 sm:px-6">
              <nav className="flex items-center gap-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-3 text-sm font-medium transition ${
                        active
                          ? "border-[#39ff14] text-[#f5f8f6]"
                          : "border-transparent text-[#92a099] hover:text-[#f5f8f6]"
                      }`}
                    >
                      <Icon className={`h-4 w-4 ${active ? "text-[#39ff14]" : ""}`} />
                      <span>{lang === "zh" ? item.labelZh : item.labelEn}</span>
                    </Link>
                  );
                })}
              </nav>

              <Link
                href="/"
                className="shrink-0 text-xs text-[#92a099] transition hover:text-[#f5f8f6]"
              >
                {lang === "zh" ? "切换角色门户 →" : "Switch portal →"}
              </Link>
            </div>
          </div>
        )}
      </header>

      {!apiOnline && (
        <div className="border-b border-amber-400/30 bg-amber-400/10 px-4 py-2 text-center text-xs text-amber-200">
          {lang === "zh"
            ? "后端 API (http://localhost:4000) 尚未连接 — 请启动 apps/api 以执行实时链上与 Fiber 结算。"
            : "Backend API (http://localhost:4000) is offline — start apps/api to run live CKB & Fiber settlements."}
        </div>
      )}

      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6">{children}</main>
    </div>
  );
}
