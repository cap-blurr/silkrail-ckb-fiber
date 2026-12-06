/**
 * ARCHITECTURE:
 *   ROLE: Main Express ESM HTTP server booting SilkRail Trade, Credit, Pool, and Live Protocol X-Ray APIs on port 4000.
 *   CALLED BY: pnpm --dir apps/api run dev / start and scripts/e2e-smoke.ts.
 *   CALLS: routes/{trades,bonds,pools,xray}.ts, fiber-orchestrator.ts, ckb-env.ts.
 *   ASSETS & STATE: Exposes REST + SSE endpoints bridging Qadi, AI Invoice, Fiber v0.10.1 cluster, and CKB Public Testnet.
 *   SECURITY INVARIANT: Loads root .env strictly on server side; binds Fiber RPCs strictly on localhost; discloses simulation badges.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import cors from "cors";
import express from "express";
import { loadDeployedScripts, loadPublicWallets } from "./services/ckb-env.js";
import { fiberOrchestrator } from "./services/fiber-orchestrator.js";
import { bondsRouter } from "./routes/bonds.js";
import { poolsRouter } from "./routes/pools.js";
import { tradesRouter } from "./routes/trades.js";
import { xrayRouter } from "./routes/xray.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "..", "..", "..", ".env") });

const app = express();
const port = Number(process.env.API_PORT || 4000);

app.use(cors());
app.use(express.json({ limit: "2mb" }));

app.get("/api/health", async (_req, res) => {
  try {
    const cluster = await fiberOrchestrator.getClusterStatus();
    const deployedScripts = loadDeployedScripts();
    const wallets = loadPublicWallets();
    res.json({
      ok: true,
      service: "silkrail-api",
      timestamp: new Date().toISOString(),
      cluster,
      deployedScriptsActive: Boolean(deployedScripts),
      deployedScripts,
      wallets,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});

app.use("/api/trades", tradesRouter);
app.use("/api/bonds", bondsRouter);
app.use("/api/pools", poolsRouter);
app.use("/api/xray", xrayRouter);

app.listen(port, "127.0.0.1", () => {
  console.log(`SilkRail API Orchestrator listening on http://127.0.0.1:${port}`);
});
