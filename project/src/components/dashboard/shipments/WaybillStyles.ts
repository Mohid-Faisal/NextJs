/**
 * Single source of truth for Waybill / Receipt CSS shared between on-screen
 * preview and printDocumentHtml() output. Scoped under `.waybill-container`
 * so nothing leaks into dashboard Tailwind utilities.
 */

const WAYBILL_SHARED_CSS = `
.waybill-container { --primary-blue: #2563eb; --border-color: #000; --bg-grey: #d1d5db; --text-black: #000; font-family: Arial, Helvetica, sans-serif; background: white; color: #000; }
.waybill-container * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.waybill-container .header-area { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; padding-bottom: 5px; }
.waybill-container .logo { font-style: italic; font-weight: 900; font-size: 28px; color: var(--primary-blue); line-height: 0.8; }
.waybill-container .logo span { display: block; font-size: 12px; font-weight: 700; margin-top: 2px; }
.waybill-container .logo img { height: 50px; width: auto; }
.waybill-container .main-grid { display: grid; grid-template-columns: 34% 33% 33%; border: 2px solid black; width: 100%; margin: 0 0 3px 0; }
.waybill-container .border-right { border-right: 1px solid black; }
.waybill-container .border-bottom { border-bottom: 1px solid black; }
.waybill-container .bg-grey { background-color: var(--bg-grey); }
.waybill-container .bg-red { background-color: var(--primary-blue); color: black; }
.waybill-container .bold { font-weight: 700; }
.waybill-container .text-center { text-align: center; }
.waybill-container .full-height { height: 100%; }
.waybill-container .flex { display: flex; }
.waybill-container .flex-col { display: flex; flex-direction: column; }
.waybill-container .sec-num { display: inline-block; background: var(--primary-blue); color: black; width: 16px; height: 16px; text-align: center; line-height: 16px; font-weight: bold; font-size: 11px; margin-right: 4px; }
.waybill-container .section-header { background: #000; color: #fff; padding: 2px 5px; font-weight: bold; font-size: 10px; text-transform: uppercase; border-bottom: 1px solid black; margin: 0; width: 100%; box-sizing: border-box; text-align: center; }
.waybill-container .cell-content, .waybill-container .description-row, .waybill-container .instructions-row { padding: 5px; }
.waybill-container .col-1, .waybill-container .col-2 { border-right: 1px solid black; }
.waybill-container .shipper-container { display: flex; flex-direction: column; min-height: 150px; height: auto; overflow: hidden; }
.waybill-container .address-details { padding: 5px 6px; flex: 1; font-size: 10px; line-height: 1.22; overflow: hidden; }
.waybill-container .auth-section { min-height: 110px; height: auto; padding: 0; position: relative; font-size: 8px; overflow: hidden; }
.waybill-container .auth-section .section-header { margin: 0; padding: 2px 5px; width: 100%; box-sizing: border-box; }
.waybill-container .auth-section > *:not(.section-header) { padding: 4px; }
.waybill-container .terms-text { font-size: 8px; text-align: justify; margin-bottom: 4px; line-height: 1.35; }
.waybill-container .signature-line { border-top: 1px solid black; width: 100%; margin-top: 4px; padding-top: 3px; }
.waybill-container .timestamp { margin-top: 5px; text-align: right; font-size: 9px; }
.waybill-container .pod-section { height: 0; min-height: 0; padding: 0; overflow: hidden; }
.waybill-container .col-2-bottom-box { min-height: 0; display: flex; flex-direction: column; }
.waybill-container .lhe-header { display: flex; border-bottom: 1px solid black; }
.waybill-container .lhe-box { width: 40%; font-size: 18px; font-weight: bold; text-align: center; padding: 5px; border-right: 1px solid black; }
.waybill-container .tracking-box { width: 60%; font-size: 16px; font-weight: bold; text-align: right; padding: 5px 10px; }
.waybill-container .dap-section { display: flex; border-bottom: 1px solid black; min-height: 45px; height: auto; }
.waybill-container .dap-box { width: 50%; font-size: 20px; font-weight: bold; display: flex; align-items: center; justify-content: center; border-right: 1px solid black; }
.waybill-container .currency-box { width: 50%; padding: 3px 5px; font-size: 9px; line-height: 1.3; display: flex; flex-direction: column; justify-content: center; overflow: hidden; box-sizing: border-box; }
.waybill-container .barcode-section { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 10px; }
.waybill-container .barcode { background: repeating-linear-gradient(to right, #000 0, #000 2px, #fff 2px, #fff 4px, #000 4px, #000 7px, #fff 7px, #fff 9px); }
.waybill-container .col-3 { display: flex; flex-direction: column; }
.waybill-container .col-3 .section-header { margin-right: -2px; width: calc(100% + 2px); box-sizing: border-box; }
.waybill-container .ref-box { height: 25px; border-bottom: 1px solid black; display: flex; align-items: center; padding: 0 5px; }
.waybill-container .service-section { flex: 0 0 auto; padding: 5px 5px 0 5px; border-bottom: 1px solid black; margin: 0 -2px 0 0; }
.waybill-container .service-section .section-header { margin: -5px -2px 0 -5px; padding: 2px 5px 0 5px; width: calc(100% + 10px); }
.waybill-container .service-section > *:not(.section-header) { padding: 0 5px; }
.waybill-container .size-section { padding: 0; margin-top: 0; }
.waybill-container .dims-table { width: 100%; border-collapse: collapse; margin-top: 5px; }
.waybill-container .dims-table td { padding: 2px; }
.waybill-container .footer-strip { clear: both; margin: 2px 0 1px 0; padding: 0; font-size: 11px; font-weight: bold; line-height: 1.2; }
.waybill-container .packaging-label { padding: 5px 15px; }
.waybill-container .section-header-shipper-adjust { margin-right: -2px; }
.waybill-container .address-block { line-height: 1.5; margin-bottom: 8px; }
.waybill-container .declared-label { margin-bottom: 1px; white-space: nowrap; }
.waybill-container .declared-value { margin-top: 2px; }
.waybill-container .barcode-number { margin-top: 4px; }
.waybill-container .separator-small-margin { margin: 4px 0; }
.waybill-container .urdu-block { padding: 0 5px; }
.waybill-container .service-type-line { line-height: 1.5; margin: 5px 0; padding-bottom: 5px; }
.waybill-container .size-section-inner { padding: 5px 5px 0 5px; }
.waybill-container .size-row-primary { padding-bottom: 8px; margin-top: 2px; }
.waybill-container .size-row-secondary { padding-bottom: 8px; margin-top: 7px; }
.waybill-container .charged-weight-block { border-top: 1px solid black; padding-top: 8px; margin-top: 6px; }
.waybill-container .charged-weight-label { margin-bottom: 3px; }
`;

