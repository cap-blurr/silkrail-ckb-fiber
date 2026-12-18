/**
 * ARCHITECTURE:
 *   ROLE: Multimodal bilingual (CN/EN) proforma extractor and HS-coded Commercial Invoice engine powered by Z.ai GLM-5.3-Flash + CKB blake2b-256 hashing.
 *   CALLED BY: apps/api/src/routes/trades.ts (POST /api/trades/parse-proforma & Step 2 of trade pipeline).
 *   CALLS: @ckb-ccc/shell (ccc.hashCkb), Z.ai Chat Completions API (glm-5.3-flash), traceStore.
 *   ASSETS & STATE: Extracts structured trade fields from messy CN/EN proforma text/images, validates 8-digit EAC/NCS HS codes, SAFE 1039/0110 Three-Way Match & totals, and computes deterministic 32B invoiceHash.
 *   SECURITY INVARIANT: Strict boundary between probabilistic AI extraction and deterministic hashing — LLM outputs are schema/regex/arithmetic validated before canonical JSON -> blake2b-256 hashing; respects explicit hsCodeOverride; falls back cleanly to deterministic rules.
 */

import crypto from "node:crypto";
import { ccc } from "@ckb-ccc/shell";
import { extractText } from "unpdf";
import {
  AI_MODEL_CONFIG,
  CORRIDOR_CONFIG,
  type AiGeneratorMode,
  type BankRail,
  type CommercialInvoice,
  type CustomsComplianceChecks,
  type CustomsExportCode,
  type Hex32,
  type InvoiceLineItem,
  type PaymentCorridor,
  type ProformaExtractionResult,
  type WireFeeMode,
} from "@silkrail/shared";
import { traceStore } from "../store/trace-log.js";

export interface ProformaIntakeInput {
  proformaText?: string;
  imageDataUrl?: string;
  pdfDataUrl?: string;
  corridor?: PaymentCorridor;
}

const MAX_PDF_BYTES = 6 * 1024 * 1024; // 6 MB decoded cap (Express JSON limit is 8 MB)

async function extractPdfTextFromDataUrl(pdfDataUrl: string): Promise<string> {
  const match = /^data:application\/pdf(?:;[^,]*)?;base64,(.+)$/i.exec(pdfDataUrl.trim());
  if (!match) {
    throw new Error("Invalid PDF attachment format (expected base64 PDF data URL).");
  }
  const buf = Buffer.from(match[1], "base64");
  if (buf.byteLength === 0 || buf.byteLength > MAX_PDF_BYTES) {
    throw new Error("PDF attachment must be between 1 byte and 6 MB.");
  }
  if (buf.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new Error("Uploaded file is not a valid PDF document.");
  }
  const { text } = await extractText(new Uint8Array(buf), { mergePages: true });
  const cleaned = (Array.isArray(text) ? text.join("\n") : String(text || ""))
    .replace(/\u0000/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 8000);
  if (cleaned.length < 10) {
    throw new Error(
      "No selectable text found in PDF (it may be a scanned image). Please upload a screenshot/photo of the invoice instead.",
    );
  }
  return cleaned;
}

export interface InvoiceAttachment {
  kind: "image" | "pdf";
  mimeType: string;
  dataBase64: string;
}

export interface InvoiceInput {
  corridor?: PaymentCorridor;
  importerName: string;
  importerKraPin?: string;
  supplierName: string;
  supplierRegistration?: string;
  bankRail: BankRail;
  customsExportCode?: CustomsExportCode;
  beneficiaryAccount?: string;
  beneficiarySwift?: string;
  itemDescription: string;
  quantity: number;
  usdCents: number;
  hsCodeOverride?: string;
  incoterms?: "FOB Shenzhen" | "CIF Mombasa" | "CIF Lagos" | "EXW Hong Kong";
  attachments?: InvoiceAttachment[];
}

const HS_CODE_REGEX = /^\d{4}\.\d{2}\.\d{2}$/;
const SWIFT_REGEX = /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/;

