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

function getDarajaConfig() {
  const baseUrl = (process.env.DARAJA_BASE_URL || "https://sandbox.safaricom.co.ke").replace(/\/+$/, "");
  const consumerKey = (process.env.DARAJA_CONSUMER_KEY || "").trim();
  const consumerSecret = (process.env.DARAJA_CONSUMER_SECRET || "").trim();
  const shortCode = (process.env.DARAJA_SHORTCODE || "174379").trim();
  const passkey = (
    process.env.DARAJA_PASSKEY ||
    "bfb279f9aa9bdbcf158e97dd71a467cd2e0c893059b10f78e6b72ada1ed2c919"
  ).trim();
  const callbackUrl = (
    process.env.DARAJA_CALLBACK_URL || "https://silkrail.duckdns.org/api/health"
  ).trim();
  const hasRealCreds =
    consumerKey.length >= 12 &&
    consumerSecret.length >= 12 &&
    !consumerKey.includes("replace_with") &&
    !consumerSecret.includes("replace_with") &&
    !consumerKey.includes("paste_") &&
    !consumerSecret.includes("paste_") &&
    !consumerKey.includes("optional_") &&
    !consumerSecret.includes("optional_");
  return { baseUrl, consumerKey, consumerSecret, shortCode, passkey, callbackUrl, hasRealCreds };
}

function getIntaSendConfig() {
  const secretKey = (process.env.INTASEND_SECRET_KEY || "").trim();
  const isLiveKey = secretKey.startsWith("ISSecretKey_live_");
  const baseUrl = (
    process.env.INTASEND_BASE_URL ||
    (isLiveKey ? "https://payment.intasend.com" : "https://sandbox.intasend.com")
  ).replace(/\/+$/, "");
  const hasRealCreds =
    secretKey.length >= 18 &&
    !secretKey.includes("replace_with") &&
    !secretKey.includes("optional_");
  return { baseUrl, secretKey, isLiveKey, hasRealCreds };
}

export function getKenyaMpesaAdapterStatus() {
  const fonbnk = getFonbnkConfig();
  const daraja = getDarajaConfig();
  const intasend = getIntaSendConfig();
  const activeProvider = intasend.hasRealCreds
    ? "INTASEND"
    : daraja.hasRealCreds
      ? "SAFARICOM_DARAJA"
      : fonbnk.hasRealCreds
        ? "FONBNK"
        : "SANDBOX_FALLBACK";
  return {
    live: activeProvider !== "SANDBOX_FALLBACK",
    activeProvider,
  };
}

