/**
 * ARCHITECTURE:
 *   ROLE: Discreet obsidian slide-over On-Chain Proof & Live Protocol X-Ray drawer showing live 3-node Fiber balances, deployed CKB Type ID contracts, and real-time SSE audit payloads.
 *   CALLED BY: apps/web/src/app/providers.tsx (opened via On-Chain Proof pill from Landing or any role portal).
 *   CALLS: Consumes XRayEvent[] & ClusterHealth from SilkRailContext.
 *   ASSETS & STATE: Renders live CKB Explorer links for deployed Rust contracts (145B receipt & 68B bond), Fiber v0.10.1 channel balances, and raw JSON telemetry.
 *   SECURITY INVARIANT: Read-only audit viewer; discloses LIVE TESTNET vs SANDBOX SIMULATED/FALLBACK badges honestly and never exposes private keys.
 */

"use client";

import React, { useEffect } from "react";
import { Activity, Cpu, ExternalLink, Radio, X } from "lucide-react";
import type { XRayEvent } from "@silkrail/shared";
import type { ClusterHealth } from "../lib/api";

interface Props {
  open: boolean;
  onClose: () => void;
  events: XRayEvent[];
  health: ClusterHealth | null;
}

function badgeClass(badge: XRayEvent["badge"]): string {
  if (badge === "LIVE_TESTNET") {
    return "border-[#39ff14]/40 bg-[#39ff14]/12 text-[#39ff14]";
  }
  return "border-amber-400/35 bg-amber-400/10 text-amber-300";
}

function badgeLabel(badge: XRayEvent["badge"]): string {
  if (badge === "LIVE_TESTNET") return "LIVE TESTNET";
  if (badge === "SANDBOX_FALLBACK") return "SANDBOX FALLBACK";
  return "SANDBOX SIMULATED";
}

export function ProtocolXRayDrawer({ open, onClose, events, health }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const receiptScript = health?.deployedScripts?.tripleEntryReceiptType;
  const bondScript = health?.deployedScripts?.merchantBondType;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="On-Chain Proof and Protocol X-Ray"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="flex h-full w-full max-w-xl flex-col border-l border-white/12 bg-[#050806] text-[#f5f8f6] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg border border-[#39ff14]/40 bg-[#39ff14]/10 text-[#39ff14]">
              <Activity className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-base font-semibold text-[#f5f8f6]">
                On-Chain Proof · Protocol X-Ray
              </h2>
              <p className="text-xs text-[#92a099]">
                CKB Testnet · Fiber v0.10.1 · {health?.aiModel ?? "glm-5.3-flash"} ·{" "}
                {health?.adapters?.airwallexLive ? "Airwallex Live" : "HK/CN Bank Simulator"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close On-Chain Proof drawer"
            className="rounded-lg border border-white/12 p-1.5 text-[#b4c0b9] transition hover:border-[#39ff14]/45 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Live 3-Node Fiber Cluster */}
        <div className="border-b border-white/10 bg-[#080d0a] px-5 py-3.5">
          <div className="mb-2.5 flex items-center justify-between text-xs font-medium text-[#b4c0b9]">
            <span className="inline-flex items-center gap-1.5 text-[#f5f8f6]">
              <Radio className="h-3.5 w-3.5 text-[#39ff14]" />
              3-Node Fiber Network Cluster ({health?.cluster.symbol ?? "sUSD"})
            </span>
            <span className="font-mono-code text-[11px] text-[#92a099]">
              {!health
                ? "API Offline"
                : health.deployedScriptsActive
                  ? "Type ID Scripts Active"
                  : "Scripts Not Deployed"}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(health?.cluster.nodes ?? []).length === 0 ? (
              <div className="col-span-3 rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-[#92a099]">
                Start <code className="font-mono-code text-[#f5f8f6]">apps/api</code> &amp; Fiber nodes to inspect live channel liquidity.
              </div>
            ) : (
              health!.cluster.nodes.map((n) => (
                <div
                  key={n.role}
                  className="rounded-lg border border-white/10 bg-black/50 p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between font-medium text-[#f5f8f6]">
                    <span>{n.role}</span>
                    <span
                      className={`h-2 w-2 rounded-full ${n.online ? "bg-[#39ff14]" : "bg-red-400"}`}
                    />
                  </div>
                  <div className="font-mono-code mt-1 text-[11px] text-[#92a099]">
                    {n.channels.length > 0 ? (
                      <>
                        <div>Out: {n.totalLocalBalance ?? n.channels[0].localBalance}</div>
                        <div>In: {n.totalRemoteBalance ?? n.channels[0].remoteBalance} ({n.channels.length}ch)</div>
                      </>
                    ) : n.online ? (
                      "Online (0ch)"
                    ) : (
                      "Offline"
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Deployed CKB Type ID Scripts */}
          {(receiptScript || bondScript) && (
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/8 pt-3 text-[11px]">
              {receiptScript && (
                <a
                  href={receiptScript.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-[#b4c0b9] transition hover:border-[#39ff14]/45 hover:text-white"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Cpu className="h-3.5 w-3.5 text-[#39ff14]" />
                    <span>145B Receipt Type ID</span>
                  </span>
                  <ExternalLink className="h-3 w-3 text-[#39ff14]" />
                </a>
              )}
              {bondScript && (
                <a
                  href={bondScript.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-[#b4c0b9] transition hover:border-[#39ff14]/45 hover:text-white"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Cpu className="h-3.5 w-3.5 text-[#39ff14]" />
                    <span>68B Bond Type ID</span>
                  </span>
                  <ExternalLink className="h-3 w-3 text-[#39ff14]" />
                </a>
              )}
            </div>
          )}
        </div>

        {/* Live SSE Proof Stream */}
        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {events.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#92a099]">
              Waiting for live protocol events. Collect an M-Pesa checkout, lock/release a supplier order, issue a loan, or invest in a bond pool to stream live CKB &amp; Fiber proofs here.
            </div>
          ) : (
            events.map((ev) => (
              <div
                key={ev.id}
                className="rounded-xl border border-white/10 bg-[#080d0a] p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono-code text-[11px] font-semibold text-[#b4c0b9]">
                    {ev.type}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 font-mono-code text-[11px] font-semibold ${badgeClass(ev.badge)}`}
                  >
                    {badgeLabel(ev.badge)}
                  </span>
                </div>
                <div className="mt-1.5 text-sm font-medium text-[#f5f8f6]">{ev.title}</div>
                <p className="mt-0.5 text-xs text-[#b4c0b9]">{ev.summary}</p>

                <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px]">
                  {ev.explorerUrl && (
                    <a
                      href={ev.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#39ff14] hover:underline"
                    >
                      CKB Explorer <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {ev.paymentHash && (
                    <span className="font-mono-code text-[#92a099]">
                      pay: {ev.paymentHash.slice(0, 14)}…
                    </span>
                  )}
                  <span className="ml-auto font-mono-code text-[#92a099]">
                    {new Date(ev.timestamp).toLocaleTimeString()}
                  </span>
                </div>

                <details className="mt-2.5">
                  <summary className="cursor-pointer text-[11px] font-medium text-[#92a099] hover:text-[#f5f8f6]">
                    Inspect raw payload
                  </summary>
                  <pre className="font-mono-code mt-2 max-h-44 overflow-auto rounded-lg border border-white/8 bg-black p-2.5 text-[11px] text-[#2bff6e]">
                    {JSON.stringify(ev.payload, null, 2)}
                  </pre>
                </details>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
