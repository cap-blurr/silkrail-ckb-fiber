/**
 * ARCHITECTURE:
 *   ROLE: Generates HS-coded Commercial Invoices (LLM or deterministic fallback) and computes CKB blake2b-256 hashes.
 *   CALLED BY: apps/api/src/routes/trades.ts (Step 2 of trade pipeline).
 *   CALLS: @ckb-ccc/shell (ccc.hashCkb), optional OpenAI Chat Completions API, traceStore.
 *   ASSETS & STATE: Produces canonical invoice JSON, invoiceHash (32B), and supplierIdHash (32B) anchored on CKB L1.
 *   SECURITY INVARIANT: Canonical key-sorted JSON ensures deterministic blake2b-256 invoiceHash across off-chain & on-chain proofs.
 */

import crypto from "node:crypto";
import { ccc } from "@ckb-ccc/shell";
import type {
  BankRail,
  CommercialInvoice,
  Hex32,
  InvoiceLineItem,
} from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";

export interface InvoiceInput {
  importerName: string;
  importerKraPin?: string;
  supplierName: string;
  supplierRegistration?: string;
  bankRail: BankRail;
  beneficiaryAccount?: string;
  beneficiarySwift?: string;
  itemDescription: string;
  quantity: number;
  usdCents: number;
}

function inferHsCode(description: string): string {
  const d = description.toLowerCase();
  if (d.includes("iphone") || d.includes("phone") || d.includes("samsung") || d.includes("pixel")) {
    return "8517.13.00"; // Smartphones
  }
  if (d.includes("macbook") || d.includes("laptop") || d.includes("thinkpad")) {
    return "8471.30.00"; // Portable automatic data processing machines
  }
  if (d.includes("solar") || d.includes("inverter") || d.includes("battery")) {
    return "8504.40.99"; // Static converters / inverters
  }
  if (d.includes("airpod") || d.includes("earbud") || d.includes("speaker")) {
    return "8518.30.00"; // Headphones & earphones
  }
  return "8517.13.00";
}

function canonicalize(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a.localeCompare(b),
    );
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalize(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function computeCkbBlake2b(text: string): Hex32 {
  const bytes = new TextEncoder().encode(text);
  return ccc.hashCkb(bytes) as Hex32;
}

export function computeSupplierIdHash(supplierName: string, beneficiaryAccount: string): Hex32 {
  return computeCkbBlake2b(`${supplierName.trim()}:${beneficiaryAccount.trim()}`);
}

export async function generateCommercialInvoice(input: InvoiceInput): Promise<CommercialInvoice> {
  const invoiceNumber = `SR-INV-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
  const issuedAt = new Date().toISOString();
  const quantity = Math.max(1, Math.floor(input.quantity || 1));
  const unitUsdCents = Math.max(1, Math.round(input.usdCents / quantity));

  const beneficiaryAccount =
    input.beneficiaryAccount?.trim() ||
    (input.bankRail === "HK_CHATS"
      ? "HK-808-492011-838"
      : input.bankRail === "XTRANSFER_USD"
        ? "XT-USD-880291402"
        : "LLG-EXP-77410293");

  const beneficiarySwift =
    input.beneficiarySwift?.trim() ||
    (input.bankRail === "HK_CHATS"
      ? "HSBCHKHHHKH"
      : input.bankRail === "XTRANSFER_USD"
        ? "DHBKHKHHXXX"
        : "CITIHKHXXXX");

  let hsCode = inferHsCode(input.itemDescription);
  let generatorMode: "OPENAI_LLM" | "DETERMINISTIC_FALLBACK" = "DETERMINISTIC_FALLBACK";

  const apiKey = process.env.OPENAI_API_KEY;
  if (apiKey && apiKey.startsWith("sk-") && !apiKey.includes("optional_")) {
    try {
      const resp = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content:
                "Return strict JSON {\"hsCode\":\"XXXX.XX.XX\"} for East Africa to Shenzhen/Hong Kong electronics customs compliance.",
            },
            {
              role: "user",
              content: `Item: ${input.itemDescription}, Qty: ${quantity}, Total USD: ${(input.usdCents / 100).toFixed(2)}`,
            },
          ],
        }),
        signal: AbortSignal.timeout(8_000),
      });
      if (resp.ok) {
        const json = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const parsed = JSON.parse(json.choices?.[0]?.message?.content ?? "{}") as {
          hsCode?: string;
        };
        if (parsed.hsCode && /^\d{4}\.\d{2}\.\d{2}$/.test(parsed.hsCode)) {
          hsCode = parsed.hsCode;
          generatorMode = "OPENAI_LLM";
        }
      }
    } catch {
      // Fall back cleanly to deterministic HS extractor
    }
  }

  const imeiManifestHash = computeCkbBlake2b(`${invoiceNumber}:${input.itemDescription}:${quantity}`);
  const items: InvoiceLineItem[] = [
    {
      description: input.itemDescription,
      hsCode,
      quantity,
      unitUsdCents,
      imeiManifestHash,
    },
  ];

  const coreInvoice = {
    invoiceNumber,
    issuedAt,
    incoterms: "FOB Shenzhen" as const,
    importerName: input.importerName,
    importerKraPin: input.importerKraPin?.trim() || "P051948271K",
    supplierName: input.supplierName,
    supplierRegistration: input.supplierRegistration?.trim() || "HK-CR-2948103 (Shenzhen Export)",
    beneficiaryBankRail: input.bankRail,
    beneficiaryAccount,
    beneficiarySwift,
    items,
    totalUsdCents: input.usdCents,
    generatorMode,
  };

  const canonicalJson = canonicalize(coreInvoice);
  const invoiceHash = computeCkbBlake2b(canonicalJson);

  const invoice: CommercialInvoice = {
    ...coreInvoice,
    canonicalJson,
    invoiceHash,
  };

  traceStore.emitXRay({
    type: "AI_INVOICE_HASHED",
    badge: generatorMode === "OPENAI_LLM" ? "LIVE_TESTNET" : "SANDBOX_SIMULATED",
    title: `Commercial Invoice ${invoiceNumber} Hashed (HS ${hsCode})`,
    summary: `blake2b-256 invoiceHash computed via ${generatorMode} for ${quantity}x ${input.itemDescription} ($${(input.usdCents / 100).toFixed(2)})`,
    invoiceHash,
    payload: {
      invoiceNumber,
      hsCode,
      generatorMode,
      beneficiaryBankRail: input.bankRail,
      beneficiarySwift,
      invoiceHash,
    },
  });

  return invoice;
}
