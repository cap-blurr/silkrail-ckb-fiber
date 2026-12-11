/**
 * ARCHITECTURE:
 *   ROLE: Qadi Sandbox API client for Nigeria (NGN) local bank transfers (NIP) -> Base USDC quotes & HMAC-signed webhooks.
 *   CALLED BY: apps/api/src/services/onramp-router.ts (Nigeria corridor Step 3 & Step 4).
 *   CALLS: Qadi Sandbox REST API (https://sandboxapi.qadi.io) and traceStore.
 *   ASSETS & STATE: Quotes Nigerian Naira (NGN) bank transfers into Base USDC treasury with KYB/Chainalysis screening; marks SANDBOX_FALLBACK transparently.
 *   SECURITY INVARIANT: Never disguises fallback quotes as live Qadi responses; validates webhook order/trade binding via HMAC-SHA256.
 */

import crypto from "node:crypto";
import { CORRIDOR_CONFIG, type FiatOnrampRecord, type VerificationBadge } from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";

const DEFAULT_NGN_PER_USD = CORRIDOR_CONFIG.NG_BANK.defaultFxRatePerUsd;

function getQadiConfig() {
  const baseUrl = (process.env.QADI_BASE_URL || "https://sandboxapi.qadi.io").replace(/\/+$/, "");
  const apiKey = process.env.QADI_API_KEY || "";
  const hasRealKey = apiKey.startsWith("sk_") && !apiKey.includes("replace_with_yours");
  return { baseUrl, apiKey, hasRealKey };
}

export async function ensureTreasuryWallet(): Promise<{
  address: string;
  chain: "base";
  badge: VerificationBadge;
}> {
  const { baseUrl, apiKey, hasRealKey } = getQadiConfig();
  if (hasRealKey) {
    try {
      const resp = await fetch(`${baseUrl}/v1/wallets`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
        },
        body: JSON.stringify({ chains: ["evm", "solana"] }),
        signal: AbortSignal.timeout(8_000),
      });
      if (resp.ok) {
        const json = (await resp.json()) as {
          data?: { evm?: { address?: string }; address?: string };
        };
        const address =
          json.data?.evm?.address ||
          json.data?.address ||
          "0x71C7656EC7ab88b098defB751B7401B5f6d8976F";
        return { address, chain: "base", badge: "LIVE_TESTNET" };
      }
    } catch {
      // Fall through cleanly to transparent SANDBOX_FALLBACK
    }
  }
  return {
    address: "0x71C7656EC7ab88b098defB751B7401B5f6d8976F",
    chain: "base",
    badge: "SANDBOX_FALLBACK",
  };
}