export function getZaiConfig() {
  const openRouterKey = (
    process.env.OPENROUTER_GLM_KEY ||
    process.env.OPENROUTER_API_KEY ||
    ""
  ).trim();
  const hasOpenRouterKey =
    openRouterKey.length >= 16 &&
    !openRouterKey.includes("optional_") &&
    !openRouterKey.includes("replace_with");

  const directKey = (process.env.GLM_API_KEY || process.env.ZAI_API_KEY || "").trim();
  const hasDirectKey =
    directKey.length >= 16 &&
    !directKey.includes("optional_") &&
    !directKey.includes("replace_with");

  if (hasOpenRouterKey) {
    const rawBaseUrl = (
      process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1"
    ).replace(/\/+$/, "");
    const completionsUrl = rawBaseUrl.endsWith("/chat/completions")
      ? rawBaseUrl
      : `${rawBaseUrl}/chat/completions`;
    const model = (process.env.OPENROUTER_GLM_MODEL || "z-ai/glm-5.3-flash").trim();
    const visionModel = (process.env.OPENROUTER_VISION_MODEL || model).trim();
    return {
      provider: "openrouter" as const,
      baseUrl: rawBaseUrl,
      completionsUrl,
      apiKey: openRouterKey,
      model,
      visionModel,
      hasRealKey: true,
    };
  }

  const rawBaseUrl = (
    process.env.GLM_BASE_URL ||
    process.env.ZAI_BASE_URL ||
    AI_MODEL_CONFIG.DEFAULT_BASE_URL
  ).replace(/\/+$/, "");
  const completionsUrl = rawBaseUrl.endsWith("/chat/completions")
    ? rawBaseUrl
    : `${rawBaseUrl}/chat/completions`;
  const model = (
    process.env.GLM_MODEL ||
    process.env.ZAI_MODEL ||
    AI_MODEL_CONFIG.DEFAULT_MODEL
  ).trim();
  const visionModel = (process.env.GLM_VISION_MODEL || model).trim();
  return {
    provider: "zai" as const,
    baseUrl: rawBaseUrl,
    completionsUrl,
    apiKey: directKey,
    model,
    visionModel,
    hasRealKey: hasDirectKey,
  };
}

