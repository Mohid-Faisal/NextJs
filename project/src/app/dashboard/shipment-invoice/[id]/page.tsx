'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { format, parseISO } from 'date-fns';
import { Printer, ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useApiQuery } from '@/hooks';
import { escapeHtml, numberToWords, round2 } from '@/lib/core/format';
import { resolveCountryName, resolveStateName } from '@/lib/core/geo';
import { matchHsCode, type HsCodeItem } from '@/lib/matchHsCode';
import { printDocumentHtml } from '@/lib/reportPrint';
import { parseShipmentPackages } from '@/components/dashboard/shipments/WaybillStyles';
import { SHIPMENT_INVOICE_PREVIEW_CSS, SHIPMENT_INVOICE_PRINT_CSS } from '@/components/dashboard/shipments/ShipmentInvoiceStyles';

interface Package {
  amount?: number; pieces?: number; qty?: number; packageDescription?: string;
  weight?: number | string; length?: number | string; width?: number | string; height?: number | string;
  decValue?: number; hsCode?: string; unitValue?: number;
}

interface Shipment {
  id: number; trackingId: string; invoiceNumber: string; referenceNumber: string; office?: string;
  senderName: string; senderAddress: string; recipientName: string; recipientAddress: string;
  destination: string; serviceMode?: string; amount: number; packageDescription?: string;
  weight: number; length: number; width: number; height: number; decValue: number;
  totalPackages: number; totalWeight: number; shipmentDate: string; packages?: string | Package[];
}

interface PartyAddress {
  Address?: string; City?: string; State?: string; Country?: string; Zip?: string;
  DocumentNumber?: string; PersonName?: string; Phone?: string;
}

export interface EditableItem { id: string; qty: number; description: string; hsCode: string; unitValue: number }

const EMPTY_HS_CODES: HsCodeItem[] = [];
const toNum = (v: unknown): number => (typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) || 0 : 0);
const countryDisplay = (code?: string | null) => (code ? resolveCountryName(code) || code : 'N/A');

function getShipmentDimensionsAndTotals(shipment: Shipment) {
  const pkgs = parseShipmentPackages<Package>(shipment.packages);
  const totalPieces = pkgs.length > 0 ? pkgs.length : (Number(shipment.totalPackages) || 1);
  let totalWeight = 0, maxL = 0, maxW = 0, maxH = 0;

  if (pkgs.length > 0) {
    for (const pkg of pkgs) {
      totalWeight += Number(pkg.weight) || 0;
      maxL = Math.max(maxL, toNum(pkg.length));
      maxW = Math.max(maxW, toNum(pkg.width));
      maxH = Math.max(maxH, toNum(pkg.height));
    }
    if (!maxL && !maxW && !maxH) { maxL = toNum(shipment.length); maxW = toNum(shipment.width); maxH = toNum(shipment.height); }
  } else {
    totalWeight = shipment.totalWeight || shipment.weight || 0;
    maxL = toNum(shipment.length); maxW = toNum(shipment.width); maxH = toNum(shipment.height);
  }

  return {
    totalPieces,
    netWeight: totalWeight || shipment.totalWeight || shipment.weight || 0,
    dimensions: maxL || maxW || maxH ? `${maxL}X${maxW}X${maxH}` : '0X0X0',
  };
}

function formatAddressLines(addr: string, city?: string, zip?: string, state?: string, countryCode?: string): string[] {
  const country = countryCode ? resolveCountryName(countryCode) : '';
  const stateName = state && countryCode ? resolveStateName(state, countryCode) : (state || '');
  const cityStateZip = [city, stateName, zip].filter((p) => p && String(p).trim()).join(', ');
  return [addr || '', cityStateZip, country].map((s) => s.trim()).filter(Boolean);
}

