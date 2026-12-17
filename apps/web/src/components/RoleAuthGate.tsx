/**
 * ARCHITECTURE:
 *   ROLE: Minimalist obsidian Sign In / Create Account gate for each SilkRail role portal with 1-click Live Testnet Demo entry.
 *   CALLED BY: apps/web/src/app/{merchant,exporter,investor}/layout.tsx when no active session exists for that role.
 *   CALLS: SilkRailContext (signIn, signUp, enterDemo) and @ckb-ccc/connector-react (ccc.useSigner).
 *   ASSETS & STATE: Reads ?mode=signup|signin query param, submits real /api/accounts requests, and persists role session cleanly.
 *   SECURITY INVARIANT: Passwords are sent only to localhost API for scrypt hashing; never stored in localStorage.
 */

"use client";

import React, { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ccc } from "@ckb-ccc/connector-react";
import { ArrowRight, Loader2, ShieldCheck, Sparkles } from "lucide-react";
import type { BankRail, PortalRole } from "@silkrail/shared";
import { useSilkRail } from "../context/SilkRailContext";

interface Props {
  role: PortalRole;
}

const ROLE_COPY: Record<
  PortalRole,
  {
    badgeEn: string;
    badgeZh: string;
    titleEn: string;
    titleZh: string;
    subEn: string;
    subZh: string;
    demoEmail: string;
    demoDescEn: string;
    demoDescZh: string;
  }
> = {
  merchant: {
    badgeEn: "AFRICAN IMPORTER PORTAL",
    badgeZh: "非洲进口商户工作台",
    titleEn: "Merchant Workspace",
    titleZh: "商户收单与补货工作台",
    subEn:
      "Prompt customers via Kenya M-Pesa, unlock sales-backed working-capital loans, and settle Chinese factories in clean USD.",
    subZh:
      "支持肯尼亚 M-Pesa 门店收银、凭真实流水申请补货贷款，并向中国工厂直付合规美元。",
    demoEmail: "merchant@silkrail.demo",
    demoDescEn: "Luthuli Tech Hub Ltd (Nairobi CBD · Live Testnet Wallet)",
    demoDescZh: "Luthuli Tech Hub Ltd（内罗毕 · 实时测试网商户节点）",
  },
  exporter: {
    badgeEn: "CHINESE EXPORTER PORTAL",
    badgeZh: "中国出口商工作台",
    titleEn: "Wholesale Exporter Desk",
    titleZh: "中国批发出口商收款台",
    subEn:
      "Track 100% locked buyer escrows, verify SAFE 1039 / 0110 customs invoices, and release clean Hong Kong / Mainland USD wires.",
    subZh:
      "实时查看 100% 托管锁定货款、核验 SAFE 1039 / 0110 出口单据，并释放香港/内地合规美元银行汇款。",
    demoEmail: "exporter@silkrail.demo",
    demoDescEn: "Huaqiangbei Mobile HK Ltd (Shenzhen / HK · HK CHATS Desk)",
    demoDescZh: "华强北移动香港有限公司（深圳 / 香港 · HK CHATS 清算台）",
  },
  investor: {
    badgeEn: "BOND INVESTOR PORTAL",
    badgeZh: "债券投资人工作台",
    titleEn: "Trade Bond Desk",
    titleZh: "短期贸易债券投资台",
    subEn:
      "Invest in diversified 30–90 day African electronics importer bond pools with ≤5% single-merchant caps and real-time yield accrual.",
    subZh:
      "投资 30–90 天分散化非洲电子贸易债券池，单商户上限 ≤5%，零售流水实时计息回款。",
    demoEmail: "investor@silkrail.demo",
    demoDescEn: "SilkRail Capital Desk (30-Importer Pools · CKB Testnet)",
    demoDescZh: "SilkRail 资管演示账户（30 商户分散债池 · CKB 测试网）",
  },
};

