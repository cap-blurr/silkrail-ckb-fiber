/**
 * ARCHITECTURE:
 *   ROLE: Global React context powering bilingual EN/中文 state, role-scoped auth sessions, live CKB/Fiber protocol data, SSE X-Ray stream, and X-Ray drawer visibility.
 *   CALLED BY: apps/web/src/app/providers.tsx and all 4 SilkRail Next.js surfaces (/, /merchant/*, /exporter/*, /investor/*).
 *   CALLS: apps/web/src/lib/api.ts (REST + SSE EventSource) and browser localStorage.
 *   ASSETS & STATE: Synchronizes ClusterHealth, checkouts, trades, 5-factor credit, liveBonds, coupons, pools, treasury, X-Ray events, and role sessions.
 *   SECURITY INVARIANT: Never persists private keys or raw passwords; falls back cleanly to offline-safe demo session if API is restarting while displaying explicit connection status.
 */

"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type {
  BankRail,
  CreditScoreBreakdown,
  MerchantBondRecord,
  MerchantCheckoutEvent,
  MicroCouponStreamEvent,
  PortalAccountProfile,
  PortalRole,
  ProtocolTreasuryLedger,
  TradeOrder,
  XRayEvent,
} from "@silkrail/shared";
import { api, type ClusterHealth, type PoolsResponse } from "../lib/api";

export type UiLang = "en" | "zh";

interface RoleSessionMap {
  merchant: PortalAccountProfile | null;
  exporter: PortalAccountProfile | null;
  investor: PortalAccountProfile | null;
}

const DEFAULT_DEMO_PROFILES: Record<PortalRole, PortalAccountProfile> = {
  merchant: {
    id: "demo_merchant_luthuli",
    role: "merchant",
    displayName: "Brian Kamau",
    companyName: "Luthuli Tech Hub Ltd",
    email: "merchant@silkrail.demo",
    country: "Kenya",
    phone: "+254712345678",
    taxId: "P051948271K",
    isDemo: true,
    createdAt: "2026-12-01T00:00:00.000Z",
  },
  exporter: {
    id: "demo_exporter_hqb",
    role: "exporter",
    displayName: "Chen Wei (陈伟)",
    companyName: "Huaqiangbei Mobile HK Ltd",
    email: "exporter@silkrail.demo",
    country: "Hong Kong / Shenzhen",
    bankRail: "HK_CHATS",
    beneficiaryAccount: "XT-USD-880291402",
    beneficiarySwift: "DHBKHKHHXXX",
    isDemo: true,
    createdAt: "2026-12-01T00:00:00.000Z",
  },
  investor: {
    id: "demo_investor_capital",
    role: "investor",
    displayName: "Amina Osei",
    companyName: "SilkRail Capital Desk",
    email: "investor@silkrail.demo",
    country: "Global",
    isDemo: true,
    createdAt: "2026-12-01T00:00:00.000Z",
  },
};

const STORAGE_SESSIONS_KEY = "silkrail_portal_sessions_v1";
const STORAGE_LANG_KEY = "silkrail_ui_lang_v1";

export interface SignupInput {
  role: PortalRole;
  displayName: string;
  companyName?: string;
  email: string;
  password: string;
  country?: string;
  phone?: string;
  taxId?: string;
  bankRail?: BankRail;
  beneficiaryAccount?: string;
  beneficiarySwift?: string;
  ckbAddress?: string;
}

interface SilkRailContextValue {
  lang: UiLang;
  setLang: (next: UiLang) => void;
  sessions: RoleSessionMap;
  hydrated: boolean;
  signUp: (input: SignupInput) => Promise<PortalAccountProfile>;
  signIn: (role: PortalRole, email: string, password: string) => Promise<PortalAccountProfile>;
  enterDemo: (role: PortalRole) => Promise<PortalAccountProfile>;
  signOut: (role: PortalRole) => void;
  xrayOpen: boolean;
  setXrayOpen: (open: boolean) => void;
  health: ClusterHealth | null;
  apiOnline: boolean;
  checkouts: MerchantCheckoutEvent[];
  trades: TradeOrder[];
  credit: CreditScoreBreakdown | null;
  liveBonds: MerchantBondRecord[];
  coupons: MicroCouponStreamEvent[];
  pools: PoolsResponse | null;
  treasury: ProtocolTreasuryLedger | null;
  xrayEvents: XRayEvent[];
  loading: boolean;
  refreshAll: () => Promise<void>;
}

