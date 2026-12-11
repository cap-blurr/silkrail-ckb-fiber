/**
 * ARCHITECTURE:
 *   ROLE: Slide-over Live Protocol X-Ray Drawer streaming real-time SSE Loop 1-4 proofs (EVM Relayer, Fiber bidirectional channels, Airwallex/HK-CN payouts, Waterfall, and CKB L1 Type ID cells).
 *   CALLED BY: apps/web/src/app/page.tsx.
 *   CALLS: apps/api GET /api/xray/stream (EventSource) and ClusterHealth telemetry.
 *   ASSETS & STATE: Displays raw JSON proofs, txHashes, Fiber paymentHashes, bidirectional local/remote channel balances, and LIVE vs SIMULATED badges.
 *   SECURITY INVARIANT: Read-only audit viewer; transparently tags every event as LIVE TESTNET, SANDBOX SIMULATED, or SANDBOX FALLBACK.
 */

"use client";

import React from "react";
import { Activity, ExternalLink, Radio, X } from "lucide-react";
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
    return "bg-emerald-100 text-emerald-900 border-emerald-200";
  }
  return "bg-amber-100 text-amber-900 border-amber-200";
}

function badgeLabel(badge: XRayEvent["badge"]): string {
  if (badge === "LIVE_TESTNET") return "LIVE TESTNET";
  if (badge === "SANDBOX_FALLBACK") return "SANDBOX FALLBACK";
  return "SANDBOX SIMULATED";
}

export function ProtocolXRayDrawer({ open, onClose, events, health }: Props) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <aside className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-[#0b4f3e]" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">Live Protocol X-Ray</h2>
              <p className="text-xs text-slate-500">
                Real-time SSE audit trail · {health?.aiModel ?? "glm-5.3-flash"} ·{" "}
                {health?.adapters?.airwallexLive ? "Airwallex Live" : "HK/CN Simulator"} · Fiber v0.10.1 &amp; CKB Testnet
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Live 3-Node Bidirectional Fiber Cluster Status */}
        <div className="border-b border-slate-200 bg-[#faf9f6] px-5 py-3">
          <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-700">
            <span className="inline-flex items-center gap-1.5">
              <Radio className="h-3.5 w-3.5 text-emerald-600" />
              3-Node Bidirectional Fiber Cluster ({health?.cluster.symbol ?? "sUSD"})
            </span>
            <span className="text-[11px] font-normal text-slate-500">
              {health?.deployedScriptsActive ? "Type ID Contracts Active" : "145B/68B Live Cell Mode"}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(health?.cluster.nodes ?? []).map((n) => (
              <div key={n.role} className="rounded-lg border border-slate-200 bg-white p-2 text-[11px]">
                <div className="flex items-center justify-between font-semibold text-slate-800">
                  <span>{n.role}</span>
                  <span
                    className={`h-2 w-2 rounded-full ${n.online ? "bg-emerald-500" : "bg-red-400"}`}
                  />
                </div>
                <div className="font-mono-code mt-1 text-[10px] text-slate-500">
                  {n.channels.length > 0 ? (
                    <>
                      <div>Out: {n.totalLocalBalance ?? n.channels[0].localBalance} {health?.cluster.symbol ?? "sUSD"}</div>
                      <div>In: {n.totalRemoteBalance ?? n.channels[0].remoteBalance} ({n.channels.length}ch)</div>
                    </>
                  ) : n.online ? (
                    "Online (0ch)"
                  ) : (
                    "Offline"
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Event Feed */}
        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {events.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              Waiting for live protocol events... Run a POS checkout, supplier trade, bond issue, or basket allocation.
            </div>
          ) : (
            events.map((ev) => (
              <div key={ev.id} className="rounded-xl border border-slate-200 bg-white p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono-code text-[11px] font-bold text-slate-700">
                    {ev.type}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badgeClass(ev.badge)}`}
                  >
                    {badgeLabel(ev.badge)}
                  </span>
                </div>
                <div className="mt-1 text-sm font-semibold text-slate-900">{ev.title}</div>
                <p className="mt-0.5 text-xs text-slate-600">{ev.summary}</p>

                <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px]">
                  {ev.explorerUrl && (
                    <a
                      href={ev.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#0b4f3e] hover:underline"
                    >
                      CKB Explorer <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {ev.paymentHash && (
                    <span className="font-mono-code text-slate-500">
                      pay: {ev.paymentHash.slice(0, 14)}...
                    </span>
                  )}
                  <span className="ml-auto text-slate-400">
                    {new Date(ev.timestamp).toLocaleTimeString()}
                  </span>
                </div>

                <details className="mt-2">
                  <summary className="cursor-pointer text-[11px] font-medium text-slate-500 hover:text-slate-800">
                    Inspect Raw Payload
                  </summary>
                  <pre className="font-mono-code mt-1.5 max-h-40 overflow-auto rounded-lg bg-slate-900 p-2.5 text-[10px] text-emerald-300">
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
