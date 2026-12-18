/**
 * ARCHITECTURE:
 *   ROLE: SilkRail bilingual (EN | 中文) Landing Page & 3-Role Portal Gateway on Glossy Black Galaxy granite with OG borosilicate glass-silk S-curve braid.
 *   CALLED BY: Next.js App Router at route /.
 *   CALLS: SilkRailContext (lang, setLang, health, pools, setXrayOpen), BlackGalaxyBackdrop, BraidedSilkCanvas, next/link.
 *   ASSETS & STATE: Directs African Importers -> /merchant, Chinese Exporters -> /exporter, and Bond Investors -> /investor with signup/signin deep links.
 *   SECURITY INVARIANT: Uses honest docs/06 architecture disclosures (regulated fiat ramps + CKB L1 receipts/bonds + Fiber hold-invoice escrow); keeps Africa–China positioning in hero.
 */

"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { Activity, ArrowRight, Pause, Play } from "lucide-react";
import { BlackGalaxyBackdrop } from "../components/BlackGalaxyBackdrop";
import { BraidedSilkCanvas } from "../components/BraidedSilkCanvas";
import { HeroEarthSilkCanvas } from "../components/HeroEarthSilkCanvas";
import { useSilkRail } from "../context/SilkRailContext";

const BEAT_IDS: [string, string, string] = [
  "beat-importer",
  "beat-exporter",
  "beat-investor",
];