const SilkRailContext = createContext<SilkRailContextValue | null>(null);

export function SilkRailProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<UiLang>("en");
  const [hydrated, setHydrated] = useState(false);
  const [sessions, setSessions] = useState<RoleSessionMap>({
    merchant: null,
    exporter: null,
    investor: null,
  });

  const [xrayOpen, setXrayOpen] = useState(false);
  const [health, setHealth] = useState<ClusterHealth | null>(null);
  const [apiOnline, setApiOnline] = useState(true);
  const [checkouts, setCheckouts] = useState<MerchantCheckoutEvent[]>([]);
  const [trades, setTrades] = useState<TradeOrder[]>([]);
  const [credit, setCredit] = useState<CreditScoreBreakdown | null>(null);
  const [liveBonds, setLiveBonds] = useState<MerchantBondRecord[]>([]);
  const [coupons, setCoupons] = useState<MicroCouponStreamEvent[]>([]);
  const [pools, setPools] = useState<PoolsResponse | null>(null);
  const [treasury, setTreasury] = useState<ProtocolTreasuryLedger | null>(null);
  const [xrayEvents, setXrayEvents] = useState<XRayEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const refreshSeqRef = useRef(0);
  const sseRefreshTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      const savedLang = window.localStorage.getItem(STORAGE_LANG_KEY);
      if (savedLang === "en" || savedLang === "zh") {
        setLangState(savedLang);
        document.documentElement.lang = savedLang === "zh" ? "zh-CN" : "en";
      }
      const rawSessions = window.localStorage.getItem(STORAGE_SESSIONS_KEY);
      if (rawSessions) {
        const parsed = JSON.parse(rawSessions) as Partial<RoleSessionMap>;
        setSessions({
          merchant: parsed.merchant ?? null,
          exporter: parsed.exporter ?? null,
          investor: parsed.investor ?? null,
        });
      }
    } catch {
      // Ignore storage access errors
    } finally {
      setHydrated(true);
    }
  }, []);

  const updateRoleSession = useCallback(
    (role: PortalRole, account: PortalAccountProfile | null) => {
      setSessions((prev) => {
        const next: RoleSessionMap = { ...prev, [role]: account };
        try {
          window.localStorage.setItem(STORAGE_SESSIONS_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage quota issues
        }
        return next;
      });
    },
    [],
  );

  const setLang = useCallback((next: UiLang) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_LANG_KEY, next);
      document.documentElement.lang = next === "zh" ? "zh-CN" : "en";
    } catch {
      // Ignore
    }
  }, []);

  const refreshAll = useCallback(async () => {
    const seq = ++refreshSeqRef.current;
    setLoading(true);
    let anyOk = false;
    await Promise.allSettled([
      api
        .health()
        .then((h) => {
          if (seq !== refreshSeqRef.current) return;
          anyOk = true;
          setHealth(h);
          if (h.treasury) setTreasury(h.treasury);
        })
        .catch(() => {
          if (seq === refreshSeqRef.current) setHealth(null);
        }),
      api.listCheckouts().then(({ checkouts: rows, treasury: t }) => {
        if (seq !== refreshSeqRef.current) return;
        anyOk = true;
        setCheckouts(rows);
        if (t) setTreasury(t);
      }),
      api.listTrades().then(({ trades: rows }) => {
        if (seq !== refreshSeqRef.current) return;
        anyOk = true;
        setTrades(rows);
      }),
      api.getCreditScore().then(({ credit: c }) => {
        if (seq !== refreshSeqRef.current) return;
        anyOk = true;
        setCredit(c);
      }),
      api.listBonds().then(({ liveBonds: b, coupons: cp, treasury: t }) => {
        if (seq !== refreshSeqRef.current) return;
        anyOk = true;
        setLiveBonds(b);
        setCoupons(cp);
        if (t) setTreasury(t);
      }),
      api.getPools().then((p) => {
        if (seq !== refreshSeqRef.current) return;
        anyOk = true;
        setPools(p);
        if (p.treasury) setTreasury(p.treasury);
      }),
      api.listXRayEvents().then(({ events }) => {
        if (seq !== refreshSeqRef.current) return;
        anyOk = true;
        setXrayEvents(events);
      }),
    ]);
    if (seq === refreshSeqRef.current) {
      setApiOnline(anyOk);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    const STATE_MUTATING_EVENTS = new Set<XRayEvent["type"]>([
      "MERCHANT_CHECKOUT_SPLIT",
      "WATERFALL_DISTRIBUTED",
      "FIBER_HOLD_CREATED",
      "FIBER_PAYMENT_INFLIGHT",
      "CHINA_PAYOUT_SETTLED",
      "CHINA_PAYOUT_FAILED",
      "FIBER_PREIMAGE_REVEALED",
      "FIBER_HOLD_CANCELLED",
      "CKB_RECEIPT_ANCHORED",
      "BOND_ISSUED",
      "BOND_L1_SYNCED",
      "SINGLE_BOND_FUNDED",
      "BASKET_ALLOCATED",
      "COUPON_STREAMED",
    ]);

    let source: EventSource | null = null;
    try {
      source = new EventSource(api.xrayStreamUrl());
      source.addEventListener("xray", (msg) => {
        try {
          const event = JSON.parse((msg as MessageEvent).data) as XRayEvent;
          setXrayEvents((prev) => {
            if (prev.some((e) => e.id === event.id)) return prev;
            return [event, ...prev].slice(0, 120);
          });
          if (STATE_MUTATING_EVENTS.has(event.type)) {
            if (sseRefreshTimerRef.current !== null) {
              window.clearTimeout(sseRefreshTimerRef.current);
            }
            sseRefreshTimerRef.current = window.setTimeout(() => {
              sseRefreshTimerRef.current = null;
              void refreshAll();
            }, 350);
          }
        } catch {
          // Ignore malformed SSE frames
        }
      });
    } catch {
      // Ignore EventSource init failure when API is offline
    }
    return () => {
      if (sseRefreshTimerRef.current !== null) {
        window.clearTimeout(sseRefreshTimerRef.current);
        sseRefreshTimerRef.current = null;
      }
      source?.close();
    };
  }, [refreshAll]);

  const signUp = useCallback(
    async (input: SignupInput): Promise<PortalAccountProfile> => {
      const { account } = await api.signupAccount(input);
      updateRoleSession(input.role, account);
      return account;
    },
    [updateRoleSession],
  );

  const signIn = useCallback(
    async (role: PortalRole, email: string, password: string): Promise<PortalAccountProfile> => {
      const { account } = await api.signinAccount({ role, email, password });
      updateRoleSession(role, account);
      return account;
    },
    [updateRoleSession],
  );

  const enterDemo = useCallback(
    async (role: PortalRole): Promise<PortalAccountProfile> => {
      try {
        const { account } = await api.signinAccount({ role, demo: true });
        updateRoleSession(role, account);
        return account;
      } catch {
        const fallback = DEFAULT_DEMO_PROFILES[role];
        updateRoleSession(role, fallback);
        return fallback;
      }
    },
    [updateRoleSession],
  );

  const signOut = useCallback(
    (role: PortalRole) => {
      updateRoleSession(role, null);
    },
    [updateRoleSession],
  );

  return (
    <SilkRailContext.Provider
      value={{
        lang,
        setLang,
        sessions,
        hydrated,
        signUp,
        signIn,
        enterDemo,
        signOut,
        xrayOpen,
        setXrayOpen,
        health,
        apiOnline,
        checkouts,
        trades,
        credit,
        liveBonds,
        coupons,
        pools,
        treasury,
        xrayEvents,
        loading,
        refreshAll,
      }}
    >
      {children}
    </SilkRailContext.Provider>
  );
}

export function useSilkRail(): SilkRailContextValue {
  const ctx = useContext(SilkRailContext);
  if (!ctx) {
    throw new Error("useSilkRail must be used within SilkRailProvider");
  }
  return ctx;
}
