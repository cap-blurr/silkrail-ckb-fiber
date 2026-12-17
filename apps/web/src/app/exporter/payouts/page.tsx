/**
 * ARCHITECTURE:
 *   ROLE: Exporter USD Bank Payouts ledger (/exporter/payouts) detailing Hong Kong CHATS / XTransfer / Mainland SWIFT OUR wires, trusted oracle bank proof hashes, and zero-crypto settlement audit.
 *   CALLED BY: Next.js App Router at /exporter/payouts inside exporter/layout.tsx.
 *   CALLS: SilkRailContext (trades, health, lang).
 *   ASSETS & STATE: Filters trades carrying chinaPayout records and displays bank reference IDs, adapter status, and CKB receipt links.
 *   SECURITY INVARIANT: Explicitly discloses bank proof verification as trusted oracle / Airwallex Sandbox attestation per docs/06.
 */

"use client";

import React from "react";
import { ExternalLink, Landmark, ShieldCheck } from "lucide-react";
import { useSilkRail } from "../../../context/SilkRailContext";

export default function ExporterPayoutsPage() {
  const { lang, trades, health } = useSilkRail();
  const zh = lang === "zh";

  const payoutTrades = trades.filter((t) => Boolean(t.chinaPayout));

  function payoutStatusLabel(status?: string): string {
    if (!zh) return status ?? "UNKNOWN";
    switch (status) {
      case "SETTLED":
        return "已到账";
      case "PROCESSING":
        return "处理中";
      case "PENDING":
        return "待处理";
      case "FAILED":
        return "失败";
      default:
        return status ?? "未知";
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-code text-xs text-[#2bff6e]">
            {zh ? "香港本地 CHATS / 内地 SWIFT OUR 美元银行清结算" : "HK CHATS & MAINLAND SWIFT OUR BANK LEDGER"}
          </p>
          <h1 className="font-display mt-1 text-2xl font-medium text-[#f5f8f6]">
            {zh ? "合规美元银行汇款记录" : "Clean USD Bank Payouts"}
          </h1>
        </div>
        <div className="inline-flex items-center gap-2 rounded-full border border-white/14 bg-white/[0.03] px-3.5 py-1.5 font-mono-code text-xs text-[#b4c0b9]">
          <Landmark className="h-3.5 w-3.5 text-[#39ff14]" />
          <span>
            {health?.adapters?.airwallexLive
              ? zh
                ? "已连接 Airwallex 沙盒通道"
                : "Airwallex Sandbox Connected"
              : zh
                ? "香港/内地银行模拟器（Trusted Oracle 签名存证）"
                : "HK/CN Bank Simulator (Trusted Oracle Attestation)"}
          </span>
        </div>
      </div>

      <section className="sr-panel-calm overflow-hidden rounded-2xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs text-[#92a099]">
                <th className="px-5 py-3.5 font-medium">{zh ? "汇款参考号" : "Bank Reference"}</th>
                <th className="px-5 py-3.5 font-medium">{zh ? "收款账号 / SWIFT" : "Beneficiary Account"}</th>
                <th className="px-5 py-3.5 font-medium">{zh ? "通道与费用模式" : "Rail & Fee Mode"}</th>
                <th className="px-5 py-3.5 font-medium">{zh ? "实收美元" : "USD Wire"}</th>
                <th className="px-5 py-3.5 font-medium">{zh ? "状态" : "Status"}</th>
                <th className="px-5 py-3.5 font-medium">{zh ? "链上存证" : "On-Chain Proof"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {payoutTrades.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-xs text-[#92a099]">
                    {zh
                      ? "暂无已执行的美元银行汇款记录。在货款与托管页释放托管或由买方完成结算后将显示在此。"
                      : "No USD bank wires executed yet. Release a locked escrow or settle an order to see live payout proofs here."}
                  </td>
                </tr>
              ) : (
                payoutTrades.map((t) => (
                  <tr key={t.id} className="hover:bg-white/[0.02]">
                    <td className="px-5 py-3.5">
                      <div className="font-mono-code text-xs font-semibold text-[#f5f8f6]">
                        {t.chinaPayout?.chatsReference ?? t.chinaPayout?.payoutRef}
                      </div>
                      <div className="font-mono-code text-[11px] text-[#92a099]">
                        {t.chinaPayout?.adapter}
                      </div>
                    </td>
                    <td className="font-mono-code px-5 py-3.5 text-xs text-[#b4c0b9]">
                      <div>{t.invoice.beneficiaryAccount}</div>
                      <div className="text-[11px] text-[#92a099]">{t.invoice.beneficiarySwift}</div>
                    </td>
                    <td className="font-mono-code px-5 py-3.5 text-xs text-[#b4c0b9]">
                      {t.bankRail} · {t.chinaPayout?.feeMode ?? "LOCAL_CHATS"}
                    </td>
                    <td className="font-mono-code px-5 py-3.5 font-semibold text-[#2bff6e]">
                      ${(t.usdCents / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 font-mono-code text-[11px] font-semibold ${
                          t.chinaPayout?.status === "SETTLED"
                            ? "border-[#39ff14]/40 bg-[#39ff14]/12 text-[#39ff14]"
                            : t.chinaPayout?.status === "PROCESSING" || t.chinaPayout?.status === "PENDING"
                              ? "border-sky-400/40 bg-sky-400/10 text-sky-300"
                              : "border-red-400/40 bg-red-400/10 text-red-300"
                        }`}
                      >
                        {payoutStatusLabel(t.chinaPayout?.status)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs">
                      {t.ckbReceipt ? (
                        <a
                          href={t.ckbReceipt.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#2bff6e] hover:underline"
                        >
                          <span>{zh ? "CKB 链上回执" : "CKB Receipt"}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : t.stage === "CANCELLED_REFUNDED" ? (
                        <span className="text-amber-300">{zh ? "已退款" : "Refunded"}</span>
                      ) : t.stage === "FAILED" ? (
                        <span className="text-red-300">{zh ? "结算失败" : "Failed"}</span>
                      ) : (
                        <span className="text-sky-300">
                          {zh ? "待上链回执" : "Pending Receipt"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-start gap-2.5 border-t border-white/10 bg-black/35 px-5 py-3.5 text-xs text-[#92a099]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#39ff14]" />
          <span>
            {zh
              ? "说明：香港受监管通道将数字资产清算为传统银行美元后再向工厂账户汇出（单次跨境换汇，零加密货币触达中国内地银行账户）；银行回执通过 Trusted Oracle 存证触发 Fiber 原像释放。"
              : "Disclosure: Regulated Hong Kong desks off-ramp to clean TradFi USD before wiring Chinese factory accounts (zero crypto touches Mainland banks). Bank settlement proofs operate via trusted oracle attestation before triggering Fiber preimage reveal."}
          </span>
        </div>
      </section>
    </div>
  );
}
