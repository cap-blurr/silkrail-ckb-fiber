/**
 * ARCHITECTURE:
 *   ROLE: Browser utility exporting SAFE 1039 / 0110 Commercial Invoices & Packing Lists as real PDFs with CKB blake2b-256 invoice hashes.
 *   CALLED BY: Merchant Pay-Supplier, Merchant Transactions, and Exporter Compliance views.
 *   CALLS: jsPDF (client-side A4 PDF generation & download).
 *   ASSETS & STATE: Stateless document formatter using canonical TradeOrder invoice fields.
 *   SECURITY INVARIANT: Sanitizes filename and normalizes non-Latin glyphs for WinAnsi PDF fonts so text never garbles or overflows columns.
 */

import { jsPDF } from "jspdf";
import type { TradeOrder } from "@silkrail/shared";

/**
 * jsPDF's built-in Helvetica/Courier fonts use WinAnsi (Latin-1) encoding.
 * Passing CJK/UTF-16 characters causes jsPDF to emit wide-spaced mojibake that breaks column wrapping.
 * Normalize punctuation and strip non-Latin-1 glyphs cleanly while preserving all English/numeric fields.
 */
function sanitizePdfText(value: string): string {
  return value
    .replace(/[·•]/g, "-")
    .replace(/[—–]/g, "-")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[/:\-|,\s]+/, "")
    .replace(/\s+([,.:;)])/g, "$1")
    .trim();
}

