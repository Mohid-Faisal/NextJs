import { escapeHtml } from "@/lib/core/format";

/**
 * Shared helpers for report printing and cleaning legacy allocation metadata from descriptions.
 */

export function cleanAllocationDescription(desc?: string | null): string {
  if (!desc) return "-";
  const cleaned = desc
    .replace(/\s*\|\s*ALLOCATIONS:[^\n]*/gi, "")
    .replace(/^ALLOCATIONS:[^\n]*/gi, "")
    .trim();
  return cleaned || "-";
}

function writeAndPrintViaIframe(html: string): void {
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);
  const iframeDoc = iframe.contentWindow?.document;
  if (iframeDoc && iframe.contentWindow) {
    iframeDoc.open();
    iframeDoc.write(html);
    iframeDoc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (iframe.parentNode) document.body.removeChild(iframe);
      }, 1000);
    }, 300);
  } else if (iframe.parentNode) {
    document.body.removeChild(iframe);
  }
}

/**
 * Print arbitrary HTML + CSS in a popup window, falling back to a hidden iframe
 * automatically when browsers block popups.
 */
export function printDocumentHtml(
  title: string,
  css: string,
  bodyHtml: string
): void {
  const fullHtml = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)}</title>
    <style>${css}</style>
  </head>
  <body>${bodyHtml}</body>
</html>`;

  const printWindow = window.open("", "_blank");
  if (printWindow) {
    printWindow.document.open();
    printWindow.document.write(fullHtml);
    printWindow.document.close();
    setTimeout(() => {
      printWindow.focus();
      printWindow.print();
    }, 300);
    return;
  }

  writeAndPrintViaIframe(fullHtml);
}

export type PrintReportOptions = {
  title: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  rightAlignColumns?: number[];
  summaryItems?: Array<{ label: string; value: string | number }>;
  footerRow?: Array<string | number>;
  extraBodyHTML?: string;
  landscape?: boolean;
};

export async function printReport({
  title,
  headers,
  rows,
  rightAlignColumns = [],
  summaryItems = [],
  footerRow,
  extraBodyHTML = "",
  landscape = false,
}: PrintReportOptions): Promise<void> {
  // Open synchronously inside the click handler so browsers do not block it as a popup.
  const printWindow = window.open("", "_blank");
  if (printWindow) {
    printWindow.document.write(
      `<!DOCTYPE html><html><head><title>${escapeHtml(title)}</title></head><body style="font-family:Arial,sans-serif;padding:24px;color:#334155;">Preparing print preview...</body></html>`
    );
  }

  let logoBase64 = "";
  try {
    const assetsResponse = await fetch("/api/assets/logo-footer");
    if (assetsResponse.ok) {
      const assets = await assetsResponse.json();
      logoBase64 = assets.logo || "";
    }
  } catch (error) {
    console.error("Error fetching assets:", error);
  }

  const rightSet = new Set(rightAlignColumns);
  const generatedDate = new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  const summaryHTML =
    summaryItems.length > 0
      ? `<div class="summary-bar">${summaryItems
          .map(
            (item) =>
              `<div class="summary-item"><span class="summary-label">${escapeHtml(
                item.label
              )}:</span> <span class="summary-value">${escapeHtml(item.value)}</span></div>`
          )
          .join("")}</div>`
      : "";

  const footerHTML = footerRow
    ? `<tfoot><tr>${footerRow
        .map(
          (cell, idx) =>
            `<td class="${rightSet.has(idx) ? "amount-cell" : ""}">${escapeHtml(cell)}</td>`
        )
        .join("")}</tr></tfoot>`
    : "";

  const tableHTML = `<!DOCTYPE html>
<html>
  <head>
    <title>${escapeHtml(title)}</title>
    <meta charset="utf-8">
    <style>
      * { box-sizing: border-box; }
      html, body {
        font-family: Arial, sans-serif;
        margin: 0;
        padding: 0;
        color: #1e293b;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      body { padding: 20px; }
      .header-section {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        margin-bottom: 18px;
        border-bottom: 2px solid #e2e8f0;
        padding-bottom: 14px;
      }
      .logo-section img { width: 180px; height: auto; }
      .meta-section { text-align: right; }
      .report-title { font-size: 20px; font-weight: bold; color: #0f172a; margin-bottom: 4px; }
      .generated-on { font-size: 11px; color: #64748b; }
      .summary-bar {
        display: flex;
        flex-wrap: wrap;
        gap: 16px;
        margin-bottom: 14px;
        padding: 10px 14px;
        background-color: #f8fafc;
        border: 1px solid #e2e8f0;
        border-radius: 6px;
        font-size: 12px;
      }
      .summary-label { color: #64748b; font-weight: 600; }
      .summary-value { color: #0f172a; font-weight: 700; }
      table { border-collapse: collapse; width: 100%; margin: 10px 0 20px; }
      th {
        background-color: #334155;
        color: #ffffff;
        font-weight: 600;
        padding: 9px 8px;
        text-align: left;
        border: 1px solid #1e293b;
        font-size: 11px;
      }
      th.amount-cell { text-align: right; }
      td {
        padding: 7px 8px;
        text-align: left;
        border: 1px solid #e2e8f0;
        font-size: 11px;
        vertical-align: top;
      }
      tbody tr:nth-child(even) { background-color: #f8fafc; }
      tfoot td {
        font-weight: 700;
        background-color: #f1f5f9;
        border-top: 2px solid #94a3b8;
      }
      .amount-cell { text-align: right; white-space: nowrap; }
      @media print {
        @page {
          margin: 0.4in 0.25in;
          size: ${landscape ? "A4 landscape" : "A4"};
        }
      }
    </style>
  </head>
  <body>
    <div class="header-section">
      <div class="logo-section">
        ${logoBase64 ? `<img src="${logoBase64}" alt="Logo">` : ""}
      </div>
      <div class="meta-section">
        <div class="report-title">${escapeHtml(title)}</div>
        <div class="generated-on">Generated on: ${escapeHtml(generatedDate)}</div>
      </div>
    </div>
    ${summaryHTML}
    ${extraBodyHTML}
    <table>
      <thead>
        <tr>
          ${headers
            .map(
              (h, idx) =>
                `<th class="${rightSet.has(idx) ? "amount-cell" : ""}">${escapeHtml(h)}</th>`
            )
            .join("")}
        </tr>
      </thead>
      <tbody>
        ${rows
          .map(
            (row) =>
              `<tr>${row
                .map(
                  (cell, idx) =>
                    `<td class="${rightSet.has(idx) ? "amount-cell" : ""}">${escapeHtml(
                      cell
                    )}</td>`
                )
                .join("")}</tr>`
          )
          .join("")}
      </tbody>
      ${footerHTML}
    </table>
  </body>
</html>`;

  if (printWindow) {
    printWindow.document.open();
    printWindow.document.write(tableHTML);
    printWindow.document.close();
    setTimeout(() => {
      printWindow.focus();
      printWindow.print();
    }, 300);
    return;
  }

  writeAndPrintViaIframe(tableHTML);
}
