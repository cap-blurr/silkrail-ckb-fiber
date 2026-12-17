/**
 * ARCHITECTURE:
 *   ROLE: Browser utility exporting SAFE 1039 / 0110 Commercial Invoices & Packing Lists with CKB blake2b-256 invoice hashes.
 *   CALLED BY: Merchant Pay-Supplier, Merchant Transactions, and Exporter Compliance views.
 *   CALLS: Browser Blob & URL.createObjectURL APIs.
 *   ASSETS & STATE: Stateless document formatter using canonical TradeOrder invoice fields.
 *   SECURITY INVARIANT: Escapes dynamic fields against HTML injection before triggering client-side file download.
 */

import type { TradeOrder } from "@silkrail/shared";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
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

  const rowsHtml = inv.items
    .map((i) => {
      const lineTotal = i.lineTotalUsdCents ?? i.unitUsdCents * i.quantity;
      return `<tr>
        <td>${escapeHtml(i.description)}</td>
        <td class="mono">${escapeHtml(i.hsCode)}</td>
        <td>${i.quantity}</td>
        <td>$${(i.unitUsdCents / 100).toFixed(2)}</td>
        <td>$${(lineTotal / 100).toFixed(2)}</td>
      </tr>`;
    })
    .join("");

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Commercial Invoice ${escapeHtml(inv.invoiceNumber)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 780px; margin: 36px auto; color: #111827; line-height: 1.55; padding: 0 20px; }
    h1 { color: #052e16; margin: 0 0 6px; font-size: 22px; }
    .meta { font-size: 13px; color: #374151; margin-bottom: 18px; }
    table { width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 14px; }
    th, td { border: 1px solid #d1d5db; padding: 10px 12px; text-align: left; }
    th { background: #f3f4f6; font-weight: 600; }
    .mono { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 12px; word-break: break-all; background: #f9fafb; padding: 10px 12px; border-radius: 8px; border: 1px solid #e5e7eb; }
    .badge { display: inline-block; padding: 3px 9px; border-radius: 999px; background: #dcfce7; color: #14532d; font-size: 11px; font-weight: 600; }
  </style>
</head>
<body>
  <span class="badge">SAFE ${escapeHtml(inv.customsExportCode ?? "1039")} THREE-WAY MATCH</span>
  <h1>COMMERCIAL INVOICE &amp; PACKING LIST</h1>
  <div class="meta">
    <strong>Invoice #:</strong> ${escapeHtml(inv.invoiceNumber)} &nbsp;|&nbsp;
    <strong>Issued:</strong> ${escapeHtml(inv.issuedAt)} &nbsp;|&nbsp;
    <strong>Incoterms:</strong> ${escapeHtml(inv.incoterms)}
  </div>
  <p>
    <strong>Importer (Africa):</strong> ${escapeHtml(inv.importerName)} (${escapeHtml(taxLabel)}: ${escapeHtml(inv.importerKraPin)})<br />
    <strong>Exporter (China / HK):</strong> ${escapeHtml(inv.supplierName)} (${escapeHtml(inv.supplierRegistration)})<br />
    <strong>Beneficiary Bank Rail:</strong> ${escapeHtml(inv.beneficiaryBankRail)} (${escapeHtml(inv.wireFeeMode ?? "LOCAL_CHATS")}) · Account: ${escapeHtml(inv.beneficiaryAccount)} · SWIFT: ${escapeHtml(inv.beneficiarySwift)}<br />
    <strong>AI Classifier:</strong> ${escapeHtml(inv.aiModel ?? inv.generatorMode)} · <strong>Collection Partner:</strong> ${escapeHtml(provider)} (${escapeHtml(localCurrency)})
  </p>
  <table>
    <thead>
      <tr>
        <th>Item Description</th>
        <th>HS Code</th>
        <th>Qty</th>
        <th>Unit USD</th>
        <th>Total USD</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <p><strong>Total Invoice Value:</strong> USD $${(inv.totalUsdCents / 100).toFixed(2)} (Local collection: ${escapeHtml(localCurrency)} ${localAmount.toLocaleString()})</p>
  <p><strong>CKB blake2b-256 Invoice Hash:</strong></p>
  <div class="mono">${escapeHtml(inv.invoiceHash)}</div>
  ${
    trade.ckbReceipt
      ? `<p><strong>CKB Testnet 145B TripleEntryReceiptCell Proof:</strong></p><div class="mono">${escapeHtml(trade.ckbReceipt.explorerUrl)}</div>`
      : ""
  }
</body>
</html>`;

  const safeFileBase = (inv.invoiceNumber || trade.id || "silkrail-invoice")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(0, 80);
  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${safeFileBase}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
