/**
 * ARCHITECTURE:
 *   ROLE: Fonbnk Merchant API v2 client for Kenya (KES) Safaricom M-Pesa STK Push -> Base USDC on-ramp quotes & webhooks.
 *   CALLED BY: apps/api/src/services/onramp-router.ts (Kenya corridor Step 3 & Step 4).
 *   CALLS: Fonbnk v2 REST API (https://sandbox-api.fonbnk.com/api/v2/quote) with HMAC-SHA256 headers and traceStore.
 *   ASSETS & STATE: Converts Kenyan Shillings (ke_safaricom mobile_money) into Base USDC treasury; marks SANDBOX_FALLBACK transparently.
 *   SECURITY INVARIANT: Signs "${timestamp}:${endpoint}" with base64-decoded secret per Fonbnk v2 spec (never signs body); never disguises fallback quotes as live API calls.
 */

import crypto from "node:crypto";
import { CORRIDOR_CONFIG, type FiatOnrampRecord } from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";

const DEFAULT_KES_PER_USD = CORRIDOR_CONFIG.KE_MPESA.defaultFxRatePerUsd;
const TREASURY_BASE_WALLET = "0x71C7656EC7ab88b098defB751B7401B5f6d8976F";

function getFonbnkConfig() {
  const baseUrl = (process.env.FONBNK_BASE_URL || "https://sandbox-api.fonbnk.com").replace(/\/+$/, "");
  const clientId = (process.env.FONBNK_CLIENT_ID || "").trim();
  const clientSecret = (process.env.FONBNK_CLIENT_SECRET || "").trim();
  const hasRealCreds =
    clientId.length >= 6 &&
    clientSecret.length >= 12 &&
    !clientId.includes("replace_with") &&
    !clientSecret.includes("replace_with");
  return { baseUrl, clientId, clientSecret, hasRealCreds };
}

export function computeFonbnkSignature(
  timestamp: string,
  endpoint: string,
  base64Secret: string,
): string {
  const secretKeyBuffer = Buffer.from(base64Secret, "base64");
  return crypto
    .createHmac("sha256", secretKeyBuffer)
    .update(`${timestamp}:${endpoint}`, "utf8")
    .digest("base64");
}

