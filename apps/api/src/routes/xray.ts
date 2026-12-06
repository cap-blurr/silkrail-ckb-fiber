/**
 * ARCHITECTURE:
 *   ROLE: Express SSE + JSON endpoint streaming live Protocol X-Ray telemetry events to judges and UI drawer.
 *   CALLED BY: apps/api/src/index.ts (mounted at /api/xray) and apps/web ProtocolXRayDrawer.
 *   CALLS: traceStore (getXRayEvents, subscribeSse).
 *   ASSETS & STATE: Read-only protocol event stream carrying txHashes, Fiber paymentHashes, invoiceHashes, and LIVE/SIMULATED badges.
 *   SECURITY INVARIANT: Emits public proofs and hashes only; never streams private keys or API secrets.
 */

import { Router } from "express";
import { traceStore } from "../store/trace-log.js";

export const xrayRouter = Router();

xrayRouter.get("/events", (req, res) => {
  const limit = Math.min(250, Math.max(1, Number(req.query.limit ?? 100)));
  res.json({ events: traceStore.getXRayEvents(limit) });
});

xrayRouter.get("/stream", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  // Send recent snapshot immediately on connect
  const initial = traceStore.getXRayEvents(40).reverse();
  for (const ev of initial) {
    res.write(`event: xray\ndata: ${JSON.stringify(ev)}\n\n`);
  }

  traceStore.subscribeSse(res);

  const heartbeat = setInterval(() => {
    res.write(": heartbeat\n\n");
  }, 20_000);

  req.on("close", () => {
    clearInterval(heartbeat);
  });
});
