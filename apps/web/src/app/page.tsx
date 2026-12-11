/**
 * ARCHITECTURE:
 *   ROLE: Main SilkRail web dashboard hosting the 3 jargon-free role tabs, CCC wallet connect button, and SSE Protocol X-Ray Drawer.
 *   CALLED BY: Next.js App Router at route /.
 *   CALLS: @ckb-ccc/connector-react (ccc.useCcc), apps/web/src/lib/api.ts, and 4 feature components.
 *   ASSETS & STATE: Synchronizes trades, live CKB credit score, 25+ bond pools, micro-coupons, and real-time SSE X-Ray stream.
 *   SECURITY INVARIANT: Client component guarded against SSR hydration mismatches; cleanly disconnects EventSource on unmount.
 */

"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ccc } from "@ckb-ccc/connector-react";
import {
  Activity,
  Award,
  Layers,
  RefreshCw,
  Send,
  Wallet,
} from "lucide-react";
import type {
  CreditScoreBreakdown,
  MerchantBondRecord,
  MerchantCheckoutEvent,
  MicroCouponStreamEvent,
  ProtocolTreasuryLedger,
  TradeOrder,
  XRayEvent,
} from "@silkrail/shared";
import { ImporterCheckoutTab } from "../components/ImporterCheckoutTab";
import { InvestorPoolMarketTab } from "../components/InvestorPoolMarketTab";
import { MerchantCreditBondTab } from "../components/MerchantCreditBondTab";
import { ProtocolXRayDrawer } from "../components/ProtocolXRayDrawer";
import { api, type ClusterHealth, type PoolsResponse } from "../lib/api";

type TabId = "importer" | "merchant" | "investor";

export default function HomePage() {
  const { open, disconnect, wallet, signerInfo } = ccc.useCcc();
  const [activeTab, setActiveTab] = useState<TabId>("importer");
  const [xrayOpen, setXrayOpen] = useState(false);

  const [health, setHealth] = useState<ClusterHealth | null>(null);
  const [checkouts, setCheckouts] = useState<MerchantCheckoutEvent[]>([]);
  const [trades, setTrades] = useState<TradeOrder[]>([]);
  const [credit, setCredit] = useState<CreditScoreBreakdown | null>(null);
  const [liveBonds, setLiveBonds] = useState<MerchantBondRecord[]>([]);
  const [coupons, setCoupons] = useState<MicroCouponStreamEvent[]>([]);
  const [pools, setPools] = useState<PoolsResponse | null>(null);
  const [treasury, setTreasury] = useState<ProtocolTreasuryLedger | null>(null);
  const [xrayEvents, setXrayEvents] = useState<XRayEvent[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshAll = useCallback(async () => {
    await Promise.allSettled([
      api.health().then((h) => {
        setHealth(h);
        if (h.treasury) setTreasury(h.treasury);
      }).catch(() => setHealth(null)),
      api.listCheckouts().then(({ checkouts, treasury }) => {
        setCheckouts(checkouts);
        if (treasury) setTreasury(treasury);
      }),
      api.listTrades().then(({ trades }) => setTrades(trades)),
      api.getCreditScore().then(({ credit }) => setCredit(credit)),
      api.listBonds().then(({ liveBonds, coupons, treasury }) => {
        setLiveBonds(liveBonds);
        setCoupons(coupons);
        if (treasury) setTreasury(treasury);
      }),
      api.getPools().then((p) => {
        setPools(p);
        if (p.treasury) setTreasury(p.treasury);
      }),
      api.listXRayEvents().then(({ events }) => setXrayEvents(events)),
    ]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    const source = new EventSource(api.xrayStreamUrl());
    source.addEventListener("xray", (msg) => {
      try {
        const event = JSON.parse((msg as MessageEvent).data) as XRayEvent;
        setXrayEvents((prev) => {
          if (prev.some((e) => e.id === event.id)) return prev;
          return [event, ...prev].slice(0, 120);
        });
      } catch {
        // Ignore malformed SSE frames
      }
    });
    return () => {
      source.close();
    };
  }, []);

  const onlineNodes = health?.cluster.nodes.filter((n) => n.online).length ?? 0;

  return (
    <div className="min-h-screen bg-[#f8f7f4]">
      {/* Top Institutional Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[#e4e7ec] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <img src="/icon.svg" alt="SilkRail" className="h-9 w-9 rounded-xl" />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-slate-900">
                  SilkRail Trade &amp; Credit
                </h1>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                  CKB + Fiber {onlineNodes}/3 Live
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Kenya–Hong Kong Supplier Settlement · Audited Customs Ledger · 25-Importer Bond Pools
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void refreshAll()}
              title="Refresh live chain state"
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>

            <button
              type="button"
              onClick={() => setXrayOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100"
            >
              <Activity className="h-4 w-4" />
              Live Protocol X-Ray
              <span className="rounded-full bg-[#0b4f3e] px-1.5 py-0.5 text-[10px] text-white">
                {xrayEvents.length}
              </span>
            </button>

            {signerInfo ? (
              <button
                type="button"
                onClick={disconnect}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Wallet className="h-4 w-4 text-[#0b4f3e]" />
                {wallet?.name ?? "Connected"}
              </button>
            ) : (
              <button
                type="button"
                onClick={open}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b4f3e] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#083c2f]"
              >
                <Wallet className="h-4 w-4" />
                Connect Wallet
              </button>
            )}
          </div>
        </div>

        {/* 3 Jargon-Free Role Tabs */}
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <nav className="-mb-px flex gap-6 overflow-x-auto">
            {[
              { id: "importer" as const, label: "1. Importer Pay & Customs Ledger", icon: Send },
              { id: "merchant" as const, label: "2. Merchant Credit & Working-Capital Bonds", icon: Award },
              { id: "investor" as const, label: "3. Investor 25-Business Pool Marketplace", icon: Layers },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-2 border-b-2 py-3 text-sm font-semibold transition ${
                    isActive
                      ? "border-[#0b4f3e] text-[#0b4f3e]"
                      : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Active Workspace Tab */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {activeTab === "importer" && (
          <ImporterCheckoutTab
            health={health}
            checkouts={checkouts}
            trades={trades}
            liveBonds={liveBonds}
            onRefresh={refreshAll}
            onOpenXRay={() => setXrayOpen(true)}
          />
        )}
        {activeTab === "merchant" && (
          <MerchantCreditBondTab
            credit={credit}
            liveBonds={liveBonds}
            coupons={coupons}
            onRefresh={refreshAll}
          />
        )}
        {activeTab === "investor" && (
          <InvestorPoolMarketTab
            pools={pools}
            treasury={treasury}
            onRefresh={refreshAll}
          />
        )}
      </main>

      <ProtocolXRayDrawer
        open={xrayOpen}
        onClose={() => setXrayOpen(false)}
        events={xrayEvents}
        health={health}
      />
    </div>
  );
}