export async function createKenyaFonbnkQuote(
  usdCents: number,
  mpesaPhone?: string,
): Promise<FiatOnrampRecord> {
  const { baseUrl, clientId, clientSecret, hasRealCreds } = getFonbnkConfig();
  const kesAmount = Math.round((usdCents / 100) * DEFAULT_KES_PER_USD);
  const baseUsdcAmount = (usdCents / 100).toFixed(2);
  const stkPushPromptRef = `STK-MPESA-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

  if (hasRealCreds) {
    try {
      const endpoint = "/api/v2/quote";
      const timestamp = Date.now().toString();
      const signature = computeFonbnkSignature(timestamp, endpoint, clientSecret);

      const resp = await fetch(`${baseUrl}${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-client-id": clientId,
          "x-timestamp": timestamp,
          "x-signature": signature,
        },
        body: JSON.stringify({
          deposit: {
            paymentChannel: "mobile_money",
            currencyType: "fiat",
            currencyCode: "KES",
            countryIsoCode: "KE",
            carrierCode: "ke_safaricom",
            amount: kesAmount,
          },
          payout: {
            paymentChannel: "crypto",
            currencyType: "crypto",
            currencyCode: "BASE_USDC",
          },
        }),
        signal: AbortSignal.timeout(8_000),
      });

      if (resp.ok) {
        const json = (await resp.json()) as Record<string, unknown>;
        const data = (json.data as Record<string, unknown>) ?? json;
        const quoteId = String(
          data.quoteId ?? data.id ?? `fonbnk_live_${crypto.randomBytes(4).toString("hex")}`,
        );
        const orderId = `fbk_ord_${crypto.randomBytes(5).toString("hex")}`;

        const record: FiatOnrampRecord = {
          provider: "FONBNK",
          corridor: "KE_MPESA",
          quoteId,
          orderId,
          rail: "ke_safaricom_mpesa",
          institution: "ke_safaricom (M-Pesa STK Push)",
          localCurrency: "KES",
          localAmount: kesAmount,
          fxRatePerUsd: DEFAULT_KES_PER_USD,
          badge: "LIVE_TESTNET",
          baseUsdcAmount,
          treasuryWalletAddress: TREASURY_BASE_WALLET,
          stkPushPromptRef,
          webhookEventType: "fonbnk.order_completed",
          rawResponse: json,
        };

        traceStore.emitXRay({
          type: "ONRAMP_QUOTE",
          badge: "LIVE_TESTNET",
          title: `Fonbnk Kenya M-Pesa Quote Created (ke_safaricom)`,
          summary: `KES ${kesAmount.toLocaleString()} -> ${baseUsdcAmount} Base USDC via Fonbnk M-Pesa STK Push`,
          payload: {
            provider: "FONBNK",
            corridor: "KE_MPESA",
            quoteId,
            carrierCode: "ke_safaricom",
            kesAmount,
            baseUsdcAmount,
            stkPushPromptRef,
            mpesaPhone: mpesaPhone || "+2547XX***812",
          },
        });
        return record;
      }
    } catch {
      // Transparently fall back below and badge SANDBOX_FALLBACK
    }
  }

  const quoteId = `fonbnk_fb_${crypto.randomBytes(5).toString("hex")}`;
  const orderId = `fbk_ord_fb_${crypto.randomBytes(5).toString("hex")}`;
  const rawResponse = {
    mode: "SANDBOX_FALLBACK",
    provider: "FONBNK",
    reason: hasRealCreds
      ? "Fonbnk Sandbox /api/v2/quote unavailable; transparent sandbox fallback active"
      : "FONBNK_CLIENT_ID / FONBNK_CLIENT_SECRET not configured yet in .env; deterministic Kenya M-Pesa sandbox fallback active",
    paymentChannel: "mobile_money",
    countryIsoCode: "KE",
    carrierCode: "ke_safaricom",
    sourceCurrency: "KES",
    sourceAmount: kesAmount,
    targetAsset: "BASE_USDC",
    targetAmount: baseUsdcAmount,
    fxRate: DEFAULT_KES_PER_USD,
    stkPushPromptRef,
    mpesaPhone: mpesaPhone || "+254712***890",
    treasuryWallet: TREASURY_BASE_WALLET,
  };

  traceStore.emitXRay({
    type: "ONRAMP_QUOTE",
    badge: "SANDBOX_FALLBACK",
    title: `Fonbnk Kenya M-Pesa Quote (ke_safaricom — Sandbox Fallback)`,
    summary: `KES ${kesAmount.toLocaleString()} -> ${baseUsdcAmount} Base USDC via Fonbnk STK Push (${stkPushPromptRef})`,
    payload: rawResponse,
  });

  return {
    provider: "FONBNK",
    corridor: "KE_MPESA",
    quoteId,
    orderId,
    rail: "ke_safaricom_mpesa",
    institution: "ke_safaricom (M-Pesa STK Push)",
    localCurrency: "KES",
    localAmount: kesAmount,
    fxRatePerUsd: DEFAULT_KES_PER_USD,
    badge: "SANDBOX_FALLBACK",
    baseUsdcAmount,
    treasuryWalletAddress: TREASURY_BASE_WALLET,
    stkPushPromptRef,
    webhookEventType: "fonbnk.order_completed",
    rawResponse,
  };
}

export function buildFonbnkWebhookPayload(
  tradeId: string,
  quoteId: string,
  baseUsdcAmount: string,
  kesAmount: number,
) {
  const eventId = `fbk_evt_${crypto.randomBytes(6).toString("hex")}`;
  const payload = {
    event: "fonbnk.order_completed" as const,
    provider: "FONBNK" as const,
    eventId,
    tradeId,
    quoteId,
    carrierCode: "ke_safaricom",
    sourceCurrency: "KES",
    sourceAmount: kesAmount,
    settledAsset: "USDC",
    settledChain: "base",
    settledAmount: baseUsdcAmount,
    fulfilledAt: new Date().toISOString(),
  };
  const signature = crypto
    .createHmac("sha256", process.env.FONBNK_CLIENT_SECRET || "silkrail-fonbnk-sandbox-secret")
    .update(JSON.stringify(payload))
    .digest("hex");
  return { payload, signature };
}