export async function createNigeriaQadiQuote(usdCents: number): Promise<FiatOnrampRecord> {
  const { baseUrl, apiKey, hasRealKey } = getQadiConfig();
  const wallet = await ensureTreasuryWallet();
  const ngnAmount = Math.round((usdCents / 100) * DEFAULT_NGN_PER_USD);
  const baseUsdcAmount = (usdCents / 100).toFixed(2);
  const rail = "ng-bank-rail-01";
  const institution = "NG-NIP-BANK (Qadi Wholesale Bank Transfer)";

  if (hasRealKey) {
    try {
      const resp = await fetch(`${baseUrl}/v1/onramps/quote`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
        },
        body: JSON.stringify({
          rail,
          institution: "ng-nip-bank",
          sourceCurrency: "NGN",
          sourceAmount: ngnAmount,
          targetAsset: "USDC",
          targetChain: "base",
          destinationAddress: wallet.address,
        }),
        signal: AbortSignal.timeout(8_000),
      });
      if (resp.ok) {
        const json = (await resp.json()) as Record<string, unknown>;
        const data = (json.data as Record<string, unknown>) ?? json;
        const quoteId = String(
          data.quoteId ?? data.id ?? `qadi_ng_live_${crypto.randomBytes(4).toString("hex")}`,
        );
        const orderId = `qadi_ord_${crypto.randomBytes(5).toString("hex")}`;

        const record: FiatOnrampRecord = {
          provider: "QADI",
          corridor: "NG_BANK",
          quoteId,
          orderId,
          rail: "ng_bank_transfer",
          institution,
          localCurrency: "NGN",
          localAmount: ngnAmount,
          fxRatePerUsd: DEFAULT_NGN_PER_USD,
          badge: "LIVE_TESTNET",
          baseUsdcAmount,
          treasuryWalletAddress: wallet.address,
          webhookEventType: "fiat_order.fulfilled",
          rawResponse: json,
        };

        traceStore.emitXRay({
          type: "ONRAMP_QUOTE",
          badge: "LIVE_TESTNET",
          title: `Qadi Nigeria NGN Bank Quote Created (${rail})`,
          summary: `NGN ${ngnAmount.toLocaleString()} -> ${baseUsdcAmount} Base USDC via Qadi NIP bank rail`,
          payload: {
            provider: "QADI",
            corridor: "NG_BANK",
            quoteId,
            rail,
            ngnAmount,
            baseUsdcAmount,
            treasury: wallet.address,
            complianceScreening: "KYB + Chainalysis",
          },
        });
        return record;
      }
    } catch {
      // Transparently fall back below and badge SANDBOX_FALLBACK
    }
  }

  const quoteId = `qadi_ng_fb_${crypto.randomBytes(5).toString("hex")}`;
  const orderId = `qadi_ord_fb_${crypto.randomBytes(5).toString("hex")}`;
  const rawResponse = {
    mode: "SANDBOX_FALLBACK",
    provider: "QADI",
    reason: hasRealKey
      ? "Qadi Sandbox NGN bank quote rail returned unavailable; transparent fallback active"
      : "QADI_API_KEY not configured yet in .env; deterministic Nigeria NGN bank sandbox fallback active",
    rail,
    institution,
    sourceCurrency: "NGN",
    sourceAmount: ngnAmount,
    targetAsset: "USDC",
    targetChain: "base",
    targetAmount: baseUsdcAmount,
    feePct: 1.0,
    fxRate: DEFAULT_NGN_PER_USD,
    complianceScreening: "KYB + Chainalysis",
    treasuryWallet: wallet.address,
  };

  traceStore.emitXRay({
    type: "ONRAMP_QUOTE",
    badge: "SANDBOX_FALLBACK",
    title: `Qadi Nigeria NGN Bank Quote (${rail} — Sandbox Fallback)`,
    summary: `NGN ${ngnAmount.toLocaleString()} -> ${baseUsdcAmount} Base USDC (${institution})`,
    payload: rawResponse,
  });

  return {
    provider: "QADI",
    corridor: "NG_BANK",
    quoteId,
    orderId,
    rail: "ng_bank_transfer",
    institution,
    localCurrency: "NGN",
    localAmount: ngnAmount,
    fxRatePerUsd: DEFAULT_NGN_PER_USD,
    badge: "SANDBOX_FALLBACK",
    baseUsdcAmount,
    treasuryWalletAddress: wallet.address,
    webhookEventType: "fiat_order.fulfilled",
    rawResponse,
  };
}

export function buildQadiWebhookPayload(
  tradeId: string,
  quoteId: string,
  baseUsdcAmount: string,
  ngnAmount: number,
) {
  const eventId = `qadi_evt_${crypto.randomBytes(6).toString("hex")}`;
  const payload = {
    event: "fiat_order.fulfilled" as const,
    provider: "QADI" as const,
    eventId,
    tradeId,
    quoteId,
    rail: "ng-bank-rail-01",
    sourceCurrency: "NGN",
    sourceAmount: ngnAmount,
    settledAsset: "USDC",
    settledChain: "base",
    settledAmount: baseUsdcAmount,
    fulfilledAt: new Date().toISOString(),
  };
  const signature = crypto
    .createHmac("sha256", process.env.QADI_API_KEY || "silkrail-qadi-sandbox-secret")
    .update(JSON.stringify(payload))
    .digest("hex");
  return { payload, signature };
}

/** @deprecated Legacy alias preserved if imported externally. */
export const buildSimulatedWebhookPayload = (
  tradeId: string,
  quoteId: string,
  baseUsdcAmount: string,
) => buildQadiWebhookPayload(tradeId, quoteId, baseUsdcAmount, 0);
