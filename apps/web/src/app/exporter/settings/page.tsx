/**
 * ARCHITECTURE:
 *   ROLE: Exporter Portal Settings page (/exporter/settings) inside the Exporter Navigation Drawer.
 *   CALLED BY: Next.js App Router at /exporter/settings inside exporter/layout.tsx.
 *   CALLS: SilkRailContext (sessions, health).
 *   ASSETS & STATE: Displays exporter company profile and HK/Mainland USD beneficiary account settings.
 *   SECURITY INVARIANT: Bilingual EN/中文; read-only profile without exposing raw API credentials.
 */

"use client";

import React from "react";
import { Landmark, Settings } from "lucide-react";
import { useSilkRail } from "../../../context/SilkRailContext";

export default function ExporterSettingsPage() {
  const { lang, sessions, health } = useSilkRail();
  const zh = lang === "zh";
  const exp = sessions.exporter;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <p className="font-mono-code text-xs uppercase tracking-wider text-[#2bff6e]">
          {zh ? "出口商配置" : "EXPORTER CONFIGURATION"}
        </p>
        <h1 className="font-display mt-1 flex items-center gap-2 text-2xl font-medium text-[#f5f8f6]">
          <Settings className="h-5 w-5 text-[#39ff14]" />
          <span>{zh ? "账户设置" : "Settings"}</span>
        </h1>
      </div>

      <section className="sr-panel-calm space-y-4 rounded-2xl p-6 text-xs">
        <h2 className="font-display text-base font-medium text-[#f5f8f6]">
          {zh ? "收款公司与银行账户" : "Beneficiary Bank Account"}
        </h2>
        <div className="grid grid-cols-1 gap-3 border-t border-white/10 pt-4 sm:grid-cols-2">
          <div>
            <div className="text-[#92a099]">{zh ? "企业名称" : "Company Name"}</div>
            <div className="mt-1 font-medium text-[#f5f8f6]">{exp?.companyName ?? "Huaqiangbei Mobile HK Ltd"}</div>
          </div>
          <div>
            <div className="text-[#92a099]">{zh ? "账号" : "USD Account"}</div>
            <div className="font-mono-code mt-1 text-[#f5f8f6]">{exp?.beneficiaryAccount ?? "XT-USD-880291402"}</div>
          </div>
          <div>
            <div className="text-[#92a099]">SWIFT / BIC</div>
            <div className="font-mono-code mt-1 text-[#f5f8f6]">{exp?.beneficiarySwift ?? "DHBKHKHHXXX"}</div>
          </div>
          <div>
            <div className="text-[#92a099]">{zh ? "结算通道状态" : "Payout Gateway"}</div>
            <div className="mt-1 inline-flex items-center gap-1.5 font-mono-code text-[#2bff6e]">
              <Landmark className="h-3.5 w-3.5" />
              <span>{health?.adapters?.airwallexLive ? "Airwallex Live Sandbox" : "HK/CN Sandbox"}</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