function normalizeKenyaPhone254(raw?: string): string {
  const digits = (raw || "254708374149").replace(/\D/g, "");
  if (digits.startsWith("254") && digits.length === 12) return digits;
  if (digits.startsWith("0") && digits.length === 10) return `254${digits.slice(1)}`;
  return "254708374149";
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
  const daraja = getDarajaConfig();
  const intasend = getIntaSendConfig();
  const kesAmount = Math.round((usdCents / 100) * DEFAULT_KES_PER_USD);
  const baseUsdcAmount = (usdCents / 100).toFixed(2);
  const stkPushPromptRef = `STK-MPESA-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

  // Priority 1: Live IntaSend M-Pesa STK Push (works in both sandbox & live Kenya Safaricom!)
  if (intasend.hasRealCreds) {
    try {
      const phone254 = normalizeKenyaPhone254(mpesaPhone);
      const demoStkKes = intasend.isLiveKey ? Math.min(kesAmount, 10) : kesAmount;
      const resp = await fetch(`${intasend.baseUrl}/api/v1/payment/mpesa-stk-push/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${intasend.secretKey}`,
        },
        body: JSON.stringify({
          amount: Math.max(1, demoStkKes),
          phone_number: phone254,
          api_ref: `silkrail-${crypto.randomBytes(4).toString("hex")}`,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (resp.ok) {
        const json = (await resp.json()) as Record<string, unknown>;
        const inv = (json.invoice as Record<string, unknown>) ?? json;
        const invoiceId = String(inv.invoice_id ?? json.id ?? `is_${crypto.randomBytes(4).toString("hex")}`);
        const record: FiatOnrampRecord = {
          provider: "FONBNK",
          corridor: "KE_MPESA",
          quoteId: `intasend_${invoiceId}`,
          orderId: invoiceId,
          rail: "ke_safaricom_mpesa",
          institution: intasend.isLiveKey
            ? "Safaricom M-Pesa STK Push (IntaSend Live)"
            : "Safaricom M-Pesa STK Push (IntaSend Sandbox)",
          localCurrency: "KES",
          localAmount: kesAmount,
          fxRatePerUsd: DEFAULT_KES_PER_USD,
          badge: "LIVE_TESTNET",
          baseUsdcAmount,
          treasuryWalletAddress: TREASURY_BASE_WALLET,
          stkPushPromptRef: invoiceId,
          webhookEventType: "fonbnk.order_completed",
          rawResponse: json,
        };
        traceStore.emitXRay({
          type: "ONRAMP_QUOTE",
          badge: "LIVE_TESTNET",
          title: `Live M-Pesa STK Push Triggered via IntaSend (${invoiceId})`,
          summary: `KES ${kesAmount.toLocaleString()} -> ${baseUsdcAmount} Base USDC (${phone254})`,
          payload: { provider: "INTASEND", invoiceId, phone254, kesAmount, baseUsdcAmount, raw: json },
        });
        return record;
      }
    } catch {
      // Fall through to Daraja / Fonbnk / fallback
    }
  }

  // Priority 2: Live Safaricom Daraja M-Pesa Express STK Push API
  if (daraja.hasRealCreds) {
    try {
      const auth = Buffer.from(`${daraja.consumerKey}:${daraja.consumerSecret}`).toString("base64");
      const tokResp = await fetch(
        `${daraja.baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
        {
          headers: { Authorization: `Basic ${auth}` },
          signal: AbortSignal.timeout(8_000),
        },
      );
      if (tokResp.ok) {
        const tokJson = (await tokResp.json()) as { access_token?: string };
        if (tokJson.access_token) {
          const now = new Date();
          const pad = (n: number) => String(n).padStart(2, "0");
          const timestamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`;
          const password = Buffer.from(`${daraja.shortCode}${daraja.passkey}${timestamp}`).toString("base64");
          const phone254 = normalizeKenyaPhone254(mpesaPhone);
          const stkResp = await fetch(`${daraja.baseUrl}/mpesa/stkpush/v1/processrequest`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${tokJson.access_token}`,
            },
            body: JSON.stringify({
              BusinessShortCode: daraja.shortCode,
              Password: password,
              Timestamp: timestamp,
              TransactionType: "CustomerPayBillOnline",
              Amount: Math.max(1, Math.min(kesAmount, 1000)),
              PartyA: phone254,
              PartyB: daraja.shortCode,
              PhoneNumber: phone254,
              CallBackURL: daraja.callbackUrl,
              AccountReference: "SilkRailPOS",
              TransactionDesc: "SilkRail Counter Checkout",
            }),
            signal: AbortSignal.timeout(10_000),
          });
          if (stkResp.ok) {
            const json = (await stkResp.json()) as Record<string, unknown>;
            const checkoutReqId = String(
              json.CheckoutRequestID ?? `daraja_${crypto.randomBytes(4).toString("hex")}`,
            );
            const record: FiatOnrampRecord = {
              provider: "FONBNK",
              corridor: "KE_MPESA",
              quoteId: checkoutReqId,
              orderId: String(json.MerchantRequestID ?? checkoutReqId),
              rail: "ke_safaricom_mpesa",
              institution: "Safaricom Daraja M-Pesa STK Push",
              localCurrency: "KES",
              localAmount: kesAmount,
              fxRatePerUsd: DEFAULT_KES_PER_USD,
              badge: "LIVE_TESTNET",
              baseUsdcAmount,
              treasuryWalletAddress: TREASURY_BASE_WALLET,
              stkPushPromptRef: checkoutReqId,
              webhookEventType: "fonbnk.order_completed",
              rawResponse: json,
            };
            traceStore.emitXRay({
              type: "ONRAMP_QUOTE",
              badge: "LIVE_TESTNET",
              title: `Live Safaricom Daraja M-Pesa STK Push (${checkoutReqId})`,
              summary: `KES ${kesAmount.toLocaleString()} -> ${baseUsdcAmount} Base USDC via Safaricom Daraja`,
              payload: { provider: "SAFARICOM_DARAJA", checkoutReqId, kesAmount, baseUsdcAmount, raw: json },
            });
            return record;
          }
        }
      }
    } catch {
      // Fall through cleanly
    }
  }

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
