import { toast } from "sonner";
import { escapeHtml } from "@/lib/core/format";
import { printDocumentHtml } from "@/lib/reportPrint";
import type { TablePageSize } from "@/components/TablePagination";

export interface Entity360Org { name: string; currency: string; }

export interface Entity360BaseShipment {
  id: number; trackingId: string; invoiceNumber: string | null;
  destination: string; destinationName: string; vendor: string; serviceMode: string;
  weight: number; totalCost: number; shipmentDate: string;
  deliveryStatus: string; invoiceStatus: string;
}

export interface Entity360BaseInvoice {
  id: number; invoiceNumber: string; invoiceDate: string; status: string;
  totalAmount: number; paidAmount: number; dueAmount: number;
  currency: string; ageDays: number; isOverdue: boolean;
}

export interface Entity360BasePayment {
  id: number; date: string; amount: number; mode: string;
  reference: string | null; invoice: string | null; description: string | null;
}

export interface Entity360PartyContact {
  id: number; CompanyName: string; PersonName: string; Email: string;
  Phone: string; City: string; Country: string; Address: string;
}

const badge = (cls: string) => cls;
export const DELIVERY_BADGE_MAP: Record<string, string> = {
  Delivered: badge("bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800"),
  "Out for Delivery": badge("bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800"),
  "Arrived at Destination": badge("bg-teal-100 text-teal-800 border-teal-300 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800"),
  "In Transit": badge("bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800"),
  "Picked Up": badge("bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800"),
  Booked: badge("bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800"),
  Processed: badge("bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800"),
  Pending: badge("bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800"),
  "On Hold": badge("bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800"),
  Returned: badge("bg-pink-100 text-pink-800 border-pink-300 dark:bg-pink-950/50 dark:text-pink-300 dark:border-pink-800"),
  Cancelled: badge("bg-slate-200 text-slate-700 border-slate-300 dark:bg-zinc-800 dark:text-slate-300 dark:border-zinc-700"),
  LOST: badge("bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800"),
  Failed: badge("bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800"),
};

export const INVOICE_BADGE_MAP: Record<string, string> = {
  Paid: badge("bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800"),
  Partial: badge("bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800"),
  Unpaid: badge("bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800"),
  Pending: badge("bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800"),
  Overdue: badge("bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800"),
  Cancelled: badge("bg-slate-100 text-slate-600 border-slate-300 dark:bg-zinc-800 dark:text-slate-400 dark:border-zinc-700"),
};

export function formatMoneyWhole(value: number, currency: string): string {
  return `${value < 0 ? "-" : ""}${currency} ${Math.round(Math.abs(value || 0)).toLocaleString()}`;
}

export function formatMoneySmart(value: number, currency: string): string {
  const num = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(num);
  const digits = Math.abs(abs - Math.round(abs)) > 0.004 ? 2 : 0;
  return `${num < 0 ? "-" : ""}${currency} ${abs.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function formatCompact(value: number): string {
  const abs = Math.abs(value || 0);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}K`;
  return `${sign}${Math.round(abs).toLocaleString()}`;
}

export function formatDateShort(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  return Number.isNaN(d.getTime()) ? String(dateStr) : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function formatDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  return Number.isNaN(d.getTime()) ? String(dateStr) : d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function formatRelativeDays(days: number | null | undefined): string {
  if (days == null) return "No shipments yet";
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days}d ago`;
  return days < 365 ? `${Math.floor(days / 30)}mo ago` : `${(days / 365).toFixed(1)}y ago`;
}

export function formatDwellHours(hours: number | null | undefined): string {
  if (hours == null || !Number.isFinite(hours)) return "";
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  return hours < 48 ? `${hours.toFixed(1)}h` : `${(hours / 24).toFixed(1)}d`;
}

export function getInitials(name: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "C";
  return parts.length === 1 ? parts[0].slice(0, 2).toUpperCase() : (parts[0][0] + parts[1][0]).toUpperCase();
}

export function paginateRows<T>(rows: T[], page: number, pageSize: TablePageSize) {
  if (pageSize === "all") return { items: rows, totalPages: 1, safePage: 1 };
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return { items: rows.slice(start, start + pageSize), totalPages, safePage };
}

export async function copyToClipboard(label: string, value: string | null | undefined) {
  if (!value) { toast.info(`No ${label.toLowerCase()} available`); return; }
  try { await navigator.clipboard.writeText(value); toast.success(`${label} copied`); }
  catch { toast.error("Copy failed"); }
}

export function downloadCsvReport(filename: string, rows: Array<Array<string | number>>, successMessage: string) {
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  toast.success(successMessage);
}

const BRIEF_PRINT_CSS = `body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#0f172a;margin:24px}.head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #e2e8f0;padding-bottom:12px;margin-bottom:16px}h1{margin:0;font-size:20px}h2{font-size:13px;margin:16px 0 6px}.muted{color:#64748b;font-size:12px}.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:16px}.card{border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px}.label{font-size:10px;text-transform:uppercase;letter-spacing:.04em;color:#64748b;font-weight:700}.val{font-size:15px;font-weight:800;margin-top:3px}.badge{display:inline-block;padding:2px 8px;border-radius:99px;font-size:10px;font-weight:700;background:#eef2ff;color:#3730a3}table{width:100%;border-collapse:collapse;font-size:11px;margin-top:6px}th,td{border:1px solid #e2e8f0;padding:5px 8px;text-align:left}th{background:#f8fafc;font-weight:700}@media print{body{margin:12px}}`;

export interface Entity360PrintBrief {
  title: string; heading: string; subtitleLines: string[]; rightBadge?: string; rightLines: string[];
  kpis: Array<{ label: string; value: string }>;
  bullets?: { title: string; items: Array<{ title: string; description: string }> };
  tables: Array<{ title: string; headers: string[]; rows: Array<Array<string | number>> }>;
}

export function printEntity360Brief(spec: Entity360PrintBrief) {
  const bulletsHtml = spec.bullets?.items.length
    ? `<h2>${escapeHtml(spec.bullets.title)}</h2><ul>${spec.bullets.items.map((i) => `<li style="font-size:12px;margin-bottom:4px"><strong>${escapeHtml(i.title)}:</strong> ${escapeHtml(i.description)}</li>`).join("")}</ul>`
    : "";
  const tablesHtml = spec.tables
    .map((t) => `<h2>${escapeHtml(t.title)}</h2><table><thead><tr>${t.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>${t.rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`)
    .join("");
  const bodyHtml = `<div class="head"><div><h1>${escapeHtml(spec.heading)}</h1>${spec.subtitleLines.map((l) => `<div class="muted">${escapeHtml(l)}</div>`).join("")}</div><div style="text-align:right">${spec.rightBadge ? `<div class="badge">${escapeHtml(spec.rightBadge)}</div>` : ""}${spec.rightLines.map((l, idx) => `<div class="muted"${idx === 0 && spec.rightBadge ? ' style="margin-top:6px"' : ""}>${escapeHtml(l)}</div>`).join("")}</div></div><div class="grid">${spec.kpis.map((k) => `<div class="card"><div class="label">${escapeHtml(k.label)}</div><div class="val">${escapeHtml(k.value)}</div></div>`).join("")}</div>${bulletsHtml}${tablesHtml}`;
  printDocumentHtml(spec.title, BRIEF_PRINT_CSS, bodyHtml);
}