export function RoleAuthGate({ role }: Props) {
  const searchParams = useSearchParams();
  const signer = ccc.useSigner();
  const { lang, signIn, signUp, enterDemo } = useSilkRail();

  const initialMode = searchParams.get("mode") === "signup" ? "signup" : "signin";
  const [mode, setMode] = useState<"signin" | "signup">(initialMode);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [phone, setPhone] = useState("+254712345678");
  const [taxId, setTaxId] = useState("P051948271K");
  const [bankRail, setBankRail] = useState<BankRail>("HK_CHATS");
  const [beneficiaryAccount, setBeneficiaryAccount] = useState("XT-USD-880291402");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const q = searchParams.get("mode");
    if (q === "signup" || q === "signin") setMode(q);
  }, [searchParams]);

  const copy = ROLE_COPY[role];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy("submit");
    try {
      if (mode === "signin") {
        await signIn(role, email, password);
      } else {
        let ckbAddress: string | undefined;
        if (role === "investor" && signer) {
          try {
            ckbAddress = await signer.getRecommendedAddress();
          } catch {
            // Optional wallet link
          }
        }
        await signUp({
          role,
          displayName,
          companyName: companyName || displayName,
          email,
          password,
          phone: role === "merchant" ? phone : undefined,
          taxId: role === "merchant" ? taxId : undefined,
          bankRail: role === "exporter" ? bankRail : undefined,
          beneficiaryAccount: role === "exporter" ? beneficiaryAccount : undefined,
          ckbAddress,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleDemoEnter() {
    setError(null);
    setBusy("demo");
    try {
      await enterDemo(role);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-lg py-8">
      <div className="sr-panel rounded-2xl p-7 sm:p-8">
        <div className="inline-flex items-center gap-2 font-mono-code text-[11px] font-semibold tracking-wider text-[#2bff6e]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#39ff14]" />
          <span>{lang === "zh" ? copy.badgeZh : copy.badgeEn}</span>
        </div>

        <h1 className="font-display mt-2 text-2xl font-medium tracking-tight text-[#f5f8f6]">
          {lang === "zh" ? copy.titleZh : copy.titleEn}
        </h1>
        <p className="mt-1.5 text-sm text-[#b4c0b9]">
          {lang === "zh" ? copy.subZh : copy.subEn}
        </p>

        {/* Instant 1-Click Live Testnet Demo Entry */}
        <div className="mt-6 rounded-xl border border-[#39ff14]/30 bg-[#39ff14]/[0.06] p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2bff6e]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>{lang === "zh" ? "一键进入实时测试网工作台" : "Instant Live Testnet Workspace"}</span>
              </div>
              <p className="mt-1 text-xs text-[#b4c0b9]">
                {lang === "zh" ? copy.demoDescZh : copy.demoDescEn}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleDemoEnter()}
            className="sr-btn-neon mt-3 w-full rounded-xl px-4 py-2.5 text-sm"
          >
            {busy === "demo" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowRight className="h-4 w-4" />
            )}
            <span>{lang === "zh" ? "立即进入演示工作台" : "Enter Live Demo Workspace"}</span>
          </button>
        </div>

        {/* Mode Switch */}
        <div className="mt-6 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-black/40 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode("signin");
              setError(null);
            }}
            className={`rounded-lg py-2 transition ${
              mode === "signin" ? "bg-white/10 text-[#f5f8f6]" : "text-[#92a099] hover:text-white"
            }`}
          >
            {lang === "zh" ? "登录已有账号" : "Sign in"}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setError(null);
            }}
            className={`rounded-lg py-2 transition ${
              mode === "signup" ? "bg-white/10 text-[#f5f8f6]" : "text-[#92a099] hover:text-white"
            }`}
          >
            {lang === "zh" ? "注册新账号" : "Create account"}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          {mode === "signup" && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#b4c0b9]">
                    {lang === "zh" ? "联系人姓名" : "Full name"}
                  </label>
                  <input
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={role === "exporter" ? "Chen Wei" : "Jane Wanjiku"}
                    className="sr-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#b4c0b9]">
                    {lang === "zh" ? "公司 / 门店名称" : "Business / Desk name"}
                  </label>
                  <input
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder={
                      role === "merchant"
                        ? "Luthuli Electronics Ltd"
                        : role === "exporter"
                          ? "Shenzhen Tech Export Co."
                          : "Nairobi Credit Fund"
                    }
                    className="sr-input"
                  />
                </div>
              </div>

              {role === "merchant" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#b4c0b9]">
                      Kenya M-Pesa Phone (+254)
                    </label>
                    <input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+254712345678"
                      className="sr-input font-mono-code"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#b4c0b9]">
                      KRA PIN (Customs)
                    </label>
                    <input
                      value={taxId}
                      onChange={(e) => setTaxId(e.target.value)}
                      placeholder="P051948271K"
                      className="sr-input font-mono-code"
                    />
                  </div>
                </div>
              )}

              {role === "exporter" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#b4c0b9]">
                      {lang === "zh" ? "首选美元收款通道" : "Preferred USD Rail"}
                    </label>
                    <select
                      value={bankRail}
                      onChange={(e) => setBankRail(e.target.value as BankRail)}
                      className="sr-input"
                    >
                      <option value="HK_CHATS">HK CHATS (Hong Kong USD)</option>
                      <option value="XTRANSFER_USD">XTransfer USD</option>
                      <option value="LIANLIAN_EXPORT">LianLian Export</option>
                      <option value="CN_SWIFT_OUR">Mainland SWIFT OUR</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#b4c0b9]">
                      {lang === "zh" ? "收款账号" : "Beneficiary Account"}
                    </label>
                    <input
                      value={beneficiaryAccount}
                      onChange={(e) => setBeneficiaryAccount(e.target.value)}
                      className="sr-input font-mono-code"
                    />
                  </div>
                </div>
              )}
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-[#b4c0b9]">
              {lang === "zh" ? "工作邮箱" : "Work email"}
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={copy.demoEmail}
              className="sr-input"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#b4c0b9]">
              {lang === "zh" ? "密码（至少 6 位）" : "Password (min 6 characters)"}
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              className="sr-input"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy !== null}
            className="sr-btn-ghost w-full rounded-xl px-4 py-2.5 text-sm font-semibold"
          >
            {busy === "submit" && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>
              {mode === "signin"
                ? lang === "zh"
                  ? "登录工作台"
                  : "Sign in to workspace"
                : lang === "zh"
                  ? "创建账号并进入"
                  : "Create account & continue"}
            </span>
          </button>
        </form>

        <div className="mt-5 flex items-center gap-2 border-t border-white/8 pt-4 text-xs text-[#92a099]">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#39ff14]" />
          <span>
            {lang === "zh"
              ? "连接至本地 SilkRail API 与 CKB 公测网智能合约。"
              : "Connected to live SilkRail API, CKB Public Testnet contracts & 3-node Fiber cluster."}
          </span>
        </div>
      </div>
    </div>
  );
}
