'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Loader2, Save, ArrowLeft, Plus, Trash2, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useApiMutation, useApiQuery } from '@/hooks';
import { readCachedBranding } from '@/lib/branding';
import { resolveCountryName } from '@/lib/core/format';
import { parseDateInputAsLocalDate, toDatetimeLocalValue } from '@/lib/noteFormats';
import { parseShipmentPackages } from '@/components/dashboard/shipments/WaybillStyles';

interface PackageEntry { id?: string; packageDescription?: string; amount?: number; weight?: number; value?: number }
interface LineItem { id: string; description: string; value: number | string }

interface InvoiceData {
  id: number; invoiceNumber: string; createdAt: string; invoiceDate?: string; referenceNumber?: string;
  totalAmount: number; fscCharges: number; discount: number; disclaimer?: string; note?: string;
  lineItems?: Array<{ id?: string; description?: string; value?: number | string }>;
  shipment?: {
    id: number; trackingId?: string; destination?: string; dayWeek?: boolean;
    packages?: string | PackageEntry[]; packaging?: string; calculatedValues?: string;
    shipmentDate?: string; referenceNumber?: string; fuelSurcharge?: number; discount?: number;
  };
  customer?: { id: number; CompanyName?: string; PersonName?: string };
  vendor?: { id: number; CompanyName?: string; name?: string };
}

const DEFAULT_DISCLAIMER =
  'Any discrepancy in invoice must be notified within 03 days of receipt of this invoice. You are requested to pay the invoice amount through cash payment or cross cheque in favor of PSS with immediate effect.';
const DEFAULT_NOTE =
  'No cash, Cash equivalent, Gold jewelary or Dangerous goods accepted. Insurance is compulsory from shipper side, PSS is notresponsible for any loss and damage goods.';

const parseMoneyText = (val: unknown): number => parseFloat(String(val ?? '').replace(/,/g, '')) || 0;

function formatShortDate(raw?: string): string {
  if (!raw) return '';
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' });
}

