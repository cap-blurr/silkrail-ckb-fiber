/**
 * ARCHITECTURE:
 *   ROLE: Shared minimalist obsidian workspace chrome with collapsible Navigation Drawer, EN/中文 toggle, CCC Wallet connect, discreet On-Chain Proof pill, and role session controls for Merchant, Exporter, and Investor portals.
 *   CALLED BY: apps/web/src/app/merchant/layout.tsx, exporter/layout.tsx, investor/layout.tsx.
 *   CALLS: next/navigation (usePathname), next/link, @ckb-ccc/connector-react (ccc.useCcc), SilkRailContext, BlackGalaxyBackdrop.
 *   ASSETS & STATE: Reads active role session, cluster health, and X-Ray count; renders a clean slide-out/collapsible Navigation Drawer scoped strictly to the active portal.
 *   SECURITY INVARIANT: Never mixes unrelated portal controls into another role's navigation; keeps wallet connection non-blocking for Merchant/Exporter.
 */

"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ccc } from "@ckb-ccc/connector-react";
import {
  Activity,
  ArrowLeftRight,
  LogOut,
  Menu,
  PanelLeftClose,
  RefreshCw,
  Wallet,
  X,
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

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);

  const account = sessions[role];
  const onlineNodes = health?.cluster.nodes.filter((n) => n.online).length ?? 0;

  return (
    <div className="min-h-screen text-[#f5f8f6]">
      <BlackGalaxyBackdrop calm />

      {/* Minimalist Top Bar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#030504]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Left: Drawer Trigger + Brand */}
          <div className="flex items-center gap-3">
            {account && (
              <>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(true)}
                  aria-label="Open navigation menu"
                  className="grid h-9 w-9 place-items-center rounded-xl border border-white/12 bg-white/[0.03] text-[#b4c0b9] transition hover:border-[#39ff14]/45 hover:text-white lg:hidden"
                >
                  <Menu className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDesktopCollapsed((c) => !c)}
                  aria-label="Toggle navigation drawer"
                  className="hidden h-9 w-9 place-items-center rounded-xl border border-white/12 bg-white/[0.03] text-[#b4c0b9] transition hover:border-[#39ff14]/45 hover:text-white lg:grid"
                >
                  {desktopCollapsed ? (
                    <Menu className="h-4 w-4" />
                  ) : (
                    <PanelLeftClose className="h-4 w-4" />
                  )}
                </button>
              </>
            )}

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
            <span className="hidden rounded-full border border-[#39ff14]/35 bg-[#39ff14]/10 px-2.5 py-0.5 text-xs font-medium text-[#2bff6e] sm:inline-block">
              {lang === "zh" ? portalLabelZh : portalLabelEn}
            </span>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2">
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

            <button
              type="button"
              onClick={() => void refreshAll()}
              title={lang === "zh" ? "刷新链上与节点状态" : "Refresh live chain state"}
              className="rounded-full border border-white/14 bg-white/[0.03] p-2 text-[#b4c0b9] transition hover:border-[#39ff14]/45 hover:text-white"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>

            <button
              type="button"
              onClick={() => setXrayOpen(true)}
              className="hidden items-center gap-1.5 rounded-full border border-white/14 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-[#b4c0b9] transition hover:border-[#39ff14]/45 hover:text-white sm:inline-flex"
            >
              <Activity className="h-3.5 w-3.5 text-[#39ff14]" />
              <span>{lang === "zh" ? "链上验证" : "On-Chain Proof"}</span>
              <span className="font-mono-code rounded-full bg-white/10 px-1.5 py-0.5 text-[11px] text-[#f5f8f6]">
                {onlineNodes}/3 · {xrayEvents.length}
              </span>
            </button>

            {signerInfo ? (
              <button
                type="button"
                onClick={disconnect}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#39ff14]/45 bg-[#39ff14]/12 px-3 py-1.5 text-xs font-semibold text-[#2bff6e] transition hover:bg-[#39ff14]/20"
              >
                <Wallet className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{wallet?.name ?? "CKB Connected"}</span>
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
                <span className="hidden sm:inline">
                  {lang === "zh" ? "连接 CKB 钱包" : "Connect Wallet"}
                </span>
              </button>
            )}
          </div>
        </div>
      </header>

      {!apiOnline && (
        <div className="border-b border-amber-400/30 bg-amber-400/10 px-4 py-2 text-center text-xs text-amber-200">
          {lang === "zh"
            ? "后端 API 尚未连接 — 请检查服务状态。"
            : "Backend API is temporarily unreachable — click refresh to reconnect."}
        </div>
      )}

      {/* Mobile Slide-Over Navigation Drawer */}
      {account && mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Close navigation drawer"
            onClick={() => setMobileDrawerOpen(false)}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
          />
          <aside className="relative z-10 flex w-72 max-w-[82vw] flex-col justify-between border-r border-white/10 bg-[#050806] p-5">
            <div>
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div>
                  <div className="font-display text-base font-semibold text-[#f5f8f6]">SilkRail</div>
                  <div className="text-xs text-[#2bff6e]">
                    {lang === "zh" ? portalLabelZh : portalLabelEn}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="rounded-lg p-1.5 text-[#92a099] hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <nav className="mt-4 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileDrawerOpen(false)}
                      className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                        active
                          ? "border border-[#39ff14]/40 bg-[#39ff14]/12 text-[#f5f8f6]"
                          : "border border-transparent text-[#92a099] hover:bg-white/[0.04] hover:text-[#f5f8f6]"
                      }`}
                    >
                      <Icon className={`h-4 w-4 ${active ? "text-[#39ff14]" : ""}`} />
                      <span>{lang === "zh" ? item.labelZh : item.labelEn}</span>
                    </Link>
                  );
                })}
              </nav>
            </div>

            <div className="space-y-2 border-t border-white/10 pt-4">
              <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-xs">
                <div className="truncate font-medium text-[#f5f8f6]">{account.companyName}</div>
                <div className="truncate text-[11px] text-[#92a099]">{account.email}</div>
              </div>
              <Link
                href="/"
                onClick={() => setMobileDrawerOpen(false)}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-[#b4c0b9] transition hover:bg-white/[0.04] hover:text-white"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span>{lang === "zh" ? "切换角色门户" : "Switch Portal"}</span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  signOut(role);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-[#92a099] transition hover:bg-white/[0.04] hover:text-red-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{lang === "zh" ? "退出登录" : "Sign Out"}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Workspace Body: Desktop Collapsible Nav Drawer + Clean Content Stage */}
      <div className="mx-auto flex max-w-7xl">
        {account && !desktopCollapsed && (
          <aside className="hidden w-60 shrink-0 border-r border-white/8 bg-[#030504]/55 lg:block">
            <div className="sticky top-[61px] flex h-[calc(100vh-61px)] flex-col justify-between p-4">
              <nav className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                        active
                          ? "border border-[#39ff14]/40 bg-[#39ff14]/12 text-[#f5f8f6]"
                          : "border border-transparent text-[#92a099] hover:bg-white/[0.04] hover:text-[#f5f8f6]"
                      }`}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${active ? "text-[#39ff14]" : ""}`} />
                      <span className="truncate">{lang === "zh" ? item.labelZh : item.labelEn}</span>
                    </Link>
                  );
                })}
              </nav>

              <div className="space-y-2 border-t border-white/10 pt-4">
                <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 text-xs">
                  <div className="truncate font-medium text-[#f5f8f6]">{account.companyName}</div>
                  <div className="truncate text-[11px] text-[#92a099]">{account.email}</div>
                </div>
                <Link
                  href="/"
                  className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-[#b4c0b9] transition hover:bg-white/[0.04] hover:text-white"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  <span>{lang === "zh" ? "切换角色门户" : "Switch Portal"}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => signOut(role)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-[#92a099] transition hover:bg-white/[0.04] hover:text-red-300"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{lang === "zh" ? "退出登录" : "Sign Out"}</span>
                </button>
              </div>
            </div>
          </aside>
        )}

        <main className="min-w-0 flex-1 px-4 py-7 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