export const WAYBILL_PREVIEW_CSS = `
${WAYBILL_SHARED_CSS}
.waybill-wrapper .waybill-container { max-width: 855px; margin: 0 auto; padding: 20px; border: 1px solid #ccc; font-size: 10px; }
.waybill-wrapper .barcode-bottom-padding { padding: 30px 0 20px 0; }
.waybill-wrapper .dimensions-label { margin-top: 9px; }
.waybill-wrapper .dimensions-value { margin: 2px 0; }
.waybill-print-btns { position: fixed; bottom: 30px; right: 30px; display: flex; align-items: center; gap: 12px; z-index: 1000; }
.waybill-cancel-btn { background: white; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08); }
.waybill-print-btn { background: #10b981; color: white; padding: 12px 24px; border-radius: 50px; border: none; cursor: pointer; font-weight: 600; box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3); transition: transform 0.2s, background 0.2s; }
.waybill-print-btn:hover { transform: translateY(-2px); background: #059669; }
.waybill-print-btn.vendor { background: #6366f1; box-shadow: 0 4px 12px rgba(99, 102, 241, 0.3); }
.waybill-print-btn.vendor:hover { background: #4f46e5; }
@media print {
  @page { size: A4 portrait; margin: 6mm; }
  .waybill-wrapper .waybill-container { border: none; padding: 0; width: 100%; max-width: 100%; }
  .waybill-print-btns, .waybill-print-btn { display: none !important; }
}
`;

export const WAYBILL_PRINT_CSS = `
@page { size: A4 portrait; margin: 6mm; }
html, body { font-family: Arial, Helvetica, sans-serif; background-color: #fff; padding: 0; margin: 0; font-size: 9.5px; height: auto; min-height: 0; line-height: 1.3; }
${WAYBILL_SHARED_CSS}
.waybill-container { width: 100%; max-width: 100%; margin: 0 auto; padding: 0; border: none; font-size: 9.5px; }
.waybill-container .signature-line { margin-top: 1px; padding-top: 5px; }
.waybill-container .currency-box { line-height: 1.5; }
.waybill-container .barcode-bottom-padding { padding: 10px 0 6px 0; }
.waybill-container .dimensions-label { margin-top: 5px; }
.waybill-container .dimensions-value { margin: 5px 0; }
.waybill-container .terms-conditions-wrapper { margin-top: 2px !important; padding-top: 2px !important; page-break-inside: avoid; }
.waybill-container .terms-title { font-size: 9.5px !important; margin-bottom: 3px !important; }
.waybill-container .terms-body { font-size: 7.2px !important; line-height: 1.25 !important; }
.waybill-container .terms-body .terms-notice { margin-bottom: 4px !important; }
.waybill-container .terms-body .terms-columns { column-gap: 12px !important; }
.waybill-container .terms-body .terms-section { margin-bottom: 3px !important; }
.waybill-container .support-info-footer { margin-top: 4px !important; padding-top: 2px !important; font-size: 7.5px !important; }
@media print {
  html, body { padding: 0; margin: 0; background: white; height: auto; min-height: 0; }
  .waybill-container { border: none; padding: 0; margin: 0; width: 100%; max-width: 100%; }
  .waybill-container .main-grid { margin-bottom: 2px; }
  @page { size: A4 portrait; margin: 6mm; }
}
`;

export function parseShipmentPackages<T>(raw?: string | T[]): T[] {
  if (!raw) return [];
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}
