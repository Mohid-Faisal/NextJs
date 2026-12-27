import fs from "fs";
import path from "path";
import { escapeHtml, formatDateShort, formatMoney } from "@/lib/core/format";
import { resolveCountryName } from "@/lib/core/geo";
import { resolvePublicLogoPath, safeRemoteLogoUrl } from "@/lib/logoUrl";

const DEFAULT_DISCLAIMER =
  'Any discrepancy in invoice must be notified within 03 days of receipt of this invoice.You are requested to pay the invoice amount through cash payment or cross cheque in favor of "PSS" with immediate effect.';

export const DEFAULT_INVOICE_FOOTER_NOTE =
  "No cash, Cash equivalent, Gold jewelary or Dangerous goods accepted. Insurance is compulsory from shipper side, PSS is not responsible for any loss and damage goods.";

async function loadLogoAsBase64(logoUrl?: string | null): Promise<string> {
  try {
    if (logoUrl) {
      const remoteUrl = safeRemoteLogoUrl(logoUrl);
      if (remoteUrl) {
        try {
          const res = await fetch(remoteUrl, { redirect: "error" });
          const ct = res.headers.get("content-type") || "";
          if (res.ok && ct.startsWith("image/")) {
            return `data:${ct};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
          }
        } catch (err) {
          console.error("Error fetching remote logo:", err);
        }
      } else {
        const customPath = resolvePublicLogoPath(logoUrl);
        if (customPath && fs.existsSync(customPath)) {
          const ext = path.extname(customPath).toLowerCase();
          const mime = ext === ".svg" ? "image/svg+xml" : ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : "image/png";
          return `data:${mime};base64,${fs.readFileSync(customPath).toString("base64")}`;
        }
      }
    }
    const fallback = path.join(process.cwd(), "public", "logo_final.png");
    return `data:image/png;base64,${fs.readFileSync(fallback).toString("base64")}`;
  } catch {
    return "";
  }
}

function loadFooterAsBase64(): string {
  try {
    return `data:image/png;base64,${fs.readFileSync(path.join(process.cwd(), "public", "footer.png")).toString("base64")}`;
  } catch {
    return "";
  }
}

function parseJsonField<T>(value: unknown, fallback: T): T {
  if (value == null) return fallback;
  if (typeof value !== "string") return value as T;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

const fmtPkr = (v: unknown) => `PKR ${formatMoney(Number(v) || 0)}`;

const INVOICE_CSS = `
.invoice{min-height:100vh;display:flex;flex-direction:column}
.invoice-content{flex:1;padding-bottom:20px}
.footer-container{margin-top:auto;width:100%}
@media print{
  body{margin:0;padding:0}
  .invoice{margin:0;padding:0;min-height:100vh;display:flex;flex-direction:column}
  .invoice-content{flex:1;padding-bottom:20px}
  .footer-container{margin-top:auto;width:100%;page-break-inside:avoid}
  thead>tr>th,th{background-color:#999 !important}
  .no-print{display:none !important}
  @page{margin:.5in;size:A4}
}
#barcode{min-width:300px;min-height:120px;display:inline-block}
#barcode svg,#barcode canvas{max-width:300px;height:120px}
.barcode-fallback{font-family:'Courier New',monospace;font-size:8px;line-height:1;letter-spacing:1px;color:#000;background:#fff;padding:5px;border:1px solid #ccc}
.barcode-lines{display:inline-block;height:40px;background:repeating-linear-gradient(90deg,#000 0px,#000 2px,transparent 2px,transparent 3px);background-size:4px 100%}
`;

function barcodeScript(invoiceNumber: string, autoPrint: boolean): string {
  const safeNum = JSON.stringify(String(invoiceNumber ?? ""));
  return `<script type="text/javascript">
function loadJsBarcode(){return new Promise(function(res,rej){if(typeof JsBarcode!=='undefined')return res(JsBarcode);var s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/jsbarcode/3.11.5/JsBarcode.all.min.js';s.onload=function(){typeof JsBarcode!=='undefined'?res(JsBarcode):rej(new Error('JsBarcode not loaded'))};s.onerror=function(){rej(new Error('Failed to load JsBarcode'))};document.head.appendChild(s)})}
function generateSimpleBarcode(num){var el=document.getElementById('barcode');if(!el)return;var p={'0':'11011001100','1':'11001101100','2':'11001100110','3':'10010011000','4':'10010001100','5':'10001001100','6':'11001001000','7':'11001000100','8':'11000100100','9':'10010110000'};var pat=String(num).split('').map(function(d){return p[d]||'11011001100'}).join('0');var bars=pat.split('').map(function(b){return '<div style="width:3px;height:80px;background:'+(b==='1'?'#000':'#fff')+';margin-right:1px;"></div>'}).join('');el.innerHTML='<div class="barcode-fallback"><div style="display:flex;align-items:center;justify-content:center;height:80px;margin:2px 0;">'+bars+'</div><div style="font-size:16px;font-weight:bold;margin-top:3px;">'+num+'</div></div>'}
window.addEventListener("load",function(){var n=${safeNum};loadJsBarcode().then(function(JB){var el=document.getElementById('barcode');if(!el){generateSimpleBarcode(n);return}el.innerHTML='';var c=document.createElement('canvas');el.appendChild(c);JB(c,n,{format:"CODE128",width:4,height:120,displayValue:true,margin:15,fontSize:16})}).catch(function(){generateSimpleBarcode(n)});${autoPrint ? "setTimeout(function(){window.print();},2000);" : ""}});
</script>`;
}

export async function renderInvoiceHtml(opts: {
  invoice: any;
  org: { logoUrl?: string | null; name?: string | null; slug?: string | null } | null;
  hasFormData: boolean;
  printParam: string | null;
  supportEmail: string;
  supportPhone: string;
  supportAddress: string;
  disclaimerFallback: string;
}): Promise<string> {
  const { invoice, org, hasFormData, printParam, supportEmail, supportPhone, supportAddress, disclaimerFallback } = opts;
  const shipment = invoice.shipment;
  const customer = invoice.customer;
  const vendor = invoice.vendor;

  const lineItems: any[] = Array.isArray(invoice.lineItems) ? invoice.lineItems : [];
  const packages: any[] = hasFormData ? shipment?.packages || [] : parseJsonField<any[]>(shipment?.packages, []);
  const calc: any = hasFormData ? shipment?.calculatedValues || {} : parseJsonField<Record<string, any>>(shipment?.calculatedValues, {});

  const [logoBase64, footerBase64] = await Promise.all([loadLogoAsBase64(org?.logoUrl), Promise.resolve(loadFooterAsBase64())]);
  const isPssOrg = !org || org.slug === "pss" || org.name?.toLowerCase().includes("pss");
  const footerHTML = isPssOrg
    ? footerBase64
      ? `<img src="${footerBase64}" width="100%" alt="Footer" style="display:block;">`
      : '<div style="width:100%;height:100px;background-color:#007bff;color:white;text-align:center;padding:20px;">PSS Payment Solutions Footer</div>'
    : `<div class="footer-single-line" style="text-align:center;font-size:16px;color:#4b5563;border-top:1px dashed #d1d5db;padding-top:20px;margin-top:45px;font-family:Arial,sans-serif;line-height:1.5;width:100%;">${escapeHtml(supportAddress)} | ${escapeHtml(supportPhone)} | ${escapeHtml(supportEmail)}</div>`;

  const party = vendor || customer;
  const partyName = vendor ? vendor.CompanyName || vendor.name || "Vendor Name" : customer?.CompanyName || "Customer Name";
  const partyAttn = vendor ? vendor.PersonName || vendor.contactPerson || "Contact Person" : customer?.PersonName || "Contact Person";
  const partyAddr = vendor ? vendor.Address || vendor.address || "Vendor Address" : customer?.Address || "Customer Address";
  const partyCity = vendor ? vendor.City || vendor.city || "" : customer?.City || "";
  const partyCountry = vendor ? vendor.Country || vendor.country || "" : customer?.Country || "";

  const totalPieces = packages.reduce((sum, pkg) => sum + (pkg.amount || 1), 0);
  const weightDisplay =
    packages.length > 0
      ? packages.reduce((sum, pkg) => sum + (pkg.weight || 0), 0).toFixed(2)
      : shipment?.totalWeight || shipment?.weight || "N/A";

  const lineItemsHTML = lineItems
    .map(
      (item) =>
        `<tr><td colspan="2">${escapeHtml(item.description || "Service Item")}</td><td>${fmtPkr(
          vendor ? calc.vendorPrice || item.value || 0 : item.value || 0
        )}</td></tr>`
    )
    .join("");

  const rowsHTML =
    hasFormData && lineItems.length > 0
      ? lineItemsHTML
      : packages.length > 0
        ? packages
            .map(
              (pkg) =>
                `<tr><td colspan="2">${escapeHtml(pkg.packageDescription || "Shipping Package")}</td><td>${fmtPkr(
                  (vendor ? calc.vendorPrice || calc.total || 0 : calc.total || calc.subtotal || 0) / packages.length
                )}</td></tr>`
            )
            .join("")
        : lineItems.length > 0
          ? lineItemsHTML
          : `<tr><td colspan="2">No items available</td><td>PKR 0.00</td></tr>`;

  const fsc = Number(invoice.fscCharges) || Number(shipment?.fuelSurcharge) || Number(calc?.fuelSurcharge) || 0;
  const disc = Number(invoice.discount) || Number(shipment?.discount) || Number(calc?.discount) || 0;
  const total = Number(
    vendor ? invoice.totalAmount || calc.vendorPrice || shipment?.totalCost || 0 : invoice.totalAmount || calc.total || shipment?.totalCost || 0
  );
  const invNum = String(invoice.invoiceNumber ?? "");
  const refNum = shipment?.referenceNumber?.trim() ? shipment.referenceNumber : "N/A";

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8"><meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>PSS Payment Invoice - ${escapeHtml(invNum)}</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="stylesheet" href="https://stackpath.bootstrapcdn.com/bootstrap/4.5.2/css/bootstrap.min.css">
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/5.15.4/css/all.min.css">
  <link rel="stylesheet" href="https://code.ionicframework.com/ionicons/2.0.1/css/ionicons.min.css">
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/admin-lte@3.2/dist/css/adminlte.min.css">
  <link href="https://fonts.googleapis.com/css?family=Source+Sans+Pro:300,400,400i,700" rel="stylesheet">
  <script src="https://unpkg.com/jsbarcode@3.11.5/dist/JsBarcode.all.min.js"></script>
  <style type="text/css">${INVOICE_CSS}</style>
</head>
<body class="hold-transition sidebar-mini layout-fixed">
<div class="wrapper"><section class="invoice"><div class="invoice-content">
  <div class="row" style="display:flex;align-items:center;">
    <div class="col-8"><h2 class="page-header" style="margin-bottom:0;"><img src="${logoBase64 || "img/VC.png"}" width="300px" alt="PSS Logo"></h2></div>
    <div class="col-4" style="text-align:right;display:flex;align-items:center;justify-content:flex-end;">
      <div style="display:inline-block;text-align:center;">
        <div id="barcode" style="margin-bottom:10px;display:inline-block;min-width:300px;min-height:120px;text-align:center;">
          <div class="barcode-fallback"><div style="font-size:10px;margin-bottom:3px;">Barcode</div><div class="barcode-lines" style="width:180px;margin:2px 0;"></div><div style="font-size:12px;font-weight:bold;margin-top:3px;">${escapeHtml(invNum)}</div></div>
        </div>
      </div>
    </div>
  </div>
  <div class="row"><div class="col-12"><hr style="border:1px solid #ddd;margin:20px 0;"></div></div>
  <div class="row invoice-info">
    <div class="col-sm-9 invoice-col"><address>
      <strong>${escapeHtml(partyName)}</strong><br>Attn: ${escapeHtml(partyAttn)}<br>${escapeHtml(partyAddr)}<br>${escapeHtml(partyCity)}, ${escapeHtml(partyCountry)}<br>
    </address></div>
    <div class="col-sm-3 invoice-col">
      <p style="margin-bottom:0;"><b>Invoice: </b><span style="float:right;">${escapeHtml(invNum)}</span></p>
      <p style="margin-bottom:0;"><b>Account Id: </b><span style="float:right;">${escapeHtml(party?.id || "N/A")}</span></p>
      <p style="margin-bottom:0;"><b>Invoice Date :</b><span style="float:right;">${formatDateShort(invoice.invoiceDate || invoice.createdAt)}</span></p>
    </div>
  </div>
  <div class="row"><div class="col-12 table-responsive"><table class="table"><thead><tr><th class="text-center"><h3>Payment Invoice</h3></th></tr></thead></table></div></div>
  <br/>
  <div class="row"><div class="col-12 table-responsive"><table class="table">
    <thead style="background-color:#999 !important;"><tr style="background-color:#999 !important;"><th>Date</th><th>Booking ID</th><th>Tracking</th><th>Reference</th><th>Country</th><th>Type</th><th>Pcs</th><th>Wght</th></tr></thead>
    <tbody><tr>
      <td>${formatDateShort(shipment?.shipmentDate || invoice.createdAt)}</td>
      <td>${escapeHtml(shipment?.invoiceNumber || shipment?.id || "N/A")}</td>
      <td>${escapeHtml(shipment?.trackingId || "N/A")}</td>
      <td>${escapeHtml(refNum)}</td>
      <td>${escapeHtml(resolveCountryName(shipment?.destination) || "N/A")}</td>
      <td>${escapeHtml(shipment?.packaging || "N/A")}</td>
      <td>${escapeHtml(totalPieces > 0 ? totalPieces : shipment?.totalPackages || shipment?.amount || "N/A")}</td>
      <td>${escapeHtml(weightDisplay)}</td>
    </tr></tbody>
  </table></div></div>
  <br/><br/>
  <div class="row"><div class="col-12 table-responsive"><table class="table table-striped">
    <thead><tr><th colspan="2">Description</th><th>Value</th></tr></thead>
    <tbody>${rowsHTML}</tbody>
    <tfoot>
      <tr><th colspan="3">&nbsp;</th></tr>
      <tr><th style="width:60%;background-color:#ccc;font-size:22px;color:#fff;" class="text-center">Note</th><th colspan="2"></th></tr>
      <tr><th style="width:60%;white-space:pre-wrap;font-weight:normal;" rowspan="4">${escapeHtml(invoice.disclaimer || DEFAULT_DISCLAIMER)}</th><th>Fsc Charges</th><td>${fmtPkr(fsc)}</td></tr>
      <tr><th>Discount</th><td>${fmtPkr(disc)}</td></tr>
      <tr><th style="font-size:20px;">Total</th><td style="font-size:20px;"><b>${fmtPkr(total)}</b></td></tr>
    </tfoot>
  </table></div></div>
  <div style="margin-top:40px;" class="row"><div style="font-weight:bold;" class="col-12">
    <div style="white-space:pre-wrap;font-family:inherit;font-size:inherit;line-height:1.5;word-wrap:break-word;font-weight:bold;" class="lead">${escapeHtml(invoice.note || disclaimerFallback)}</div>
  </div></div>
</div>
<div class="footer-container"><div class="row">${footerHTML}</div></div>
</section></div>
${barcodeScript(invNum, printParam === "true")}
</body></html>`;
}

export function renderInvoicePdfWrapperHtml(invoiceUrl: string): string {
  return `<!DOCTYPE html><html><head><title>Invoice PDF</title><style>body{margin:0;padding:0}iframe{width:100%;height:100vh;border:none}</style></head><body><iframe src="${escapeHtml(invoiceUrl)}" onload="setTimeout(()=>{window.print()},1000)"></iframe><script>window.addEventListener('beforeprint',function(){setTimeout(()=>{window.print()},500)});</script></body></html>`;
}