export default function EditInvoicePage() {
  const params = useParams();
  const router = useRouter();
  const routeId = typeof params.id === 'string' ? params.id : (Array.isArray(params.id) ? params.id[0] : '');

  const [invID, setInvID] = useState<string | null>(null);
  const [invIdChecked, setInvIdChecked] = useState(false);
  const [invoiceData, setInvoiceData] = useState<InvoiceData | null>(null);
  const [packages, setPackages] = useState<PackageEntry[]>([]);
  const [calculatedValues, setCalculatedValues] = useState<Record<string, unknown>>({});
  const [disclaimer, setDisclaimer] = useState(DEFAULT_DISCLAIMER);
  const [note, setNote] = useState(() => (typeof window !== 'undefined' ? readCachedBranding().invoiceDisclaimer : DEFAULT_NOTE));
  const [lineItems, setLineItems] = useState<LineItem[]>([]);

  useEffect(() => {
    setInvID(new URLSearchParams(window.location.search).get('invID'));
    setInvIdChecked(true);
  }, []);

  const { data: fetchedInvoice, loading: queryLoading, refetch } = useApiQuery<InvoiceData | null>(
    routeId && invID ? `/api/accounts/invoices/${routeId}/edit?invID=${invID}` : null, undefined, { initialData: null }
  );

  useEffect(() => {
    if (!fetchedInvoice) return;
    const data = fetchedInvoice;
    setInvoiceData({
      ...data,
      fscCharges: parseFloat(String(data.fscCharges)) || 0,
      discount: parseFloat(String(data.discount)) || 0,
      totalAmount: parseFloat(String(data.totalAmount)) || 0,
      referenceNumber: data.shipment?.referenceNumber ?? data.referenceNumber ?? '',
      shipment: data.shipment
        ? {
            ...data.shipment,
            fuelSurcharge: parseFloat(String(data.shipment.fuelSurcharge ?? data.fscCharges)) || 0,
            discount: parseFloat(String(data.shipment.discount ?? data.discount)) || 0,
            referenceNumber: data.shipment.referenceNumber ?? data.referenceNumber ?? '',
          }
        : data.shipment,
    });

    let parsedCalc: Record<string, unknown> = {};
    if (data.shipment?.calculatedValues) { try { parsedCalc = JSON.parse(data.shipment.calculatedValues); } catch { /* ignore */ } }
    setCalculatedValues(parsedCalc);

    const parsedPkgs = parseShipmentPackages<PackageEntry>(data.shipment?.packages);
    setPackages(parsedPkgs);

    const fallbackTotal = Number(parsedCalc.total) || Number(data.totalAmount) || 0;
    if (Array.isArray(data.lineItems) && data.lineItems.length > 0) {
      setLineItems(
        data.lineItems
          .filter((item) => item.description !== 'Fuel Surcharge' && item.description !== 'Discount')
          .map((item, idx) => {
            const val = Number(item.value);
            return {
              id: item.id || String(idx + 1),
              description: item.description || '',
              value: data.lineItems!.length === 1 && idx === 0 && (!val || val <= 0) ? fallbackTotal : (val || 0),
            };
          })
      );
    } else if (parsedPkgs.length > 0) {
      setLineItems(parsedPkgs.map((pkg, idx) => ({ id: pkg.id || String(idx + 1), description: pkg.packageDescription || '', value: Number(pkg.value) || fallbackTotal })));
    } else {
      setLineItems([{ id: '1', description: '', value: fallbackTotal }]);
    }

    if (data.disclaimer) setDisclaimer(data.disclaimer);
    setNote(data.note || readCachedBranding().invoiceDisclaimer);
  }, [fetchedInvoice]);

  const targetShipmentId = invoiceData?.shipment?.id ?? (routeId && !Number.isNaN(Number(routeId)) ? Number(routeId) : null);
  const urlShipmentId = targetShipmentId || 0;

  const { mutate: saveInvoice, loading: updating } = useApiMutation<Record<string, unknown>, { success?: boolean; error?: string; details?: string }>(
    () => `/api/accounts/invoices/${urlShipmentId}/edit?invID=${invoiceData?.id ?? ''}`,
    {
      method: 'PUT',
      toastError: false,
      onSuccess: async (res) => {
        if (res.success) { toast.success('Invoice updated successfully!'); await refetch(); }
        else toast.error(res.details ? `${res.error || 'Error'}: ${res.details}` : (res.error || 'Failed to update invoice'));
      },
      onError: (err) => toast.error(err.message || 'Failed to update invoice. Please try again.'),
    }
  );

  const lineItemsTotal = lineItems.reduce((sum, item) => sum + parseMoneyText(item.value), 0);
  const fscCharges = Number(invoiceData?.fscCharges) || 0;
  const discount = Number(invoiceData?.discount) || 0;
  const grandTotal = lineItemsTotal + fscCharges - discount;
  const normalizedItems = lineItems.map((item, idx) => ({ id: item.id || String(idx + 1), description: item.description || '', value: parseMoneyText(item.value) }));

  const handleSave = async () => {
    if (!invoiceData) return;
    const payload: Record<string, unknown> = {
      invoiceNumber: invoiceData.invoiceNumber,
      invoiceDate: parseDateInputAsLocalDate(invoiceData.invoiceDate || invoiceData.createdAt).toISOString(),
      totalAmount: grandTotal, fscCharges, discount, lineItems: normalizedItems, disclaimer, note,
      referenceNumber: invoiceData.referenceNumber || '',
    };
    if (targetShipmentId) {
      payload.shipment = {
        id: targetShipmentId, trackingId: invoiceData.shipment?.trackingId || '', destination: invoiceData.shipment?.destination || '',
        dayWeek: invoiceData.shipment?.dayWeek || false, fuelSurcharge: fscCharges, discount, packages,
        calculatedValues: { ...calculatedValues, subtotal: lineItemsTotal, fuelSurcharge: fscCharges, discount, total: grandTotal },
      };
    }
    await saveInvoice(payload);
  };

  const handlePrint = () => {
    if (!invoiceData) return;
    const branding = readCachedBranding();
    const qs = new URLSearchParams({
      invID: String(invoiceData.id),
      data: JSON.stringify({
        ...invoiceData, fscCharges, discount, invoiceDate: invoiceData.invoiceDate || invoiceData.createdAt,
        lineItems: normalizedItems.length > 0 ? normalizedItems : [{ description: 'Service Item', value: 0 }],
        totalAmount: grandTotal, disclaimer, note,
        shipment: {
          ...invoiceData.shipment, fuelSurcharge: fscCharges, discount, referenceNumber: invoiceData.shipment?.referenceNumber || '', packages,
          calculatedValues: { ...calculatedValues, subtotal: lineItemsTotal, fuelSurcharge: fscCharges, discount, total: grandTotal },
        },
      }),
      print: 'true', support_email: branding.supportEmail, support_phone: branding.supportPhone,
      support_address: branding.supportAddress, disclaimer: note || branding.invoiceDisclaimer,
    });
    window.open(`/api/accounts/invoices/${urlShipmentId}/invoice?${qs.toString()}`, '_blank');
  };

  const addLineItem = () => setLineItems((prev) => [...prev, { id: String(prev.length + 1), description: '', value: 0 }]);
  const removeLineItem = (idx: number) => setLineItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  const updateLineItem = (idx: number, field: keyof LineItem, val: string | number) =>
    setLineItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: val } : it)));

  if (!invIdChecked || queryLoading) {
    return <div className="flex items-center justify-center min-h-screen"><Loader2 className="h-8 w-8 animate-spin" /></div>;
  }

  if (!invoiceData) {
    return (
      <div className="container mx-auto p-6 text-center">
        <h1 className="text-2xl font-bold text-red-600">Invoice not found</h1>
        <Button onClick={() => router.back()} className="mt-4"><ArrowLeft className="h-4 w-4 mr-2" />Go Back</Button>
      </div>
    );
  }

  const readonlyMeta: Array<{ id: string; label: string; value: string | number; span: string; type?: string }> = [
    { id: 'date', label: 'Shipment Date', value: formatShortDate(invoiceData.shipment?.shipmentDate || invoiceData.invoiceDate || invoiceData.createdAt), span: 'lg:col-span-2' },
    { id: 'receiptNumber', label: 'Booking ID', value: invoiceData.invoiceNumber || '', span: 'lg:col-span-2' },
    { id: 'trackingNumber', label: 'Tracking', value: invoiceData.shipment?.trackingId || '', span: 'lg:col-span-2' },
  ];
  const trailingMeta: Array<{ id: string; label: string; value: string | number; type?: string }> = [
    { id: 'destination', label: 'Country', value: resolveCountryName(invoiceData.shipment?.destination) },
    { id: 'dayWeek', label: 'Type', value: invoiceData.shipment?.packaging || '' },
    { id: 'pieces', label: 'Pcs', value: packages.reduce((s, p) => s + (p.amount || 1), 0), type: 'number' },
    { id: 'weight', label: 'Wght', value: packages.reduce((s, p) => s + (p.weight || 0), 0), type: 'number' },
  ];

  return (
    <div className="w-full min-h-full p-4 sm:p-6 lg:p-8 xl:p-10 bg-white dark:bg-zinc-900">
      <div className="mb-4 sm:mb-6">
        <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white mb-2">Edit Invoice</h1>
        <p className="text-sm sm:text-base text-gray-600 dark:text-gray-400">Update invoice details</p>
      </div>

      <form onSubmit={(e) => { e.preventDefault(); void handleSave(); }}>
        <Card className="shadow-xl rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 w-full">
          <CardHeader className="p-4 sm:p-6">
            <CardTitle className="text-xl sm:text-2xl font-bold text-center text-gray-800 dark:text-white">Buying Payment Invoice</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6 p-4 sm:p-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-12 gap-2">
              {readonlyMeta.map((f) => (
                <div key={f.id} className={f.span}>
                  <Label htmlFor={f.id} className="font-bold text-sm">{f.label}</Label>
                  <Input id={f.id} value={f.value} readOnly className="mt-1 text-sm bg-gray-50 w-full" />
                </div>
              ))}
              <div className="lg:col-span-2">
                <Label htmlFor="referenceNumber" className="font-bold text-sm">Reference</Label>
                <Input
                  id="referenceNumber"
                  value={invoiceData.shipment?.referenceNumber || invoiceData.referenceNumber || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setInvoiceData({
                      ...invoiceData, referenceNumber: val,
                      shipment: invoiceData.shipment ? { ...invoiceData.shipment, referenceNumber: val } : { id: parseInt(routeId, 10), referenceNumber: val },
                    });
                  }}
                  className="mt-1 text-sm w-full"
                />
              </div>
              {trailingMeta.map((f) => (
                <div key={f.id} className="lg:col-span-1">
                  <Label htmlFor={f.id} className="font-bold text-sm">{f.label}</Label>
                  <Input id={f.id} type={f.type || 'text'} value={f.value} readOnly className="mt-1 text-sm bg-gray-50 w-full" />
                </div>
              ))}
            </div>

            <hr />

            <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
              <div className="md:col-span-6">
                <Label htmlFor="profile" className="font-bold text-sm">Profile</Label>
                <Input id="profile" value={invoiceData.vendor ? 'Vendor' : 'Customer'} readOnly className="mt-1 bg-gray-50 text-sm w-full" />
              </div>
              <div className="md:col-span-3">
                <Label htmlFor="invoiceNumber" className="font-bold text-sm">Invoice #</Label>
                <Input id="invoiceNumber" value={invoiceData.invoiceNumber} readOnly className="mt-1 text-sm bg-gray-50 w-full" />
              </div>
              <div className="md:col-span-3">
                <Label htmlFor="invoiceDate" className="font-bold text-sm">Invoice Date &amp; Time</Label>
                <Input
                  id="invoiceDate"
                  type="datetime-local"
                  value={toDatetimeLocalValue(invoiceData.invoiceDate || invoiceData.createdAt)}
                  onChange={(e) => setInvoiceData({ ...invoiceData, invoiceDate: e.target.value })}
                  className="mt-1 text-sm w-full text-left relative pr-10 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:right-2 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-100"
                />
              </div>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-1" />
                <div className="col-span-8"><Label className="font-bold text-sm mb-1 block">Description</Label></div>
                <div className="col-span-3"><Label className="font-bold text-sm mb-1 block">Value</Label></div>
              </div>
              {lineItems.map((item, index) => (
                <div key={index} className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-1 flex items-center">
                    {index === 0 ? (
                      <Button type="button" onClick={addLineItem} size="sm" className="bg-blue-500 hover:bg-blue-600 text-white w-14 h-10 p-0"><Plus className="w-4 h-4" /></Button>
                    ) : (
                      <Button type="button" variant="outline" size="sm" onClick={() => removeLineItem(index)} className="bg-red-500 hover:bg-red-600 text-white border-red-500 w-14 h-10 p-0"><Trash2 className="w-4 h-4" /></Button>
                    )}
                  </div>
                  <div className="col-span-8">
                    <Input id={`description-${index}`} value={item.description || ''} onChange={(e) => updateLineItem(index, 'description', e.target.value)} className="text-sm w-full h-10" placeholder="Enter your description here." />
                  </div>
                  <div className="col-span-3">
                    <Input
                      id={`value-${index}`}
                      type="text"
                      value={item.value !== undefined && item.value !== null && item.value !== '' ? item.value : '0'}
                      onChange={(e) => { const raw = e.target.value.replace(/,/g, ''); if (raw === '' || /^\d*\.?\d*$/.test(raw)) updateLineItem(index, 'value', raw); }}
                      onBlur={() => updateLineItem(index, 'value', parseMoneyText(item.value))}
                      className="text-sm w-full h-10 text-right"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-2">
              <div className="md:col-span-7">
                <Textarea id="disclaimer" value={disclaimer} onChange={(e) => setDisclaimer(e.target.value)} className="h-[250px] resize-y text-sm w-full" placeholder="Enter your Notes here.." />
              </div>
              <div className="md:col-span-5 flex flex-col justify-between gap-6">
                <div className="grid grid-cols-12 items-center gap-2">
                  <Label htmlFor="fscCharges" className="col-span-5 text-right font-bold text-sm">Fsc</Label>
                  <div className="col-span-7">
                    <Input id="fscCharges" type="text" value={fscCharges ? fscCharges.toLocaleString() : '0'} onChange={(e) => setInvoiceData({ ...invoiceData, fscCharges: parseMoneyText(e.target.value) })} className="text-sm w-full text-right" />
                  </div>
                </div>
                <div className="grid grid-cols-12 items-center gap-2">
                  <Label htmlFor="discount" className="col-span-5 text-right font-bold text-sm">Discount</Label>
                  <div className="col-span-7">
                    <Input id="discount" type="text" value={discount ? discount.toLocaleString() : '0'} onChange={(e) => setInvoiceData({ ...invoiceData, discount: parseMoneyText(e.target.value) })} className="text-sm w-full text-right" />
                  </div>
                </div>
                <div className="grid grid-cols-12 items-center gap-2">
                  <Label htmlFor="total" className="col-span-5 text-right font-bold text-sm">Total</Label>
                  <div className="col-span-7">
                    <Input id="total" type="text" value={grandTotal.toLocaleString()} readOnly className="text-sm w-full text-right font-bold bg-gray-100" />
                  </div>
                </div>
              </div>
            </div>

            <div>
              <Label htmlFor="note" className="font-bold text-sm mb-2 block">Footer/Note</Label>
              <Textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} className="min-h-[100px] resize-y text-sm w-full" placeholder="Enter footer/note text here..." />
            </div>

            <div className="flex justify-end gap-4 pt-4">
              <Button type="button" variant="outline" onClick={() => router.back()}>Cancel</Button>
              <Button type="button" onClick={() => void handleSave()} disabled={updating} className="bg-green-600 hover:bg-green-700 text-white">
                {updating ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Updating...</> : <><Save className="h-4 w-4 mr-2" />Update Invoice</>}
              </Button>
              <Button type="button" onClick={handlePrint} className="bg-blue-600 hover:bg-blue-700 text-white">
                <Printer className="h-4 w-4 mr-2" />Print Invoice
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