export default function ShipmentInvoicePage() {
  const params = useParams();
  const id = typeof params.id === 'string' ? params.id : (Array.isArray(params.id) ? params.id[0] : '');

  const [items, setItems] = useState<EditableItem[]>([]);
  const [itemsInitialized, setItemsInitialized] = useState(false);

  const { data: hsCodesData } = useApiQuery<HsCodeItem[]>('/api/settings/hscodes', undefined, {
    initialData: EMPTY_HS_CODES, select: (d) => (Array.isArray(d) ? d : EMPTY_HS_CODES),
  });
  const hsCodesList = hsCodesData ?? EMPTY_HS_CODES;

  const { data: detail, loading, error } = useApiQuery<
    { shipment: Shipment | null; customer: PartyAddress | null; recipient: PartyAddress | null },
    { shipment?: Shipment; customer?: PartyAddress; recipient?: PartyAddress }
  >(id ? `/api/shipments/${id}` : null, undefined, {
    initialData: { shipment: null, customer: null, recipient: null },
    select: (d) => ({ shipment: d.shipment ?? null, customer: d.customer ?? null, recipient: d.recipient ?? null }),
  });

  const shipment = detail?.shipment ?? null;
  const customer = detail?.customer ?? null;
  const recipient = detail?.recipient ?? null;

  useEffect(() => {
    if (!shipment || itemsInitialized) return;
    const pkgs = parseShipmentPackages<Package>(shipment.packages);
    const initial: EditableItem[] = pkgs.length > 0
      ? pkgs.map((pkg, i) => {
          const desc = pkg.packageDescription || shipment.packageDescription || 'GOODS';
          return {
            id: `item-${Date.now()}-${i}`,
            qty: Number(pkg.amount) || Number(pkg.pieces) || Number(pkg.qty) || 1,
            description: desc,
            hsCode: pkg.hsCode || matchHsCode(desc, hsCodesList) || '',
            unitValue: Number(pkg.unitValue) || Number(pkg.decValue) || 0,
          };
        })
      : [{
          id: `item-${Date.now()}-0`,
          qty: Number(shipment.amount) || 1,
          description: shipment.packageDescription || 'GOODS',
          hsCode: matchHsCode(shipment.packageDescription || 'GOODS', hsCodesList) || '',
          unitValue: Number(shipment.decValue) || 0,
        }];
    setItems(initial);
    setItemsInitialized(true);
  }, [shipment, itemsInitialized, hsCodesList]);

  useEffect(() => {
    if (!hsCodesList.length) return;
    setItems((prev) => prev.map((it) => (!it.hsCode && it.description ? { ...it, hsCode: matchHsCode(it.description, hsCodesList) || '' } : it)));
  }, [hsCodesList]);

  const updateItem = (rowId: string, field: keyof EditableItem, value: string | number) => {
    setItems((prev) => prev.map((it) => {
      if (it.id !== rowId) return it;
      const updated = { ...it, [field]: value };
      if (field === 'description' && typeof value === 'string') {
        const autoHs = matchHsCode(value, hsCodesList);
        if (autoHs) updated.hsCode = autoHs;
      }
      return updated;
    }));
  };

  const addRow = () => setItems((prev) => [...prev, { id: `item-${Date.now()}-${prev.length}`, qty: 1, description: '', hsCode: '', unitValue: 0 }]);
  const removeRow = (rowId: string) => setItems((prev) => (prev.length > 1 ? prev.filter((it) => it.id !== rowId) : prev));

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen text-center">
        <div>
          <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-blue-600 mx-auto" />
          <p className="mt-4 text-gray-600">Loading invoice...</p>
        </div>
      </div>
    );
  }

  if (!id || error || !shipment) {
    return (
      <div className="flex items-center justify-center min-h-screen text-center">
        <div>
          <h1 className="text-2xl font-bold text-red-600 mb-4">Error</h1>
          <p className="text-gray-600 mb-4">{!id ? 'Missing shipment id' : (error || 'Shipment not found')}</p>
          <Link href="/dashboard/shipments"><Button><ArrowLeft className="mr-2 h-4 w-4" />Back to Shipments</Button></Link>
        </div>
      </div>
    );
  }

  const totalInvoiceAmount = items.reduce((sum, item) => sum + item.qty * item.unitValue, 0);
  const amountInWords = `${numberToWords(round2(totalInvoiceAmount))} Dollars Only`;
  const { totalPieces, netWeight, dimensions } = getShipmentDimensionsAndTotals(shipment);
  const invoiceDate = shipment.shipmentDate ? format(parseISO(shipment.shipmentDate), 'dd/MM/yyyy') : format(new Date(), 'dd/MM/yyyy');

  const senderLines = customer
    ? formatAddressLines(customer.Address || '', customer.City, customer.Zip, customer.State, customer.Country)
    : (shipment.senderAddress ? [shipment.senderAddress] : []);
  if (!senderLines.length && shipment.senderAddress) senderLines.push(shipment.senderAddress);
  const senderAttn = customer?.PersonName || '';

  const recipientLines = recipient
    ? formatAddressLines(recipient.Address || '', recipient.City, recipient.Zip, recipient.State, recipient.Country || shipment.destination)
    : (shipment.recipientAddress ? [shipment.recipientAddress, countryDisplay(shipment.destination)].filter(Boolean) : []);
  const recipientPhone = recipient?.Phone || '';
  const destinationDisplay = [recipient?.City, countryDisplay(shipment.destination)].filter((p) => p && String(p).trim()).join(' - ');

  const handlePrint = () => {
    const senderHTML = `<strong>${escapeHtml(shipment.senderName || '')}</strong>${senderLines.length ? '<br/>' : ''}${senderLines.map(escapeHtml).join('<br/>')}${senderAttn ? `<br/><br/>Attn: ${escapeHtml(senderAttn)}` : ''}`;
    const recipientHTML = `<strong>${escapeHtml(shipment.recipientName || '')}</strong>${recipientLines.length ? '<br/>' : ''}${recipientLines.map(escapeHtml).join('<br/>')}${recipientPhone ? `<br/><br/>Tel: ${escapeHtml(recipientPhone)}` : ''}`;
    const rowsHTML = items.map((item, i) => {
      const sub = item.qty * item.unitValue;
      return `<tr><td>${String(i + 1).padStart(2, '0')}</td><td>${String(item.qty).padStart(2, '0')}</td><td class="description-col">${escapeHtml(item.description || '')}</td><td>${escapeHtml(item.hsCode)}</td><td>${item.unitValue > 0 ? item.unitValue.toFixed(2) : ''}</td><td>${sub > 0 ? sub.toFixed(2) : ''}</td></tr>`;
    }).join('');

    printDocumentHtml(
      `Performa Invoice ${shipment.invoiceNumber}`,
      SHIPMENT_INVOICE_PRINT_CSS,
      `<div class="invoice-container">
        <div class="invoice-title">Performa Invoice</div>
        <table class="main-table"><tbody>
          <tr><td class="section-header" colspan="2">Sender / Consignor</td><td class="label">Invoice Date</td><td class="value">${escapeHtml(invoiceDate)}</td></tr>
          <tr><td colspan="2" rowspan="4" class="address-block">${senderHTML}</td><td class="label">Invoice Number</td><td class="value">${escapeHtml(shipment.invoiceNumber)}</td></tr>
          <tr><td class="label">CNIC/NTN No.</td><td class="value">${escapeHtml(customer?.DocumentNumber || '')}</td></tr>
          <tr><td class="label">Service Mode</td><td class="value">${escapeHtml(shipment.serviceMode || '')}</td></tr>
          <tr><td class="label">Origin</td><td class="value">${escapeHtml(shipment.office || 'LHE-PK')}</td></tr>
          <tr><td class="section-header" colspan="2">Receiver / Consignee</td><td class="label">Destination</td><td class="value">${escapeHtml(destinationDisplay)}</td></tr>
          <tr><td colspan="2" rowspan="4" class="address-block">${recipientHTML}</td><td class="label">Terms Of Trade</td><td class="value">DDU-Delivery Duty Unpaid</td></tr>
          <tr><td class="label">Net Weight</td><td class="value">${escapeHtml(netWeight)} KG</td></tr>
          <tr><td class="label">Dims (cm)</td><td class="value">${escapeHtml(dimensions)}</td></tr>
          <tr><td class="label">Shipment Pieces</td><td class="value">${String(totalPieces).padStart(2, '0')}</td></tr>
        </tbody></table>
        <table class="items-table">
          <colgroup><col style="width:50px"/><col style="width:70px"/><col/><col style="width:113px"/><col style="width:113px"/><col style="width:114px"/></colgroup>
          <thead><tr><th>Sr #</th><th>Qty</th><th>Description Of Contents</th><th>HS Code</th><th>Unit Value<br/>USD $</th><th>Sub Total<br/>USD $</th></tr></thead>
          <tbody>${rowsHTML}<tr class="total-row"><td colspan="4" style="text-align:right;padding-right:20px">${escapeHtml(amountInWords)}</td><td style="text-align:center">Total</td><td>${totalInvoiceAmount > 0 ? totalInvoiceAmount.toFixed(2) + ' $' : '0.00 $'}</td></tr></tbody>
        </table>
        <table class="declaration-table"><tbody>
          <tr><td class="label-cell">Note</td><td class="content-cell">Non-Commercial Value, Mentioned For Just Custom Purpose Only</td></tr>
          <tr><td class="label-cell">Declaration</td><td class="content-cell">We/Shipper hereby certify that the information on this invoice is true and correct and the contents of this shipment are stated above</td></tr>
        </tbody></table>
        <div class="signature-section"><div class="signature-line"></div><div class="signature-label">Sender's Signature &amp; Thumb Impression</div></div>
      </div>`
    );
  };

  return (
    <div className="w-full p-4 sm:p-6 bg-gray-50 dark:bg-gray-900 min-h-screen">
      <style>{SHIPMENT_INVOICE_PREVIEW_CSS}</style>
      <div className="invoice-wrapper">
        <div className="invoice-container">
          <div className="invoice-title">Performa Invoice</div>
          <table className="main-table">
            <tbody>
              <tr><td className="section-header" colSpan={2}>Sender / Consignor</td><td className="label">Invoice Date</td><td className="value">{invoiceDate}</td></tr>
              <tr>
                <td colSpan={2} rowSpan={4} className="address-block">
                  <strong>{shipment.senderName}</strong><br />
                  {senderLines.map((l, idx) => <span key={idx}>{l}<br /></span>)}
                  {senderAttn && <><br />Attn: {senderAttn}</>}
                </td>
                <td className="label">Invoice Number</td><td className="value">{shipment.invoiceNumber}</td>
              </tr>
              <tr><td className="label">CNIC/NTN No.</td><td className="value">{customer?.DocumentNumber || ''}</td></tr>
              <tr><td className="label">Service Mode</td><td className="value">{shipment.serviceMode || ''}</td></tr>
              <tr><td className="label">Origin</td><td className="value">{shipment.office || 'LHE-PK'}</td></tr>
              <tr><td className="section-header" colSpan={2}>Receiver / Consignee</td><td className="label">Destination</td><td className="value">{destinationDisplay}</td></tr>
              <tr>
                <td colSpan={2} rowSpan={4} className="address-block">
                  <strong>{shipment.recipientName}</strong><br />
                  {recipientLines.map((l, idx) => <span key={idx}>{l}<br /></span>)}
                  {recipientPhone && <><br />Tel: {recipientPhone}</>}
                </td>
                <td className="label">Terms Of Trade</td><td className="value">DDU-Delivery Duty Unpaid</td>
              </tr>
              <tr><td className="label">Net Weight</td><td className="value">{netWeight} KG</td></tr>
              <tr><td className="label">Dims (cm)</td><td className="value">{dimensions}</td></tr>
              <tr><td className="label">Shipment Pieces</td><td className="value">{String(totalPieces).padStart(2, '0')}</td></tr>
            </tbody>
          </table>

          <div className="no-print mb-2">
            <Button type="button" variant="outline" size="sm" onClick={addRow} className="gap-1"><Plus className="h-4 w-4" />Add Row</Button>
          </div>
          <table className="items-table">
            <thead>
              <tr>
                <th style={{ width: '50px' }}>Sr #</th><th style={{ width: '70px' }}>Qty</th><th>Description Of Contents</th>
                <th style={{ width: '97px' }}>HS Code</th><th style={{ width: '97px' }}>Unit Value<br />USD $</th>
                <th style={{ width: '96px' }}>Sub Total<br />USD $</th><th className="no-print" style={{ width: '50px' }} />
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => {
                const sub = item.qty * item.unitValue;
                return (
                  <tr key={item.id}>
                    <td>{String(idx + 1).padStart(2, '0')}</td>
                    <td><Input type="number" min={1} value={item.qty || ''} onChange={(e) => updateItem(item.id, 'qty', parseInt(e.target.value, 10) || 0)} className="h-9 w-14 text-center p-1 border-gray-300 text-base" /></td>
                    <td className="description-col"><Input value={item.description} onChange={(e) => updateItem(item.id, 'description', e.target.value)} placeholder="Description" className="h-9 min-w-[180px] border-gray-300 text-base" /></td>
                    <td><Input value={item.hsCode} onChange={(e) => updateItem(item.id, 'hsCode', e.target.value)} placeholder="HS Code" className="h-9 w-20 text-center p-1 border-gray-300 text-base" /></td>
                    <td><Input type="number" min={0} step={0.01} value={item.unitValue || ''} onChange={(e) => updateItem(item.id, 'unitValue', parseFloat(e.target.value) || 0)} className="h-9 w-20 text-center p-1 border-gray-300 text-base" /></td>
                    <td>{sub > 0 ? sub.toFixed(2) : ''}</td>
                    <td className="no-print">
                      <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-red-600 hover:text-red-700 hover:bg-red-50" onClick={() => removeRow(item.id)} disabled={items.length <= 1}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
              <tr className="total-row">
                <td colSpan={4} style={{ textAlign: 'right', paddingRight: '20px' }}>{amountInWords}</td>
                <td style={{ textAlign: 'center' }}>Total</td>
                <td>{totalInvoiceAmount > 0 ? `${totalInvoiceAmount.toFixed(2)} $` : '0.00 $'}</td>
                <td className="no-print" />
              </tr>
            </tbody>
          </table>

          <table className="declaration-table">
            <tbody>
              <tr><td className="label-cell">Note</td><td className="content-cell">Non-Commercial Value, Mentioned For Just Custom Purpose Only</td></tr>
              <tr><td className="label-cell">Declaration</td><td className="content-cell">We/Shipper hereby certify that the information on this invoice is true and correct and the contents of this shipment are stated above</td></tr>
            </tbody>
          </table>
          <div className="signature-section">
            <div className="signature-line" />
            <div className="signature-label">Sender&apos;s Signature &amp; Thumb Impression</div>
          </div>
        </div>
      </div>
      <button className="print-btn" onClick={handlePrint}><Printer className="h-5 w-5" />Print Invoice</button>
      <div className="back-btn"><Link href="/dashboard/shipments"><Button variant="outline"><ArrowLeft className="mr-2 h-4 w-4" />Back</Button></Link></div>
    </div>
  );
}
