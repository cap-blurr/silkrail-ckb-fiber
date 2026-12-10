/**
 * ARCHITECTURE:
 *   ROLE: Generates HS-coded Commercial Invoices (LLM or deterministic fallback) and computes CKB blake2b-256 hashes.
 *   CALLED BY: apps/api/src/routes/trades.ts (Step 2 of trade pipeline).
 *   CALLS: @ckb-ccc/shell (ccc.hashCkb), optional GLM / Z.ai multimodal Chat Completions API, traceStore.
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

/**
 * A messy supplier invoice the importer snaps or forwards: a photo of a
 * Huaqiangbei receipt, a scanned PDF proforma, etc. GLM reads it directly.
 */
export interface InvoiceAttachment {
  kind: "image" | "pdf";
  mimeType: string; // e.g. "image/jpeg", "image/png", "application/pdf"
  dataBase64: string; // raw base64, no data: prefix
}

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
  /** Optional invoice images / PDFs for GLM multimodal classification. */
  attachments?: InvoiceAttachment[];
}

type GlmContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

/** GLM (Z.ai / Zhipu) multimodal HS-code classifier. OpenAI-compatible wire format. */
async function classifyWithGlm(
  promptText: string,
  attachments: InvoiceAttachment[],
): Promise<{ hsCode?: string; detectedItem?: string } | null> {
  const apiKey = process.env.GLM_API_KEY || process.env.ZAI_API_KEY;
  if (!apiKey || apiKey.includes("replace") || apiKey.includes("optional_")) {
    return null;
  }

  const baseUrl = process.env.GLM_BASE_URL || "https://api.z.ai/api/paas/v4/chat/completions";
  const hasAttachments = attachments.length > 0;
  // GLM-5.3-Flash handles both text and multimodal (image/PDF) invoice intake.
  // Override via env only if you need a different tier.
  const model = hasAttachments
    ? process.env.GLM_VISION_MODEL || "GLM-5.3-Flash"
    : process.env.GLM_MODEL || "GLM-5.3-Flash";

  const userContent: string | GlmContentPart[] = hasAttachments
    ? [
        { type: "text", text: promptText },
        ...attachments.map(
          (a): GlmContentPart => ({
            type: "image_url",
            image_url: { url: `data:${a.mimeType};base64,${a.dataBase64}` },
          }),
        ),
      ]
    : promptText;

  const resp = await fetch(baseUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        {
          role: "system",
          content:
            'You classify electronics imports from Shenzhen/Hong Kong into East Africa for customs. ' +
            'Read any attached invoice image or PDF (Chinese or English). ' +
            'Return STRICT JSON only: {"hsCode":"XXXX.XX.XX","detectedItem":"short item name"}. ' +
            "No prose, no markdown fences.",
        },
        { role: "user", content: userContent },
      ],
    }),
    signal: AbortSignal.timeout(20_000),
  });

  if (!resp.ok) {
    return null;
  }

  const json = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const raw = json.choices?.[0]?.message?.content ?? "";
  // GLM occasionally wraps JSON in ```json fences; strip them before parsing.
  const cleaned = raw.replace(/```json\s*|\s*```/g, "").trim();
  try {
    return JSON.parse(cleaned) as { hsCode?: string; detectedItem?: string };
  } catch {
    return null;
  }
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
  let generatorMode: "GLM_VISION" | "GLM_TEXT" | "DETERMINISTIC_FALLBACK" =
    "DETERMINISTIC_FALLBACK";
  let glmDetectedItem: string | undefined;

  const attachments = input.attachments ?? [];
  const promptText = `Item: ${input.itemDescription}, Qty: ${quantity}, Total USD: ${(
    input.usdCents / 100
  ).toFixed(2)}.${
    attachments.length
      ? " Classify using the attached supplier invoice image/PDF."
      : ""
  }`;

  try {
    const glm = await classifyWithGlm(promptText, attachments);
    if (glm?.hsCode && /^\d{4}\.\d{2}\.\d{2}$/.test(glm.hsCode)) {
      hsCode = glm.hsCode;
      generatorMode = attachments.length ? "GLM_VISION" : "GLM_TEXT";
      glmDetectedItem = glm.detectedItem?.trim() || undefined;
    }
  } catch {
    // Fall back cleanly to the deterministic HS extractor.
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

  const usedGlm = generatorMode === "GLM_VISION" || generatorMode === "GLM_TEXT";
  traceStore.emitXRay({
    type: "AI_INVOICE_HASHED",
    badge: usedGlm ? "LIVE_TESTNET" : "SANDBOX_SIMULATED",
    title: `Commercial Invoice ${invoiceNumber} Hashed (HS ${hsCode})`,
    summary: `blake2b-256 invoiceHash computed via ${generatorMode}${
      generatorMode === "GLM_VISION" ? ` (read ${attachments.length} attachment(s))` : ""
    } for ${quantity}x ${input.itemDescription} ($${(input.usdCents / 100).toFixed(2)})`,
    invoiceHash,
    payload: {
      invoiceNumber,
      hsCode,
      generatorMode,
      attachmentCount: attachments.length,
      glmDetectedItem,
      beneficiaryBankRail: input.bankRail,
      beneficiarySwift,
      invoiceHash,
    },
  });

  return invoice;
}
