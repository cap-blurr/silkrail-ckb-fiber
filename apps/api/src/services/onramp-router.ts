/**
 * ARCHITECTURE:
 *   ROLE: Corridor-specialized fiat on-ramp dispatcher routing Kenya KES M-Pesa -> Fonbnk and Nigeria NGN Bank -> Qadi.
 *   CALLED BY: apps/api/src/routes/trades.ts (Steps 3 & 4 of trade settlement pipeline).
 *   CALLS: apps/api/src/services/fonbnk.ts and apps/api/src/services/qadi.ts.
 *   ASSETS & STATE: Produces standardized FiatOnrampRecord quotes and HMAC-signed webhook confirmation payloads for Base USDC treasury.
 *   SECURITY INVARIANT: Strictly isolates mobile-money (Fonbnk KE) and wholesale bank transfer (Qadi NG) rails with transparent SANDBOX_FALLBACK badging.
 */

import type { FiatOnrampRecord, PaymentCorridor } from "@silkrail/shared";
import { buildFonbnkWebhookPayload, createKenyaFonbnkQuote } from "./fonbnk.js";
import { buildQadiWebhookPayload, createNigeriaQadiQuote } from "./qadi.js";

export async function createCorridorQuote(params: {
  corridor: PaymentCorridor;
  usdCents: number;
  mpesaPhone?: string;
}): Promise<FiatOnrampRecord> {
  if (params.corridor === "NG_BANK") {
    return createNigeriaQadiQuote(params.usdCents);
  }
  return createKenyaFonbnkQuote(params.usdCents, params.mpesaPhone);
}

export function buildCorridorWebhookPayload(params: {
  corridor: PaymentCorridor;
  tradeId: string;
  quoteId: string;
  baseUsdcAmount: string;
  localAmount: number;
}) {
  if (params.corridor === "NG_BANK") {
    return buildQadiWebhookPayload(
      params.tradeId,
      params.quoteId,
      params.baseUsdcAmount,
      params.localAmount,
    );
  }
  return buildFonbnkWebhookPayload(
    params.tradeId,
    params.quoteId,
    params.baseUsdcAmount,
    params.localAmount,
  );
}
