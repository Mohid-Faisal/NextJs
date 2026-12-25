/**
 * Single source of truth for Performa / Shipment Invoice CSS shared between
 * on-screen preview and printDocumentHtml() output.
 */

const SHIPMENT_INVOICE_SHARED_CSS = `
.invoice-container { background: white; font-family: Arial, Helvetica, sans-serif; font-size: 14px; min-height: 297mm; display: flex; flex-direction: column; color: #000; }
.invoice-container * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.invoice-container .invoice-title { text-align: center; font-size: 28px; font-weight: bold; margin-bottom: 20px; text-decoration: underline; }
.invoice-container .main-table { width: 100%; border-collapse: collapse; margin-bottom: 20px; table-layout: fixed; }
.invoice-container .main-table td { border: 1px solid #000; padding: 8px 12px; vertical-align: top; font-size: 14px; }
.invoice-container .main-table .label { font-weight: bold; width: 140px; background-color: #f5f5f5; font-size: 14px; white-space: nowrap; }
.invoice-container .main-table .value { width: 200px; font-size: 14px; }
.invoice-container .section-header { font-weight: bold; background-color: #e0e0e0; padding: 8px 10px; font-size: 14px; }
.invoice-container .address-block { line-height: 1.5; font-size: 14px; }
.invoice-container .items-table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 14px; table-layout: fixed; }
.invoice-container .items-table th { border: 1px solid #000; padding: 10px; background-color: #f0f0f0; font-weight: bold; text-align: center; font-size: 14px; }
.invoice-container .items-table td { border: 1px solid #000; padding: 8px 10px; text-align: center; font-size: 14px; }
.invoice-container .items-table .description-col { text-align: left; min-width: 200px; }
.invoice-container .total-row { background-color: #f5f5f5; }
.invoice-container .total-row td { font-weight: bold; font-size: 14px; }
.invoice-container .declaration-table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 14px; }
.invoice-container .declaration-table td { border: 1px solid #000; padding: 10px 12px; vertical-align: top; font-size: 14px; }
.invoice-container .declaration-table .label-cell { font-weight: bold; width: 100px; background-color: #f5f5f5; font-size: 14px; }
.invoice-container .declaration-table .content-cell { text-align: justify; font-size: 14px; }
.invoice-container .signature-section { margin-top: 84px; padding-top: 24px; width: 280px; }
.invoice-container .signature-line { border-bottom: 1px solid #000; height: 1px; margin-bottom: 4px; }
.invoice-container .signature-label { font-size: 12px; color: #333; }
`;

export const SHIPMENT_INVOICE_PREVIEW_CSS = `
${SHIPMENT_INVOICE_SHARED_CSS}
.invoice-wrapper { max-width: 210mm; margin: 0 auto; min-height: 297mm; }
.invoice-wrapper .invoice-container { padding: 30px; border: 1px solid #ccc; }
.print-btn { position: fixed; bottom: 30px; right: 30px; background: #10b981; color: white; padding: 12px 24px; border-radius: 50px; border: none; cursor: pointer; font-weight: 600; box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3); transition: all 0.2s; z-index: 1000; display: flex; align-items: center; gap: 8px; }
.print-btn:hover { transform: translateY(-2px); background: #059669; }
.back-btn { position: fixed; bottom: 30px; left: 30px; z-index: 1000; }
@media print {
  @page { size: A4; margin: 1cm; }
  .print-btn, .back-btn, .no-print { display: none !important; }
  .invoice-wrapper .invoice-container { border: none; padding: 0; }
  .invoice-container .items-table input { border: none !important; background: transparent !important; appearance: none; }
}
`;

export const SHIPMENT_INVOICE_PRINT_CSS = `
@page { size: A4; margin: 1cm; }
html, body { font-family: Arial, Helvetica, sans-serif; margin: 0; padding: 20px; font-size: 14px; background: white; }
${SHIPMENT_INVOICE_SHARED_CSS}
.invoice-container { max-width: 210mm; width: 210mm; margin: 0 auto; padding: 20px; }
@media print {
  html, body { padding: 0; margin: 0; }
  .invoice-container { padding: 15px; }
  @page { size: A4; margin: 1cm; }
}
`;