function formatUsd(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function downloadCommercialInvoice(trade: TradeOrder): void {
  const inv = trade.invoice;
  const localCurrency = trade.localCurrency ?? "KES";
  const localAmount = Number.isFinite(trade.localAmount)
    ? (trade.localAmount as number)
    : Number.isFinite(trade.kesAmount)
      ? trade.kesAmount
      : 0;
  const provider = trade.onramp?.provider ?? "FONBNK";
  const taxLabel = inv.importerTaxIdLabel ?? "KRA PIN";

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 18;
  const contentWidth = pageWidth - margin * 2;
  let y = 18;

  // Top compliance badge
  const badgeText = sanitizePdfText(`SAFE ${inv.customsExportCode ?? "1039"} THREE-WAY MATCH`);
  doc.setFillColor(220, 252, 231);
  doc.setDrawColor(187, 247, 208);
  doc.roundedRect(margin, y - 4.5, 62, 7, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(20, 83, 45);
  doc.text(badgeText, margin + 3, y);
  y += 10;

  // Title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.setTextColor(5, 46, 22);
  doc.text("COMMERCIAL INVOICE & PACKING LIST", margin, y);
  y += 7;

  // Metadata bar
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(55, 65, 81);
  const metaLine = sanitizePdfText(
    `Invoice #: ${inv.invoiceNumber}   |   Issued: ${inv.issuedAt}   |   Incoterms: ${inv.incoterms}`,
  );
  const wrappedMeta = doc.splitTextToSize(metaLine, contentWidth);
  doc.text(wrappedMeta, margin, y);
  y += wrappedMeta.length * 4.5 + 4;

  doc.setDrawColor(229, 231, 235);
  doc.line(margin, y, pageWidth - margin, y);
  y += 7;

  // Parties & settlement details
  const detailLines: Array<[string, string]> = [
    ["Importer (Africa):", sanitizePdfText(`${inv.importerName} (${taxLabel}: ${inv.importerKraPin})`)],
    [
      "Exporter (China / HK):",
      sanitizePdfText(`${inv.supplierName} (${inv.supplierRegistration})`).replace(/^Supplier:\s*/i, ""),
    ],
    [
      "Beneficiary Bank Rail:",
      sanitizePdfText(
        `${inv.beneficiaryBankRail} (${inv.wireFeeMode ?? "LOCAL_CHATS"}) - Acct: ${inv.beneficiaryAccount} - SWIFT: ${inv.beneficiarySwift}`,
      ),
    ],
    [
      "AI Classifier & Rail:",
      sanitizePdfText(`${inv.aiModel ?? inv.generatorMode} - Collection Partner: ${provider} (${localCurrency})`),
    ],
  ];

  doc.setFontSize(9.5);
  for (const [label, value] of detailLines) {
    doc.setFont("helvetica", "bold");
    doc.setTextColor(17, 24, 39);
    doc.text(label, margin, y);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(55, 65, 81);
    const wrapped = doc.splitTextToSize(value, contentWidth - 44);
    doc.text(wrapped, margin + 44, y);
    y += Math.max(5.5, wrapped.length * 4.5 + 1.5);
  }
  y += 4;

  // Line items table header
  const colX = {
    desc: margin,
    hs: margin + 84,
    qty: margin + 114,
    unit: margin + 128,
    total: margin + 150,
  };
  doc.setFillColor(243, 244, 246);
  doc.setDrawColor(209, 213, 219);
  doc.rect(margin, y, contentWidth, 8, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(17, 24, 39);
  doc.text("Item Description", colX.desc + 2, y + 5.5);
  doc.text("HS Code", colX.hs + 2, y + 5.5);
  doc.text("Qty", colX.qty + 2, y + 5.5);
  doc.text("Unit USD", colX.unit + 2, y + 5.5);
  doc.text("Total USD", colX.total + 2, y + 5.5);
  y += 8;

  // Line items rows
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  for (const item of inv.items) {
    const lineTotal = item.lineTotalUsdCents ?? item.unitUsdCents * item.quantity;
    const cleanDesc = sanitizePdfText(item.description) || "Commercial Goods";
    const descLines = doc.splitTextToSize(cleanDesc, 78);
    const rowHeight = Math.max(8, descLines.length * 4.5 + 3.5);
    doc.setDrawColor(209, 213, 219);
    doc.rect(margin, y, contentWidth, rowHeight, "S");
    doc.setTextColor(17, 24, 39);
    doc.text(descLines, colX.desc + 2, y + 5.2);
    doc.setFont("courier", "normal");
    doc.text(sanitizePdfText(item.hsCode), colX.hs + 2, y + 5.2);
    doc.setFont("helvetica", "normal");
    doc.text(String(item.quantity), colX.qty + 2, y + 5.2);
    doc.text(formatUsd(item.unitUsdCents), colX.unit + 2, y + 5.2);
    doc.text(formatUsd(lineTotal), colX.total + 2, y + 5.2);
    y += rowHeight;
  }
  y += 8;

  // Total summary
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(17, 24, 39);
  doc.text(
    `Total Invoice Value: USD ${formatUsd(inv.totalUsdCents)}  (Local collection: ${localCurrency} ${localAmount.toLocaleString("en-US")})`,
    margin,
    y,
  );
  y += 10;

  // Cryptographic proofs
  const drawProofBox = (heading: string, value: string) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(17, 24, 39);
    doc.text(heading, margin, y);
    y += 4;

    doc.setFont("courier", "normal");
    doc.setFontSize(8);
    const lines = doc.splitTextToSize(sanitizePdfText(value), contentWidth - 6);
    const boxH = lines.length * 4 + 5;
    doc.setFillColor(249, 250, 251);
    doc.setDrawColor(229, 231, 235);
    doc.roundedRect(margin, y, contentWidth, boxH, 1.5, 1.5, "FD");
    doc.setTextColor(31, 41, 55);
    doc.text(lines, margin + 3, y + 4.5);
    y += boxH + 6;
  };

  drawProofBox("CKB blake2b-256 Invoice Hash:", inv.invoiceHash);
  if (trade.ckbReceipt) {
    drawProofBox("CKB Testnet 145B TripleEntryReceiptCell Proof:", trade.ckbReceipt.explorerUrl);
  }

  const safeFileBase = (inv.invoiceNumber || trade.id || "silkrail-invoice")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(0, 80);
  doc.save(`${safeFileBase}.pdf`);
}
