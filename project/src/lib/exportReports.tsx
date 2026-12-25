"use client";

import React from "react";
import { escapeHtml } from "@/lib/core/format";
import { printReport } from "@/lib/reportPrint";

export type ExportCell = string | number | boolean | null | undefined;
export type ExportFormat = "csv" | "pdf" | "print";

export interface ExportTableOptions {
  format: ExportFormat;
  title: string;
  filename?: string;
  headers: string[];
  rows: ExportCell[][];
  total?: number | string;
  rightAlignColumns?: number[];
  summaryItems?: Array<{ label: string; value: string | number }>;
  footerRow?: Array<string | number>;
  extraBodyHTML?: string;
  landscape?: boolean;
}

const todayStamp = () => new Date().toISOString().split("T")[0];

const escapeCsvCell = (cell: ExportCell) =>
  `"${String(cell ?? "").replace(/"/g, '""')}"`;

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.visibility = "hidden";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportRowsToExcel(
  rows: ExportCell[][],
  headers: string[],
  filename: string
) {
  const csvContent = [headers, ...rows]
    .map((row) => row.map(escapeCsvCell).join(","))
    .join("\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  triggerBlobDownload(blob, `${filename}_${todayStamp()}.csv`);
}

export function downloadCsvTemplate(
  headers: string[],
  sampleRows: (string | number)[][],
  filename: string
): void {
  const csvContent = [headers, ...sampleRows]
    .map((row) => row.map(escapeCsvCell).join(","))
    .join("\n");

  const safeName = filename.toLowerCase().endsWith(".csv")
    ? filename
    : `${filename}.csv`;
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  triggerBlobDownload(blob, safeName);
}

export function exportRowsToPrint(
  rows: ExportCell[][],
  headers: string[],
  title: string,
  total?: number | string
) {
  const printWindow = window.open("", "_blank");
  if (!printWindow) return;

  printWindow.document.write(`
    <html>
      <head>
        <title>${escapeHtml(title)}</title>
        <style>
          body { font-family: Arial, sans-serif; margin: 20px; color: #333; }
          table { border-collapse: collapse; width: 100%; }
          th, td { border: 1px solid #ddd; padding: 8px; text-align: left; font-size: 12px; }
          th { background-color: #f2f2f2; }
          h1 { margin-bottom: 8px; }
          p { margin: 4px 0 14px; color: #555; }
        </style>
      </head>
      <body>
        <h1>${escapeHtml(title)}</h1>
        ${total !== undefined ? `<p>Total: ${escapeHtml(String(total))}</p>` : ""}
        <p>Generated on: ${new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "2-digit" })}</p>
        <table>
          <thead>
            <tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}</tr>
          </thead>
          <tbody>
            ${rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(String(cell ?? ""))}</td>`).join("")}</tr>`).join("")}
          </tbody>
        </table>
      </body>
    </html>
  `);
  printWindow.document.close();
  printWindow.print();
}

export async function exportRowsToPDF(
  rows: ExportCell[][],
  headers: string[],
  title: string,
  total?: number | string,
  landscape?: boolean
) {
  const { Document, Page, Text, View, StyleSheet, pdf } = await import(
    "@react-pdf/renderer"
  );
  const columnWidth = `${100 / Math.max(headers.length, 1)}%`;

  const styles = StyleSheet.create({
    page: { backgroundColor: "#ffffff", padding: 28 },
    title: { fontSize: 20, marginBottom: 8, textAlign: "center", color: "#222222" },
    subtitle: { fontSize: 10, marginBottom: 5, color: "#555555" },
    table: {
      display: "flex",
      width: "auto",
      borderStyle: "solid",
      borderWidth: 1,
      borderRightWidth: 0,
      borderBottomWidth: 0,
      borderColor: "#bfbfbf",
      marginTop: 10,
    },
    row: { flexDirection: "row" },
    headerCell: {
      width: columnWidth,
      borderStyle: "solid",
      borderWidth: 1,
      borderLeftWidth: 0,
      borderTopWidth: 0,
      borderColor: "#bfbfbf",
      backgroundColor: "#4285f4",
      padding: 4,
    },
    cell: {
      width: columnWidth,
      borderStyle: "solid",
      borderWidth: 1,
      borderLeftWidth: 0,
      borderTopWidth: 0,
      borderColor: "#bfbfbf",
      padding: 4,
    },
    headerText: { fontSize: 7, color: "#ffffff", fontWeight: "bold" },
    cellText: { fontSize: 7, color: "#333333" },
  });

  const orientation =
    landscape !== undefined
      ? landscape
        ? "landscape"
        : "portrait"
      : headers.length > 6
        ? "landscape"
        : "portrait";

  const ReportDocument = () => (
    <Document>
      <Page size="A4" orientation={orientation} style={styles.page}>
        <Text style={styles.title}>{title}</Text>
        {total !== undefined && <Text style={styles.subtitle}>Total: {String(total)}</Text>}
        <Text style={styles.subtitle}>
          Generated on:{" "}
          {new Date().toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "2-digit",
            year: "2-digit",
          })}
        </Text>
        <View style={styles.table}>
          <View style={styles.row}>
            {headers.map((header) => (
              <View key={header} style={styles.headerCell}>
                <Text style={styles.headerText}>{header}</Text>
              </View>
            ))}
          </View>
          {rows.map((row, rowIndex) => (
            <View key={rowIndex} style={styles.row}>
              {row.map((cell, cellIndex) => (
                <View key={`${rowIndex}-${cellIndex}`} style={styles.cell}>
                  <Text style={styles.cellText}>{String(cell ?? "")}</Text>
                </View>
              ))}
            </View>
          ))}
        </View>
      </Page>
    </Document>
  );

  const blob = await pdf(<ReportDocument />).toBlob();
  triggerBlobDownload(
    blob,
    `${title.toLowerCase().replace(/\s+/g, "_")}_${todayStamp()}.pdf`
  );
}

/**
 * Unified table export entrypoint supporting CSV download, lazy `@react-pdf/renderer` PDF,
 * and branded print preview (with popup-blocker iframe fallback).
 */
export async function exportTable(opts: ExportTableOptions): Promise<void> {
  const baseName = opts.filename || opts.title.toLowerCase().replace(/\s+/g, "_");
  if (opts.format === "csv") {
    exportRowsToExcel(opts.rows, opts.headers, baseName);
    return;
  }
  if (opts.format === "pdf") {
    await exportRowsToPDF(
      opts.rows,
      opts.headers,
      opts.title,
      opts.total,
      opts.landscape
    );
    return;
  }

  const normalizedRows = opts.rows.map((row) =>
    row.map((cell) => (typeof cell === "number" ? cell : String(cell ?? "")))
  );
  const summaryItems =
    opts.summaryItems && opts.summaryItems.length > 0
      ? opts.summaryItems
      : opts.total !== undefined
        ? [{ label: "Total", value: opts.total }]
        : [];

  await printReport({
    title: opts.title,
    headers: opts.headers,
    rows: normalizedRows,
    rightAlignColumns: opts.rightAlignColumns,
    summaryItems,
    footerRow: opts.footerRow,
    extraBodyHTML: opts.extraBodyHTML,
    landscape: opts.landscape ?? opts.headers.length > 6,
  });
}