export default function LandingPage() {
  const { lang, setLang, setXrayOpen, health, pools, trades, xrayEvents } = useSilkRail();
  const [paused, setPaused] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const onlineNodes = health?.cluster.nodes.filter((n) => n.online).length ?? 0;
  const settledCount = trades.filter((t) => t.stage === "CKB_RECEIPT_ANCHORED").length;
  const totalImporters = pools?.totalBonds ?? 30;
  const zh = lang === "zh";

  return (
    <div className="min-h-screen text-[#f5f8f6]">
      <BlackGalaxyBackdrop paused={paused} />

      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-white/8 bg-[#030504]/75 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-7">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg border border-[#39ff14]/55 bg-[#050806]">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M2 11.5L14 4.5M2 7.5L10 3M6 13L14 8.5"
                  stroke="#39FF14"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <span className="font-display text-xl font-semibold tracking-tight text-[#f5f8f6]">
              SilkRail
            </span>
            <span className="border-l border-white/15 pl-2.5 text-xs text-[#b4c0b9]">丝路轨</span>
          </Link>

          <nav className="hidden items-center gap-7 text-sm text-[#b4c0b9] md:flex">
            <a href="#for-you" className="transition hover:text-white">
              {zh ? "选择工作台" : "Workspaces"}
            </a>
            <a href="#corridors" className="transition hover:text-white">
              {zh ? "贸易走廊" : "Corridors"}
            </a>
            <Link href="/merchant" className="transition hover:text-white">
              {zh ? "商户端" : "Merchant"}
            </Link>
            <Link href="/exporter" className="transition hover:text-white">
              {zh ? "出口商端" : "Exporter"}
            </Link>
            <Link href="/investor" className="transition hover:text-white">
              {zh ? "投资人端" : "Investor"}
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <div
              className="inline-flex rounded-full border border-white/15 bg-white/[0.03] p-0.5"
              role="group"
              aria-label="Language toggle"
            >
              <button
                type="button"
                onClick={() => setLang("en")}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                  !zh ? "bg-[#39ff14]/18 text-[#39ff14]" : "text-[#b4c0b9] hover:text-white"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang("zh")}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                  zh ? "bg-[#39ff14]/18 text-[#39ff14]" : "text-[#b4c0b9] hover:text-white"
                }`}
              >
                中文
              </button>
            </div>

            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              title={paused ? "Resume animations" : "Pause animations"}
              aria-label={paused ? "Resume animations" : "Pause animations"}
              className="grid h-8 w-8 place-items-center rounded-full border border-white/15 bg-white/[0.03] text-[#b4c0b9] transition hover:border-[#39ff14]/50 hover:text-white"
            >
              {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => setXrayOpen(true)}
              className="hidden items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-[#b4c0b9] transition hover:border-[#39ff14]/45 hover:text-white sm:inline-flex"
            >
              <Activity className="h-3.5 w-3.5 text-[#39ff14]" />
              <span>{zh ? "链上验证" : "On-Chain Proof"}</span>
              <span className="font-mono-code text-[11px] text-[#f5f8f6]">
                {onlineNodes}/3
              </span>
            </button>

            <a href="#for-you" className="sr-btn-neon rounded-full px-4 py-1.5 text-xs">
              {zh ? "立即开始" : "Get started"}
            </a>
          </div>
        </div>
      </header>

      {/* Hero Section (Modular, clean, Africa–China macro positioning + Starry Black/Neon Earth & Braided Silk Rings) */}
      <section className="mx-auto max-w-6xl px-5 pb-4 pt-10 sm:px-7 sm:pt-14">
        <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-6">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#39ff14]/30 bg-[#39ff14]/10 px-3 py-1 font-mono-code text-xs text-[#2bff6e]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#39ff14]" />
              <span>
                {zh
                  ? "AFRICA ↔ CHINA · 非中闭环贸易结算与营运资金"
                  : "AFRICA ↔ CHINA · CLOSED-LOOP TRADE SETTLEMENT & WORKING CAPITAL"}
              </span>
            </div>
            <h1 className="font-display text-4xl font-medium leading-[1.04] tracking-tight text-[#f5f8f6] sm:text-5xl lg:text-[3.35rem]">
              {zh
                ? "面向非中贸易的合规美元直结与周转资金闭环。"
                : "Direct USD settlement and working capital for Africa–China trade."}
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#b4c0b9]">
              {zh
                ? "非洲商户凭真实零售流水解锁补货融资，中国出口工厂经香港直收合规美元电汇，短期债券投资人从每日收银自动回款。"
                : "African merchants unlock restocking credit from verified daily sales, Chinese factories receive clean USD wires via Hong Kong, and short-term bondholders are repaid automatically at checkout."}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <a href="#for-you" className="sr-btn-neon rounded-full px-5 py-2.5 text-sm">
                <span>{zh ? "选择您的工作台" : "Choose your portal"}</span>
                <ArrowRight className="h-4 w-4" />
              </a>
              <button
                type="button"
                onClick={() => setXrayOpen(true)}
                className="sr-btn-ghost rounded-full px-5 py-2.5 text-sm"
              >
                <Activity className="h-4 w-4 text-[#39ff14]" />
                <span>
                  {zh
                    ? `查看链上证明 (${xrayEvents.length})`
                    : `Inspect Live Proofs (${xrayEvents.length})`}
                </span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <HeroEarthSilkCanvas paused={paused} zh={zh} />
          </div>
        </div>

        {/* Clean Live Protocol Readiness Strip (feeds directly into the 3-strand glass braid below) */}
        <div className="sr-panel relative mt-10 rounded-2xl px-6 py-5">
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            <div>
              <div className="font-mono-code text-xs text-[#92a099]">
                {zh ? "跨境结算费率" : "SETTLEMENT FX"}
              </div>
              <div className="font-mono-code mt-1 text-xl font-semibold text-[#2bff6e]">1.25%</div>
              <div className="mt-0.5 text-xs text-[#b4c0b9]">
                {zh ? "单次换汇 · 告别地下通道" : "Single crossing · Clean HK wire"}
              </div>
            </div>
            <div>
              <div className="font-mono-code text-xs text-[#92a099]">
                {zh ? "短期债券年化" : "SHORT-TERM BONDS"}
              </div>
              <div className="font-mono-code mt-1 text-xl font-semibold text-[#f5f8f6]">
                11.8%–19.2%
              </div>
              <div className="mt-0.5 text-xs text-[#b4c0b9]">
                {zh ? `${totalImporters} 家商户池 · 单户 ≤5%` : `${totalImporters} importers · ≤5% cap each`}
              </div>
            </div>
            <div>
              <div className="font-mono-code text-xs text-[#92a099]">
                {zh ? "托管防冻卡机制" : "ESCROW PROTECTION"}
              </div>
              <div className="font-mono-code mt-1 text-xl font-semibold text-[#f5f8f6]">100%</div>
              <div className="mt-0.5 text-xs text-[#b4c0b9]">
                {zh ? "Fiber 锁定 · 失败零 Gas 退回" : "Fiber Hold · 0-gas auto-refund"}
              </div>
            </div>
            <div>
              <div className="font-mono-code text-xs text-[#92a099]">
                {zh ? "测试网实时状态" : "LIVE TESTNET STATUS"}
              </div>
              <div className="font-mono-code mt-1 text-xl font-semibold text-[#2bff6e]">
                {onlineNodes}/3 Fiber
              </div>
              <div className="mt-0.5 text-xs text-[#b4c0b9]">
                {zh
                  ? `${settledCount} 笔链上回执 · CKB Type ID`
                  : `${settledCount} CKB receipts · Type ID active`}
              </div>
            </div>
          </div>
          {/* Optical braid feeder glow under bottom-left */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-1 left-[24px] h-2 w-24 -translate-x-1/2 rounded-full lg:left-[78px]"
            style={{
              background:
                "radial-gradient(ellipse at center, rgba(234,255,240,0.88) 0%, rgba(57,255,20,0.52) 45%, rgba(57,255,20,0) 78%)",
            }}
          />
        </div>
      </section>

      {/* SilkRail Is For You — Braided OG Borosilicate Glass S-Curve + 3 Direct Role Doors */}
      <section id="for-you" className="mx-auto max-w-6xl scroll-mt-20 px-5 pb-10 sm:px-7">
        <div ref={stageRef} className="relative w-full">
          <BraidedSilkCanvas
            stageRef={stageRef}
            beatIds={BEAT_IDS}
            paused={paused}
            rebuildKey={lang}
          />

          <div className="relative z-[3] pb-4 pl-14 pt-12 lg:pl-[176px]">
            <h2 className="font-display text-3xl font-medium tracking-tight text-[#f5f8f6] sm:text-5xl">
              {zh ? "丝路轨为您而建 —" : "SilkRail is for you —"}
            </h2>
          </div>

          {/* BEAT 1: African Importer / Retail Merchant (wrapped on LEFT) */}
          <div
            id="beat-importer"
            className="relative z-[3] pb-12 pl-14 pt-8 lg:pb-[150px] lg:pl-[176px] lg:pr-3 lg:pt-16"
          >
            <article className="sr-panel grid grid-cols-1 items-center gap-7 rounded-[22px] p-7 transition hover:border-[#39ff14]/45 lg:grid-cols-12 lg:p-9">
              <div className="lg:col-span-8">
                <div className="inline-flex items-center gap-2 font-mono-code text-xs text-[#2bff6e]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#39ff14]" />
                  <span>{zh ? "非洲进口商户 · AFRICAN IMPORTERS" : "AFRICAN IMPORTERS · 非洲进口商"}</span>
                </div>
                <h3 className="font-display mt-2.5 text-2xl font-medium leading-tight tracking-tight text-[#f5f8f6] sm:text-3xl">
                  {zh
                    ? "如果您是在非洲从中国进货的零售或进口商户。"
                    : "If you're a merchant in Africa importing from China."}
                </h3>
                <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-[#b4c0b9] sm:text-[15px]">
                  {zh
                    ? "门店一键向顾客发起收款，用真实销售流水申请免房产抵押补货贷款，直接向中国工厂支付美元。"
                    : "Prompt mobile checkout at the counter, unlock restocking loans from your verified sales history, and wire Chinese factories directly."}
                </p>
              </div>
              <div className="flex flex-col gap-3 border-t border-white/10 pt-5 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                <div className="font-mono-code text-xs text-[#f5f8f6]">
                  <span className="font-semibold text-[#2bff6e]">1.25%</span>{" "}
                  {zh ? "透明费率 · 无需房产抵押" : "flat FX · No land collateral"}
                </div>
                <Link
                  href="/merchant?mode=signup"
                  className="sr-btn-neon rounded-xl px-4 py-3 text-sm"
                >
                  <span>{zh ? "注册商户账号" : "Sign up as Merchant"}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/merchant?mode=signin"
                  className="text-center text-xs text-[#b4c0b9] transition hover:text-white"
                >
                  {zh ? "已有账号？" : "Already registered?"}{" "}
                  <strong className="font-medium text-[#f5f8f6] underline underline-offset-4">
                    {zh ? "直接登录" : "Sign in"}
                  </strong>
                </Link>
              </div>
            </article>
          </div>

          {/* BEAT 2: Chinese Electronics Exporter (wrapped on RIGHT) */}
          <div
            id="beat-exporter"
            className="relative z-[3] pb-12 pl-14 pt-6 lg:pb-[150px] lg:pl-3 lg:pr-[176px] lg:pt-16"
          >
            <article className="sr-panel grid grid-cols-1 items-center gap-7 rounded-[22px] p-7 transition hover:border-[#39ff14]/45 lg:grid-cols-12 lg:p-9">
              <div className="lg:col-span-8">
                <div className="inline-flex items-center gap-2 font-mono-code text-xs text-[#2bff6e]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#39ff14]" />
                  <span>{zh ? "中国出口工厂 · CHINESE EXPORTERS" : "CHINESE EXPORTERS · 中国出口商"}</span>
                </div>
                <h3 className="font-display mt-2.5 text-2xl font-medium leading-tight tracking-tight text-[#f5f8f6] sm:text-3xl">
                  {zh
                    ? "如果您是中国电子产品出口批发商或工厂。"
                    : "If you're a Chinese electronics exporter."}
                </h3>
                <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-[#b4c0b9] sm:text-[15px]">
                  {zh
                    ? "发货前通过香港银行直收合规美元电汇，100% 托管锁定与 SAFE 1039/0110 单据核验，远离 OTC 冻卡风险。"
                    : "Get paid in clean USD via Hong Kong bank wire before you ship—with locked escrow, SAFE 1039/0110 docs, avoiding P2P crypto freeze risk."}
                </p>
              </div>
              <div className="flex flex-col gap-3 border-t border-white/10 pt-5 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                <div className="font-mono-code text-xs text-[#f5f8f6]">
                  <span className="font-semibold text-[#2bff6e]">100%</span>{" "}
                  {zh ? "托管锁定 · 合规美元电汇" : "escrow · Clean USD wire"}
                </div>
                <Link
                  href="/exporter?mode=signup"
                  className="sr-btn-neon rounded-xl px-4 py-3 text-sm"
                >
                  <span>{zh ? "注册出口商账号" : "Sign up as Exporter"}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/exporter?mode=signin"
                  className="text-center text-xs text-[#b4c0b9] transition hover:text-white"
                >
                  {zh ? "已有账号？" : "Already registered?"}{" "}
                  <strong className="font-medium text-[#f5f8f6] underline underline-offset-4">
                    {zh ? "直接登录" : "Sign in"}
                  </strong>
                </Link>
              </div>
            </article>
          </div>

          {/* BEAT 3: Short-Term Bond Investor (wrapped on LEFT) */}
          <div
            id="beat-investor"
            className="relative z-[3] pb-12 pl-14 pt-6 lg:pb-16 lg:pl-[176px] lg:pr-3 lg:pt-16"
          >
            <article className="sr-panel grid grid-cols-1 items-center gap-7 rounded-[22px] p-7 transition hover:border-[#39ff14]/45 lg:grid-cols-12 lg:p-9">
              <div className="lg:col-span-8">
                <div className="inline-flex items-center gap-2 font-mono-code text-xs text-[#2bff6e]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#39ff14]" />
                  <span>{zh ? "短期债券投资人 · BOND INVESTORS" : "BOND INVESTORS · 债券投资人"}</span>
                </div>
                <h3 className="font-display mt-2.5 text-2xl font-medium leading-tight tracking-tight text-[#f5f8f6] sm:text-3xl">
                  {zh
                    ? "如果您是寻求真实贸易流水背书的短期债券投资人。"
                    : "If you're an investor seeking short-term, data-backed yield."}
                </h3>
                <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-[#b4c0b9] sm:text-[15px]">
                  {zh
                    ? "投资分散化 30–90 天非洲电子商户贸易债池，由门店每日真实零售收银自动归还本息。"
                    : "Fund verified African merchant restocks in diversified 30–90 day bond pools repaid automatically from daily retail sales."}
                </p>
              </div>
              <div className="flex flex-col gap-3 border-t border-white/10 pt-5 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                <div className="font-mono-code text-xs text-[#f5f8f6]">
                  <span className="font-semibold text-[#2bff6e]">11.8%–19.2%</span>{" "}
                  {zh ? "年化 · 单商户 ≤5%" : "APR · ≤5% per merchant"}
                </div>
                <Link
                  href="/investor?mode=signup"
                  className="sr-btn-neon rounded-xl px-4 py-3 text-sm"
                >
                  <span>{zh ? "注册投资人账号" : "Sign up as Investor"}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/investor?mode=signin"
                  className="text-center text-xs text-[#b4c0b9] transition hover:text-white"
                >
                  {zh ? "已有账号？" : "Already registered?"}{" "}
                  <strong className="font-medium text-[#f5f8f6] underline underline-offset-4">
                    {zh ? "直接登录" : "Sign in"}
                  </strong>
                </Link>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* Corridors Strip */}
      <section id="corridors" className="border-t border-white/8 py-10">
        <div className="mx-auto max-w-6xl px-5 sm:px-7">
          <div className="sr-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl px-6 py-5">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#39ff14]/45 bg-[#39ff14]/12 px-2.5 py-0.5 font-mono-code text-xs font-semibold text-[#39ff14]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#39ff14]" />
                {zh ? "首批上线" : "LIVE NOW"}
              </span>
              <strong className="font-medium text-[#f5f8f6]">
                {zh ? "肯尼亚 ↔ 深圳与香港" : "Kenya ↔ Shenzhen & Hong Kong"}
              </strong>
              <span className="text-[#b4c0b9]">
                {zh
                  ? "消费电子进口商 · 门店手机收银与香港美元电汇"
                  : "Electronics importers · Mobile counter checkout & HK USD bank wires"}
              </span>
            </div>
            <div className="flex items-center gap-2.5 text-sm">
              <span className="rounded-full border border-white/15 bg-white/[0.04] px-2.5 py-0.5 font-mono-code text-xs text-[#b4c0b9]">
                {zh ? "即将拓展" : "NEXT"}
              </span>
              <span className="text-[#92a099]">
                {zh
                  ? "持续拓展至坦桑尼亚、乌干达、卢旺达及西非走廊"
                  : "Expanding across Tanzania, Uganda, Rwanda & West Africa"}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Honest Architecture Footer */}
      <footer className="border-t border-white/8 bg-black/55 py-8 text-xs text-[#92a099]">
        <div className="mx-auto max-w-6xl px-5 sm:px-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <strong className="font-display text-sm text-[#f5f8f6]">SilkRail · 丝路轨</strong>
              <span>—</span>
              <span>
                {zh
                  ? "非中闭环贸易结算与短期营运资金平台"
                  : "Africa ↔ China Closed-Loop Trade Settlement & Working Capital"}
              </span>
            </div>
            <div className="font-mono-code text-xs">Nervos CKB L1 + Fiber Network v0.10.1</div>
          </div>
          <p className="mt-3 max-w-4xl border-t border-white/8 pt-3 leading-relaxed">
            {zh
              ? "持牌本地支付伙伴负责非洲本币收单与香港美元银行电汇；CKB L1 与 Fiber Network 驱动链上贸易回执、托管锁定发票与短期贸易债券，实现实时计息并按周期链上结算。"
              : "Regulated local payment partners handle African currency collection and Hong Kong USD bank wires; CKB L1 and Fiber Network power verified sales receipts, escrow hold-invoices, and short-term trade bonds with real-time yield accrual and per-cycle on-chain settlement."}
          </p>
        </div>
      </footer>
    </div>
  );
}