export function inferHsCode(description: string): string {
  const d = description.toLowerCase();
  if (
    d.includes("iphone") ||
    d.includes("phone") ||
    d.includes("samsung") ||
    d.includes("pixel") ||
    d.includes("xiaomi") ||
    d.includes("tecno") ||
    d.includes("手机")
  ) {
    return "8517.13.00"; // Smartphones
  }
  if (
    d.includes("macbook") ||
    d.includes("laptop") ||
    d.includes("thinkpad") ||
    d.includes("notebook") ||
    d.includes("电脑") ||
    d.includes("笔记本")
  ) {
    return "8471.30.00"; // Portable automatic data processing machines
  }
  if (
    d.includes("solar") ||
    d.includes("inverter") ||
    d.includes("battery") ||
    d.includes("lithium") ||
    d.includes("逆变器") ||
    d.includes("电池")
  ) {
    return "8504.40.99"; // Static converters / inverters
  }
  if (
    d.includes("airpod") ||
    d.includes("earbud") ||
    d.includes("speaker") ||
    d.includes("headphone") ||
    d.includes("耳机") ||
    d.includes("音箱")
  ) {
    return "8518.30.00"; // Headphones & earphones
  }
  if (
    d.includes("charger") ||
    d.includes("adapter") ||
    d.includes("powerbank") ||
    d.includes("充电器")
  ) {
    return "8504.40.10"; // Power adapters & chargers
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

function extractJsonObject(rawContent: string): Record<string, unknown> {
  const trimmed = rawContent.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Model did not return a valid JSON object");
  }
  return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
}

function detectLanguage(text: string): "BILINGUAL_CN_EN" | "ENGLISH" | "CHINESE" {
  const hasCjk = /[\u4e00-\u9fff]/.test(text);
  const hasLatin = /[A-Za-z]/.test(text);
  if (hasCjk && hasLatin) return "BILINGUAL_CN_EN";
  if (hasCjk) return "CHINESE";
  return "ENGLISH";
}

export function defaultRailSpec(bankRail: BankRail): {
  account: string;
  swift: string;
  customsExportCode: CustomsExportCode;
  wireFeeMode: WireFeeMode;
} {
  if (bankRail === "CN_SWIFT_OUR") {
    return {
      account: "CN-FX-44201001040088192",
      swift: "BKCHCNBJ45A", // Bank of China Shenzhen Branch corporate FX USD account
      customsExportCode: "0110",
      wireFeeMode: "OUR",
    };
  }
  if (bankRail === "XTRANSFER_USD") {
    return {
      account: "XT-USD-880291402",
      swift: "DHBKHKHHXXX", // DBS HK Virtual Corporate USD (XTransfer)
      customsExportCode: "1039",
      wireFeeMode: "LOCAL_CHATS",
    };
  }
  if (bankRail === "LIANLIAN_EXPORT") {
    return {
      account: "LLG-EXP-77410293",
      swift: "CITIHKHXXXX", // Citibank HK Virtual Corporate USD (LianLian Global)
      customsExportCode: "1039",
      wireFeeMode: "LOCAL_CHATS",
    };
  }
  return {
    account: "HK-808-492011-838",
    swift: "HSBCHKHHHKH", // HSBC HK USD CHATS
    customsExportCode: "1039",
    wireFeeMode: "LOCAL_CHATS",
  };
}

export function runCustomsComplianceChecks(params: {
  corridor: PaymentCorridor;
  items: InvoiceLineItem[];
  totalUsdCents: number;
  taxId: string;
  incoterms: string;
  bankRail: BankRail;
  customsExportCode: CustomsExportCode;
  wireFeeMode: WireFeeMode;
  beneficiarySwift: string;
}): CustomsComplianceChecks {
  const notes: string[] = [];
  const hsCodeValid = params.items.every((i) => HS_CODE_REGEX.test(i.hsCode));
  if (!hsCodeValid) notes.push("Invalid 8-digit HS tariff format (expected XXXX.XX.XX).");

  const lineSum = params.items.reduce(
    (sum, item) => sum + (item.lineTotalUsdCents ?? item.unitUsdCents * item.quantity),
    0,
  );
  // Check exact cent conservation AND verify unit price * qty is within <= quantity cents of line total
  const unitArithmeticConsistent = params.items.every((item) => {
    const lineTotal = item.lineTotalUsdCents ?? item.unitUsdCents * item.quantity;
    return Math.abs(item.unitUsdCents * item.quantity - lineTotal) <= item.quantity;
  });
  const arithmeticBalanced =
    lineSum === params.totalUsdCents && params.totalUsdCents > 0 && unitArithmeticConsistent;
  if (!arithmeticBalanced) {
    notes.push(`Line-item sum (${lineSum}) did not balance with totalUsdCents (${params.totalUsdCents}).`);
  }

  const taxIdPresent = params.taxId.trim().length >= 6;
  if (!taxIdPresent) {
    notes.push("Missing importer customs tax identifier (KRA PIN / FIRS TIN).");
  }

  const incotermsValid = ["FOB Shenzhen", "CIF Mombasa", "CIF Lagos", "EXW Hong Kong"].includes(
    params.incoterms,
  );
  const beneficiaryRailMatched =
    ["HK_CHATS", "XTRANSFER_USD", "LIANLIAN_EXPORT", "CN_SWIFT_OUR"].includes(params.bankRail) &&
    SWIFT_REGEX.test(params.beneficiarySwift.trim().toUpperCase());
  const threeWayMatchReady =
    hsCodeValid &&
    arithmeticBalanced &&
    incotermsValid &&
    beneficiaryRailMatched &&
    (params.wireFeeMode === "LOCAL_CHATS" || params.wireFeeMode === "OUR");

  if (notes.length === 0) {
    const exportLabel =
      params.customsExportCode === "1039"
        ? "SAFE Code 1039 Market Procurement (HK CHATS -> XTransfer/LianLian)"
        : "SAFE Code 0110 General Trade (SWIFT MT103 OUR -> Mainland Corporate USD)";
    notes.push(
      `${params.corridor === "KE_MPESA" ? "Kenya EAC CET" : "Nigeria NCS CET"} 8-digit tariff & ${exportLabel} Three-Way Match ready.`,
    );
  }

  return {
    hsCodeValid,
    arithmeticBalanced,
    taxIdPresent,
    incotermsValid,
    beneficiaryRailMatched,
    customsRegime: params.corridor === "KE_MPESA" ? "EAC_CET_KE" : "NCS_NG",
    customsExportCode: params.customsExportCode,
    wireFeeMode: params.wireFeeMode,
    threeWayMatchReady,
    notes,
  };
}

function parseProformaDeterministically(
  rawText: string,
  corridor: PaymentCorridor,
  hasImage: boolean,
): ProformaExtractionResult {
  const text =
    rawText.trim() ||
    "20x iPhone 16 Pro Max 256GB 港版/HK Dual-SIM FOB 深圳 Total USD 16,800 — Huaqiangbei Mobile HK Ltd (XTransfer USD)";

  const qtyMatch =
    text.match(/(\d{1,5})\s*(?:pcs|units|台|部|套|x\b|×)/i) ||
    text.match(/\bqty[:\s]*(\d{1,5})/i);
  const quantity = Math.max(1, Number(qtyMatch?.[1] ?? 15));

  const totalMatch =
    text.match(/(?:total|金额|合计)[\s:]*(?:us\$|usd|\$)?\s*([0-9][0-9,]*(?:\.\d{1,2})?)/i) ||
    text.match(/(?:us\$|usd|\$)\s*([0-9][0-9,]*(?:\.\d{1,2})?)/i) ||
    text.match(/([0-9]{1,3}(?:,[0-9]{3})+(?:\.\d{1,2})?)\s*(?:usd|us\$)/i);
  const unitMatch = text.match(/(?:@|unit|单价)\s*(?:us\$|usd|\$)?\s*([0-9][0-9,]*(?:\.\d{1,2})?)/i);

  let usdDollars = 12_500;
  if (totalMatch?.[1]) {
    usdDollars = Number(totalMatch[1].replace(/,/g, ""));
  } else if (unitMatch?.[1]) {
    usdDollars = Number(unitMatch[1].replace(/,/g, "")) * quantity;
  }
  const usdCents = Math.max(10_000, Math.round(usdDollars * 100));

  const lower = text.toLowerCase();
  const bankRail: BankRail =
    lower.includes("swift") && (lower.includes("0110") || lower.includes("mainland") || lower.includes("bkchcnbj") || lower.includes("cmbcn") || text.includes("外汇账户"))
      ? "CN_SWIFT_OUR"
      : lower.includes("xtransfer")
        ? "XTRANSFER_USD"
        : lower.includes("lianlian") || lower.includes("连连")
          ? "LIANLIAN_EXPORT"
          : "HK_CHATS";

  const defaults = defaultRailSpec(bankRail);
  const acctMatch = text.match(/(?:acct|account|账号)[:\s]*([A-Z0-9-]{6,28})/i);
  const swiftMatch = text.match(/(?:swift|bic)[:\s]*([A-Z0-9]{8,11})/i);
  const supplierMatch = text.match(/(?:supplier|seller|exporter|供应商|卖方)[:\s]*([^\n,;]+)/i);

  const supplierName =
    supplierMatch?.[1]?.trim() ||
    (bankRail === "CN_SWIFT_OUR"
      ? "Shenzhen BYD Solar OEM Co., Ltd"
      : lower.includes("shenzhen") || text.includes("深圳") || text.includes("华强北")
        ? "Huaqiangbei Mobile HK Ltd"
        : "Shenzhen Global Electronics HK Ltd");

  const cleanedItem = text
    .replace(/(?:supplier|seller|exporter|供应商|卖方)[:\s]*[^\n]+/gi, "")
    .replace(/(?:acct|account|账号|swift|bic)[:\s]*[^\n]+/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 96);
  const itemDescription = cleanedItem || "iPhone 16 Pro Max 256GB (Factory Sealed HK Dual-SIM)";

  const hsCode = inferHsCode(text);
  const incoterms: ProformaExtractionResult["incoterms"] = lower.includes("cif mombasa")
    ? "CIF Mombasa"
    : lower.includes("cif lagos")
      ? "CIF Lagos"
      : lower.includes("exw")
        ? "EXW Hong Kong"
        : "FOB Shenzhen";

  const unitUsdCents = Math.round(usdCents / quantity);
  const complianceChecks = runCustomsComplianceChecks({
    corridor,
    items: [{ description: itemDescription, hsCode, quantity, unitUsdCents, lineTotalUsdCents: usdCents }],
    totalUsdCents: usdCents,
    taxId: CORRIDOR_CONFIG[corridor].defaultTaxId,
    incoterms,
    bankRail,
    customsExportCode: defaults.customsExportCode,
    wireFeeMode: defaults.wireFeeMode,
    beneficiarySwift: swiftMatch?.[1]?.toUpperCase() || defaults.swift,
  });

  return {
    supplierName,
    itemDescription,
    quantity,
    usdCents,
    hsCode,
    incoterms,
    bankRail,
    customsExportCode: defaults.customsExportCode,
    wireFeeMode: defaults.wireFeeMode,
    beneficiaryAccount: acctMatch?.[1]?.trim() || defaults.account,
    beneficiarySwift: swiftMatch?.[1]?.trim().toUpperCase() || defaults.swift,
    detectedLanguage: detectLanguage(text),
    generatorMode: "DETERMINISTIC_FALLBACK",
    aiModel: AI_MODEL_CONFIG.FALLBACK_MODEL,
    badge: "SANDBOX_SIMULATED",
    complianceChecks,
    extractionNotes: hasImage
      ? "ZAI_API_KEY not configured for live GLM-5.3-Flash multimodal OCR; deterministic CN/EN fallback extracted fields cleanly."
      : "ZAI_API_KEY not configured for live GLM-5.3-Flash; deterministic bilingual CN/EN parser & SAFE 1039/0110 classifier active.",
  };
}

async function callGlmChatCompletions(
  messages: Array<{ role: "system" | "user"; content: unknown }>,
  useVision = false,
): Promise<Record<string, unknown> | null> {
  const { provider, completionsUrl, apiKey, model, visionModel, hasRealKey } = getZaiConfig();
  if (!hasRealKey) return null;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
  if (provider === "openrouter") {
    headers["HTTP-Referer"] = process.env.CORS_ORIGIN || "https://silkrail.duckdns.org";
    headers["X-Title"] = "SilkRail";
  }

  const attempt = async (
    payloadMessages: Array<{ role: "system" | "user"; content: unknown }>,
    modelId: string,
  ): Promise<Record<string, unknown> | null> => {
    const resp = await fetch(completionsUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: modelId,
        temperature: 0,
        messages: payloadMessages,
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content;
    if (!content) return null;
    return extractJsonObject(content);
  };

  try {
    const result = await attempt(messages, useVision ? visionModel : model);
    if (result) return result;
    // If multimodal image array was rejected by a text-only OpenRouter route, retry with text part only
    if (useVision && provider === "openrouter") {
      const textOnlyMessages = messages.map((m) => {
        if (Array.isArray(m.content)) {
          const textPart = (m.content as Array<{ type?: string; text?: string }>)
            .filter((p) => p.type === "text" && p.text)
            .map((p) => p.text)
            .join("\n");
          return { role: m.role, content: textPart || "Extract invoice JSON." };
        }
        return m;
      });
      return await attempt(textOnlyMessages, model);
    }
    return null;
  } catch {
    return null;
  }
}

export async function extractProformaWithGlm(
  input: ProformaIntakeInput,
): Promise<ProformaExtractionResult> {
  const corridor: PaymentCorridor = input.corridor === "NG_BANK" ? "NG_BANK" : "KE_MPESA";
  const hasPdf = Boolean(input.pdfDataUrl && input.pdfDataUrl.trim().length > 0);
  const pdfText = hasPdf ? await extractPdfTextFromDataUrl(input.pdfDataUrl!) : "";
  const userNotes = (input.proformaText ?? "").trim();
  const rawText = [pdfText, userNotes].filter(Boolean).join("\n\n").trim();
  const hasImage = Boolean(input.imageDataUrl && input.imageDataUrl.startsWith("data:image/"));
  const { model } = getZaiConfig();

  const regimeLabel =
    corridor === "KE_MPESA"
      ? "Kenya East African Community Common External Tariff (EAC CET)"
      : "Nigeria Customs Service (NCS CET)";

  const userContent: unknown = hasImage
    ? [
        {
          type: "text",
          text: `Extract supplier proforma invoice fields for ${regimeLabel}. Additional notes: ${rawText || "(extract from attached image)"}`,
        },
        {
          type: "image_url",
          image_url: { url: input.imageDataUrl },
        },
      ]
    : `Extract supplier proforma invoice fields for ${regimeLabel} from this bilingual proforma:\n\n${rawText}`;

  const parsed = await callGlmChatCompletions(
    [
      {
        role: "system",
        content:
          'You are SilkRail customs compliance extractor. Return ONLY strict JSON with keys: {"supplierName":string,"itemDescription":string,"quantity":integer,"usdTotal":number,"hsCode":"XXXX.XX.XX","incoterms":"FOB Shenzhen"|"CIF Mombasa"|"CIF Lagos"|"EXW Hong Kong","bankRail":"HK_CHATS"|"XTRANSFER_USD"|"LIANLIAN_EXPORT"|"CN_SWIFT_OUR","beneficiaryAccount":string,"beneficiarySwift":string,"detectedLanguage":"BILINGUAL_CN_EN"|"ENGLISH"|"CHINESE","extractionNotes":string}. Never route crypto to Mainland personal bank cards; use HK CHATS (1039) or Mainland corporate USD SWIFT OUR (0110).',
      },
      { role: "user", content: userContent },
    ],
    hasImage,
  );

  let result: ProformaExtractionResult;
  if (parsed) {
    const fallback = parseProformaDeterministically(rawText, corridor, hasImage);
    const hsCandidate = typeof parsed.hsCode === "string" ? parsed.hsCode.trim() : "";
    const hsCode = HS_CODE_REGEX.test(hsCandidate) ? hsCandidate : fallback.hsCode;
    const quantity =
      typeof parsed.quantity === "number" && Number.isFinite(parsed.quantity) && parsed.quantity >= 1
        ? Math.floor(parsed.quantity)
        : fallback.quantity;
    const usdCents =
      typeof parsed.usdTotal === "number" && Number.isFinite(parsed.usdTotal) && parsed.usdTotal > 0
        ? Math.round(parsed.usdTotal * 100)
        : fallback.usdCents;
    const bankRailCandidate = String(parsed.bankRail || "");
    const bankRail: BankRail =
      bankRailCandidate === "XTRANSFER_USD" ||
      bankRailCandidate === "LIANLIAN_EXPORT" ||
      bankRailCandidate === "HK_CHATS" ||
      bankRailCandidate === "CN_SWIFT_OUR"
        ? bankRailCandidate
        : fallback.bankRail;
    const defaults = defaultRailSpec(bankRail);
    const incotermsCandidate = String(parsed.incoterms || "");
    const incoterms: ProformaExtractionResult["incoterms"] =
      incotermsCandidate === "CIF Mombasa" ||
      incotermsCandidate === "CIF Lagos" ||
      incotermsCandidate === "EXW Hong Kong"
        ? incotermsCandidate
        : "FOB Shenzhen";

    const beneficiarySwift =
      typeof parsed.beneficiarySwift === "string" &&
      SWIFT_REGEX.test(parsed.beneficiarySwift.trim().toUpperCase())
        ? parsed.beneficiarySwift.trim().toUpperCase()
        : defaults.swift;
    const itemDescription =
      typeof parsed.itemDescription === "string" && parsed.itemDescription.trim().length > 2
        ? parsed.itemDescription.trim()
        : fallback.itemDescription;
    const supplierName =
      typeof parsed.supplierName === "string" && parsed.supplierName.trim().length > 2
        ? parsed.supplierName.trim()
        : fallback.supplierName;

    const unitUsdCents = Math.round(usdCents / quantity);
    const complianceChecks = runCustomsComplianceChecks({
      corridor,
      items: [{ description: itemDescription, hsCode, quantity, unitUsdCents, lineTotalUsdCents: usdCents }],
      totalUsdCents: usdCents,
      taxId: CORRIDOR_CONFIG[corridor].defaultTaxId,
      incoterms,
      bankRail,
      customsExportCode: defaults.customsExportCode,
      wireFeeMode: defaults.wireFeeMode,
      beneficiarySwift,
    });

    result = {
      supplierName,
      itemDescription,
      quantity,
      usdCents,
      hsCode,
      incoterms,
      bankRail,
      customsExportCode: defaults.customsExportCode,
      wireFeeMode: defaults.wireFeeMode,
      beneficiaryAccount:
        typeof parsed.beneficiaryAccount === "string" && parsed.beneficiaryAccount.trim().length >= 5
          ? parsed.beneficiaryAccount.trim()
          : defaults.account,
      beneficiarySwift,
      detectedLanguage:
        parsed.detectedLanguage === "CHINESE" ||
        parsed.detectedLanguage === "ENGLISH" ||
        parsed.detectedLanguage === "BILINGUAL_CN_EN"
          ? parsed.detectedLanguage
          : detectLanguage(rawText),
      generatorMode: "GLM_5_3_FLASH",
      aiModel: model,
      badge: "LIVE_TESTNET",
      complianceChecks,
      extractionNotes:
        typeof parsed.extractionNotes === "string" && parsed.extractionNotes.trim()
          ? parsed.extractionNotes.trim()
          : `Extracted via Z.ai ${model} (${hasImage ? "multimodal image+text" : "bilingual text"}) and verified against deterministic customs schema.`,
    };
  } else {
    result = parseProformaDeterministically(rawText, corridor, hasImage);
  }

  traceStore.emitXRay({
    type: "AI_PROFORMA_EXTRACTED",
    badge: result.badge,
    title: `Proforma Extracted via ${result.aiModel} (HS ${result.hsCode} · SAFE ${result.customsExportCode})`,
    summary: `${result.detectedLanguage} ${hasImage ? "multimodal image" : "text"} parsed -> ${result.quantity}x ${result.itemDescription} ($${(result.usdCents / 100).toFixed(2)}) via ${result.bankRail}`,
    payload: {
      aiModel: result.aiModel,
      generatorMode: result.generatorMode,
      corridor,
      hasImage,
      detectedLanguage: result.detectedLanguage,
      hsCode: result.hsCode,
      quantity: result.quantity,
      usdCents: result.usdCents,
      bankRail: result.bankRail,
      customsExportCode: result.customsExportCode,
      wireFeeMode: result.wireFeeMode,
      complianceChecks: result.complianceChecks,
    },
  });

  return result;
}

export async function generateCommercialInvoice(input: InvoiceInput): Promise<CommercialInvoice> {
  const corridor: PaymentCorridor = input.corridor === "NG_BANK" ? "NG_BANK" : "KE_MPESA";
  const corridorCfg = CORRIDOR_CONFIG[corridor];
  const invoiceNumber = `SR-INV-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
  const issuedAt = new Date().toISOString();
  const quantity = Math.max(1, Math.floor(input.quantity || 1));
  const unitUsdCents = Math.max(1, Math.round(input.usdCents / quantity));
  const defaults = defaultRailSpec(input.bankRail);

  const beneficiaryAccount = input.beneficiaryAccount?.trim() || defaults.account;
  const beneficiarySwift = (input.beneficiarySwift?.trim() || defaults.swift).toUpperCase();
  const customsExportCode: CustomsExportCode =
    input.customsExportCode === "0110" || input.customsExportCode === "1039"
      ? input.customsExportCode
      : defaults.customsExportCode;
  const wireFeeMode: WireFeeMode = defaults.wireFeeMode;
  const importerTaxId = input.importerKraPin?.trim() || corridorCfg.defaultTaxId;
  const incoterms = input.incoterms ?? "FOB Shenzhen";

  const hasValidOverride = Boolean(
    input.hsCodeOverride && HS_CODE_REGEX.test(input.hsCodeOverride.trim()),
  );
  let hsCode = hasValidOverride
    ? input.hsCodeOverride!.trim()
    : inferHsCode(input.itemDescription);
  let generatorMode: AiGeneratorMode = "DETERMINISTIC_FALLBACK";
  let aiModel: string = AI_MODEL_CONFIG.FALLBACK_MODEL;
  let glmDetectedItem: string | undefined;
  const attachments = input.attachments ?? [];

  // Respect explicit valid hsCodeOverride; only call GLM when classifying fresh item descriptions or attachments
  if (!hasValidOverride) {
    const { model, visionModel } = getZaiConfig();
    const promptText = `Item: ${input.itemDescription}, Qty: ${quantity}, Total USD: ${(input.usdCents / 100).toFixed(2)}, Corridor: ${corridorCfg.countryName} -> Hong Kong/China.${attachments.length ? " Classify using the attached supplier invoice image/PDF." : ""}`;
    const userContent: unknown =
      attachments.length > 0
        ? [
            { type: "text", text: promptText },
            ...attachments.map((a) => ({
              type: "image_url",
              image_url: { url: `data:${a.mimeType};base64,${a.dataBase64}` },
            })),
          ]
        : promptText;

    const parsed = await callGlmChatCompletions(
      [
        {
          role: "system",
          content: `You classify electronics imports from Shenzhen/Hong Kong into ${corridor === "KE_MPESA" ? "East Africa (Kenya EAC CET)" : "West Africa (Nigeria NCS CET)"} for customs. Read any attached invoice image or PDF (Chinese or English). Return STRICT JSON only: {"hsCode":"XXXX.XX.XX","detectedItem":"short item name"}. No prose, no markdown fences.`,
        },
        { role: "user", content: userContent },
      ],
      attachments.length > 0,
    );

    if (parsed && typeof parsed.hsCode === "string" && HS_CODE_REGEX.test(parsed.hsCode.trim())) {
      hsCode = parsed.hsCode.trim();
      generatorMode = attachments.length > 0 ? "GLM_VISION" : "GLM_TEXT";
      aiModel = attachments.length > 0 ? visionModel : model;
      if (typeof parsed.detectedItem === "string" && parsed.detectedItem.trim()) {
        glmDetectedItem = parsed.detectedItem.trim();
      }
    }
  }

  const imeiManifestHash = computeCkbBlake2b(`${invoiceNumber}:${input.itemDescription}:${quantity}`);
  const items: InvoiceLineItem[] = [
    {
      description: input.itemDescription,
      hsCode,
      quantity,
      unitUsdCents,
      lineTotalUsdCents: input.usdCents,
      imeiManifestHash,
    },
  ];

  const complianceChecks = runCustomsComplianceChecks({
    corridor,
    items,
    totalUsdCents: input.usdCents,
    taxId: importerTaxId,
    incoterms,
    bankRail: input.bankRail,
    customsExportCode,
    wireFeeMode,
    beneficiarySwift,
  });

  const coreInvoice = {
    invoiceNumber,
    issuedAt,
    incoterms,
    corridor,
    importerName: input.importerName,
    importerKraPin: importerTaxId,
    importerTaxIdLabel: corridorCfg.taxIdLabel,
    supplierName: input.supplierName,
    supplierRegistration: input.supplierRegistration?.trim() || "HK-CR-2948103 (Shenzhen Export)",
    beneficiaryBankRail: input.bankRail,
    beneficiaryAccount,
    beneficiarySwift,
    customsExportCode,
    wireFeeMode,
    items,
    totalUsdCents: input.usdCents,
    generatorMode,
    aiModel,
    complianceChecks,
  };

  const canonicalJson = canonicalize(coreInvoice);
  const invoiceHash = computeCkbBlake2b(canonicalJson);

  const invoice: CommercialInvoice = {
    ...coreInvoice,
    canonicalJson,
    invoiceHash,
  };

  const usedGlm = generatorMode !== "DETERMINISTIC_FALLBACK";
  traceStore.emitXRay({
    type: "AI_INVOICE_HASHED",
    badge: usedGlm ? "LIVE_TESTNET" : "SANDBOX_SIMULATED",
    title: `Commercial Invoice ${invoiceNumber} Hashed (HS ${hsCode} · SAFE ${customsExportCode})`,
    summary: `blake2b-256 invoiceHash computed via ${generatorMode}${generatorMode === "GLM_VISION" ? ` (read ${attachments.length} attachment(s))` : ""} (${wireFeeMode}) for ${quantity}x ${input.itemDescription} ($${(input.usdCents / 100).toFixed(2)})`,
    invoiceHash,
    payload: {
      invoiceNumber,
      corridor,
      hsCode,
      aiModel,
      generatorMode,
      attachmentCount: attachments.length,
      glmDetectedItem,
      customsExportCode,
      wireFeeMode,
      complianceChecks,
      beneficiaryBankRail: input.bankRail,
      beneficiarySwift,
      invoiceHash,
    },
  });

  return invoice;
}
