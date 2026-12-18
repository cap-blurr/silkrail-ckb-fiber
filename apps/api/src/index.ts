/**
 * ARCHITECTURE:
 *   ROLE: Main Express ESM HTTP server booting SilkRail Closed-Loop Checkout, Trade, Credit, Pool, and Live Protocol X-Ray APIs on port 4000.
 *   CALLED BY: pnpm --dir apps/api run dev / start and scripts/e2e-smoke.ts.
 *   CALLS: env.ts, routes/{accounts,checkouts,trades,bonds,pools,xray}.ts, fiber-orchestrator.ts, ckb-env.ts, china-payout.ts, ai-invoice.ts, traceStore.
 *   ASSETS & STATE: Exposes REST + SSE endpoints bridging Loop 1 POS Checkout + EVM Relayer, Loop 2 GLM-5.3-Flash + Airwallex/HK-CN + Fiber Hold, Loop 3 Bonds/Pools + Waterfall Treasury, and Loop 4 5-Factor Credit.
 *   SECURITY INVARIANT: Loads root .env first via ./env.js before service singletons initialize; binds API & Fiber RPCs strictly on localhost; discloses live vs. sandbox adapter configuration transparently.
 */

import "./env.js";
import cors from "cors";
import express from "express";
import { AI_MODEL_CONFIG, CORRIDOR_CONFIG } from "@silkrail/shared";
import { getZaiConfig } from "./services/ai-invoice.js";
import { getAirwallexConfig } from "./services/china-payout.js";
import { loadDeployedScripts, loadPublicWallets } from "./services/ckb-env.js";
import { fiberOrchestrator } from "./services/fiber-orchestrator.js";
import { getKenyaMpesaAdapterStatus } from "./services/fonbnk.js";
import { traceStore } from "./store/trace-log.js";
import { accountsRouter } from "./routes/accounts.js";
import { bondsRouter } from "./routes/bonds.js";
import { checkoutsRouter } from "./routes/checkouts.js";
import { poolsRouter } from "./routes/pools.js";
import { tradesRouter } from "./routes/trades.js";
import { xrayRouter } from "./routes/xray.js";

const app = express();
const port = Number(process.env.API_PORT || 4000);

const EXTRA_ALLOWED_ORIGINS = new Set(
  (process.env.CORS_ORIGIN ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean),
);

app.use(
  cors({
    origin(origin, callback) {
      if (
        !origin ||
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin) ||
        EXTRA_ALLOWED_ORIGINS.has(origin)
      ) {
        callback(null, true);
        return;
      }
      callback(new Error(`Origin ${origin} not allowed by SilkRail CORS policy`));
    },
  }),
);
app.use(express.json({ limit: "8mb" }));

app.get("/api/health", async (_req, res) => {
  try {
    const cluster = await fiberOrchestrator.getClusterStatus();
    const deployedScripts = loadDeployedScripts();
    const wallets = loadPublicWallets();
    const zai = getZaiConfig();
    const airwallex = getAirwallexConfig();
    const mpesa = getKenyaMpesaAdapterStatus();
    const baseRpcUrl = (process.env.BASE_SEPOLIA_RPC_URL || "").trim();
    const baseRpcCustom = Boolean(baseRpcUrl && !baseRpcUrl.includes("sepolia.base.org"));
    res.json({
      ok: true,
      service: "silkrail-api",
      timestamp: new Date().toISOString(),
      aiModel: zai.model || AI_MODEL_CONFIG.DEFAULT_MODEL,
      adapters: {
        zaiLive: zai.hasRealKey,
        aiProvider: zai.hasRealKey ? zai.provider : "deterministic-fallback",
        airwallexLive: airwallex.hasRealCreds,
        mpesaLive: mpesa.live,
        mpesaProvider: mpesa.activeProvider,
        baseSepoliaRpcConfigured: baseRpcCustom || Boolean(baseRpcUrl),
      },
      corridors: {
        KE_MPESA: {
          provider: CORRIDOR_CONFIG.KE_MPESA.provider,
          currency: CORRIDOR_CONFIG.KE_MPESA.currency,
          rail: CORRIDOR_CONFIG.KE_MPESA.rail,
        },
        NG_BANK: {
          provider: CORRIDOR_CONFIG.NG_BANK.provider,
          currency: CORRIDOR_CONFIG.NG_BANK.currency,
          rail: CORRIDOR_CONFIG.NG_BANK.rail,
        },
      },
      cluster,
      deployedScriptsActive: Boolean(deployedScripts),
      deployedScripts,
      treasury: traceStore.getTreasury(),
      wallets,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

app.use("/api/accounts", accountsRouter);
app.use("/api/checkouts", checkoutsRouter);
app.use("/api/trades", tradesRouter);
app.use("/api/bonds", bondsRouter);
app.use("/api/pools", poolsRouter);
app.use("/api/xray", xrayRouter);

const host = (process.env.API_HOST || "127.0.0.1").trim();
app.listen(port, host, () => {
  console.log(`SilkRail API Orchestrator listening on http://${host}:${port}`);
});
