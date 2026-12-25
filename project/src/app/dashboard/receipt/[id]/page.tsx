'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useApiQuery } from '@/hooks';
import { readCachedBranding } from '@/lib/branding';
import { resolveCountryName, resolveStateName } from '@/lib/core/format';
import { printDocumentHtml } from '@/lib/reportPrint';
import { parseShipmentPackages, WAYBILL_PREVIEW_CSS, WAYBILL_PRINT_CSS } from '@/components/dashboard/shipments/WaybillStyles';

interface Package {
  amount?: number; packageDescription?: string; weight?: number; length?: number; width?: number; height?: number;
  weightVol?: number; decValue?: number;
  items?: Array<{ description?: string; qty?: number }>;
}

interface PartyInfo {
  id?: string; CompanyName?: string; PersonName?: string; Address?: string;
  City?: string; State?: string; Country?: string; Zip?: string; Phone?: string; DocumentNumber?: string;
}

interface Shipment {
  id: string; trackingId?: string; recipientName?: string; recipientAddress?: string; destination?: string;
  serviceMode?: string; weight?: number; length?: number; width?: number; height?: number; amount?: number;
  packaging?: string; referenceNumber?: string; weightVol?: number; decValue?: number;
  packages?: string | Package[]; totalWeight?: number; totalWeightVol?: number; totalPackages?: number; calculatedValues?: unknown;
}

interface Invoice {
  id: string; invoiceNumber: string; invoiceDate?: string; totalAmount?: number; weight?: number;
  lineItems?: Array<{ description?: string; name?: string; value?: number }>;
  shipment?: Shipment; customer?: PartyInfo; recipient?: PartyInfo | null;
}

interface OrgInfo { name?: string; slug?: string; logoUrl?: string; website?: string }

function safeFormatDate(dateVal: unknown, pattern: string): string {
  try {
    const d = dateVal ? new Date(String(dateVal)) : new Date();
    return Number.isNaN(d.getTime()) ? format(new Date(), pattern) : format(d, pattern);
  } catch {
    return format(new Date(), pattern);
  }
}

function resolveIncoterm(rawCv: unknown): string {
  try {
    const parsed = typeof rawCv === 'string' ? JSON.parse(rawCv) : rawCv;
    const val = (parsed as { incoterm?: string } | null)?.incoterm;
    return typeof val === 'string' && val.trim() ? val.trim().toUpperCase() : 'DDU';
  } catch {
    return 'DDU';
  }
}

function buildTerms(orgName: string): Array<{ title: string; body: string; bullets?: string[] }> {
  return [
    {
      title: '1. Customs Clearance and Regulatory Compliance:',
      body: `${orgName} may perform any of the following activities on Shipper’s or Consignee’s behalf in order to provide services: (1) complete any documents, amend product or service codes and advance any duties, taxes or other regulatory charges required under applicable laws and regulations (“Customs Duties”), (2) act as Shipper’s or Consignee´s true and lawful agent or designate a customs broker to perform export control and customs clearance and (3) redirect the Shipment to Consignee’s customs broker or other address upon request by any person who ${orgName} believes in its reasonable opinion to be authorized. Shipper or Consignee will provide any extra authorization required by applicable law for ${orgName} to clear a Shipment.`,
    },
    {
      title: '2. Unacceptable Shipments:',
      body: 'A Shipment is deemed unacceptable if:',
      bullets: [
        'it contains complete firearms, ammunition, explosives, explosive devices or test pieces, air guns, replica or imitation firearms; counterfeit goods; cash; bullion (of any precious metal); live animals, prohibited animal parts or remains, such as ivory; human remains or ashes; loose precious or semi-precious stones; cannabis or its derivatives; or illegal goods, such as narcotics or other illegal drugs,',
        'it is classified as hazardous material, dangerous goods, prohibited or restricted articles under ADR (European Road Transport Regulation on dangerous goods) or by IATA (International Air Transport Association), ICAO (International Civil Aviation Organization), or other relevant organization (“Dangerous Goods”),',
        `it contains any other item which ${orgName} cannot carry safely or legally,`,
        'the address is incorrect or not properly marked or its packaging is defective or inadequate to ensure safe transportation with ordinary care in handling,',
        'Shipper, Consignee or any other party with a direct or indirect interest in the Shipment is listed on any applicable sanctions lists as a denied or restricted party.',
      ],
    },
    {
      title: '3. Deliveries and Undeliverables:',
      body: `Shipments cannot be delivered to PO boxes or postal codes. Shipments are delivered to the Consignee’s address given by Shipper but not necessarily to the named Consignee personally. Shipments to addresses with a central receiving area will be delivered to that area. ${orgName} may notify Consignee of an upcoming delivery or a missed delivery. Consignee may be offered alternative delivery options such as delivery on another day, no signature required, redirection or collection at a ${orgName} Service Point. If the Shipment is deemed to be unacceptable as described in Section 2, it has been undervalued for customs purposes, Consignee cannot be reasonably identified or located, or Consignee refuses delivery or to pay Customs Duties or other Shipment charges, ${orgName} shall use reasonable efforts to return the Shipment to Shipper. This shall be at Shipper’s cost. If it is not possible to return the Shipment, it may be released, abandoned, disposed of or sold without incurring any liability whatsoever to Shipper or anyone else. ${orgName} shall have the right to destroy any Shipment if ${orgName} is prevented by any law or law enforcement agency from returning it in whole or in part to Shipper, as well as any Shipment of Dangerous Goods.`,
    },
    {
      title: '4. Inspection:',
      body: `${orgName} has the right to open and inspect a Shipment without notice for safety, security, customs or other regulatory reasons.`,
    },
    {
      title: '5. Shipment Charges, Duties and Fees:',
      body: `${orgName}’s Shipment charges are calculated according to the higher of actual or volumetric weight per piece and any piece may be re-weighed and re-measured by ${orgName} to confirm this calculation. Payment of Customs Duties and other charges due as indicated on ${orgName}’s website in the receiving country may be requested from Consignee prior to delivery. This includes a fee if ${orgName} uses its credit with the Customs Authorities or pays any Customs Duties on Consignee’s behalf. Shipper shall pay or reimburse ${orgName} for all Customs Duties and other charges due for services provided by ${orgName} or incurred by ${orgName} on Shipper’s or Consignee’s behalf if Consignee has failed to pay.`,
    },
    {
      title: `6. ${orgName}’s Liability:`,
      body: `${orgName}’s liability in respect of any one Shipment transported by air (including ancillary road transport or stops en route) is limited by the Montreal Convention or the Warsaw Convention as applicable, or in the absence of such Convention, to the lower of (i) the current market or declared value, or (ii) 22 Special Drawing Rights per kilogram (approximately $US 30.00 per kilogram). Such limits shall also apply to all other forms of transportation, except where Shipments are carried only by road, when the limits below apply. For cross border Shipments transported by road, ${orgName}’s liability is or shall be deemed to be limited by the Convention for the International Carriage of Goods by Road (CMR) to the lower of (i) current market value or declared value, or (ii) 8.33 Special Drawing Rights per kilogram (approximately $US 11.00 per kilogram). Such limits will also apply to national road transportation in the absence of any mandatory or lower liability limits in the applicable national transport law. If Shipper regards these limits as insufficient it must make a special declaration of value and request insurance as described in Section 8 or make its own insurance arrangements. ${orgName}’s liability is strictly limited to direct loss and damage to a Shipment only and to the per kilogram limits in this Section 6. All other types of loss or damage are excluded (including but not limited to lost profits, income, interest, future business), whether such loss or damage is special or indirect, and even if the risk of such loss or damage was brought to ${orgName}’s attention. ${orgName} will make every reasonable effort to deliver the Shipment according to ${orgName}’s regular delivery schedules, but these schedules are not binding and do not form part of the contract. ${orgName} is not liable for any damages or loss caused by delay, but for certain Shipments, Shipper may be able to claim limited delay compensation under the Money Back Guarantee terms and conditions, which are available on the ${orgName} website or from ${orgName} Customer Service.`,
    },
    {
      title: '7. Claims:',
      body: `All claims must be submitted in writing to ${orgName} within thirty (30) days from the date that ${orgName} accepted the Shipment, failing which ${orgName} shall have no liability whatsoever. Claims are limited to one claim per Shipment, settlement of which will be full and final settlement for all loss or damage in connection therewith.`,
    },
    {
      title: '8. Shipment Insurance:',
      body: `${orgName} may be able to arrange insurance for loss of or damage to the Shipment, covering the full value of the goods, provided that Shipper so instructs ${orgName} in writing, including by completing the insurance section of the waybill or using ${orgName}’s automated systems and pays the applicable premium. Shipment insurance does not cover indirect loss or damage, or loss or damage caused by delays.`,
    },
    {
      title: `9. Circumstances Beyond ${orgName}’s Control:`,
      body: `${orgName} is not liable for any loss or damage arising out of circumstances beyond ${orgName}’s control. These include but are not limited to electrical or magnetic damage to, or erasure of, electronic or photographic images, data or recordings; any defect or characteristic related to the nature of the Shipment, even if known to ${orgName}; any act or omission by a person not employed or contracted by ${orgName} - e.g. Shipper, Consignee, third party, customs or other government official; third party cyber-attacks or other information security related threats; “Force Majeure” - e.g. earthquake, cyclone, storm, flood, fog, war, plane crash, embargo, riot, epidemic, pandemic, civil commotion, or industrial action.`,
    },
    {
      title: '10. Shipper’s Representations, Warranties and Indemnities:',
      body: `Shipper shall indemnify and hold ${orgName} and its directors, officers, employees and agents harmless from and against all and any liabilities, losses and damages arising out of Shipper’s failure to comply with the following warranties and representations:`,
      bullets: [
        'the Shipment is acceptable for transport under Section 2 above,',
        `the Shipment was prepared in secure premises by reliable persons and was protected against unauthorized interference during preparation, storage and any transportation to ${orgName},`,
        'Shipper has complied with applicable export control, sanctions, customs laws and regulations or other applicable regulatory requirements and restrictions related to the import, export, transit or transfer of goods,',
        `Shipper has declared to ${orgName} any controlled dual-use or military goods subject to government authorizations contained in the Shipment,`,
        `Shipper has provided all information, permits, licenses or other government authorizations and documents, as required by applicable law or upon request from ${orgName}, and all information, permits, licenses or other government authorizations and documents provided by Shipper or its representatives are true, complete and accurate, including the value and description of the goods and Shipper and Consignee information,`,
        `when providing personal data to ${orgName}, Shipper has complied with its legal obligations to process and share this data, including informing the affected individuals that personal data, including Consignee’s email address and mobile phone number, is required for transport, customs clearance and delivery.`,
      ],
    },
    { title: '11. Routing:', body: 'Shipper agrees to all routing and diversion, including the possibility that the Shipment may be carried via intermediate stopping places.' },
    { title: '12. Governing Law:', body: 'Any dispute arising under or in any way connected with these Terms and Conditions shall be subject to the non-exclusive jurisdiction of the courts of, and governed by the law of the country of origin of the Shipment and Shipper irrevocably submits to such jurisdiction, unless contrary to applicable law.' },
    { title: '13. Severability:', body: 'The invalidity or unenforceability of any provision shall not affect any other part of these Terms and Conditions.' },
  ];
}

export default function ReceiptPage() {
  const params = useParams();
  const id = typeof params.id === 'string' ? params.id : (Array.isArray(params.id) ? params.id[0] : '');

  const [branding, setBranding] = useState({
    supportAddress: 'Office 1208, 12th Floor, Al Hafeez Heights, Galib Road, Lahore 54660, PK',
    supportPhone: '+92 33 9898 4321',
    supportEmail: 'support@psswwe.com',
  });

  useEffect(() => {
    const cached = readCachedBranding();
    setBranding({ supportAddress: cached.supportAddress, supportPhone: cached.supportPhone, supportEmail: cached.supportEmail });
  }, []);

  const { data: org } = useApiQuery<OrgInfo | null, { success?: boolean; organization?: OrgInfo }>(
    '/api/org/current', undefined, { initialData: null, select: (d) => (d.success ? d.organization ?? null : null) }
  );
  const { data: invoice, loading, error } = useApiQuery<Invoice | null, { invoice?: Invoice }>(
    id ? `/api/accounts/invoices/${id}` : null, undefined, { initialData: null, select: (d) => d.invoice ?? null }
  );

  const handlePrint = (copy: 'sender' | 'vendor' = 'sender') => {
    if (!invoice) { alert('Invoice data not available'); return; }
    if (org?.slug === 'pss-demo') {
      toast.warning('Receipts carry a Demo Watermark in Demo Mode. Start a 14-Day Free Trial for unwatermarked commercial receipts!');
    }
    const container = document.querySelector('.waybill-container');
    if (!container) { alert('Waybill content not found'); return; }

    const clone = container.cloneNode(true) as HTMLElement;
    if (copy === 'vendor') {
      clone.querySelector('[data-sender-phone]')?.remove();
      const footerStrip = clone.querySelector('[data-copy-label]') || clone.querySelector('.footer-strip');
      if (footerStrip) footerStrip.textContent = 'VENDOR COPY';
    }
    printDocumentHtml(`Waybill ${invoice.invoiceNumber}`, WAYBILL_PRINT_CSS, `<div class="waybill-container" style="position:relative">${clone.innerHTML}</div>`);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-blue-600 mx-auto" />
          <p className="mt-4 text-gray-600">Loading waybill...</p>
        </div>
      </div>
    );
  }

  if (!id || error || !invoice) {
    return (
      <div className="flex items-center justify-center min-h-screen text-center">
        <div>
          <h1 className="text-2xl font-bold text-red-600 mb-4">Error</h1>
          <p className="text-gray-600 mb-4">{!id ? 'Missing invoice id' : (error || 'Invoice not found')}</p>
          <Link href="/dashboard"><Button><ArrowLeft className="mr-2 h-4 w-4" />Back to Dashboard</Button></Link>
        </div>
      </div>
    );
  }

  const shipment = invoice.shipment;
  const c = invoice.customer;
  const r = invoice.recipient;
  const senderCompany = c?.CompanyName || c?.PersonName || 'N/A';
  const senderState = c?.Country && c?.State ? resolveStateName(String(c.State), c.Country) : (c?.State || '');
  const senderCountry = c?.Country ? resolveCountryName(c.Country) : '';

  const recipientName = r?.PersonName || shipment?.recipientName || 'N/A';
  const recipientCompany = r?.CompanyName || r?.PersonName || shipment?.recipientName || 'N/A';
  const recipientAddress = (r?.Address || shipment?.recipientAddress || '').trim();
  const recipientState = r?.Country && r?.State ? resolveStateName(String(r.State), r.Country) : (r?.State ?? '');
  const recipientCountry = r?.Country ? resolveCountryName(r.Country) : (shipment?.destination ? resolveCountryName(shipment.destination) : '');

  const parsedPackages = parseShipmentPackages<Package>(shipment?.packages);
  let totalPieces = 0, totalWeight = 0, totalWeightVol = 0, totalDecValue = 0, maxL = 0, maxW = 0, maxH = 0;
  const pkgDescs: string[] = [];

  if (parsedPackages.length > 0) {
    totalPieces = parsedPackages.length;
    for (const pkg of parsedPackages) {
      totalWeight += Number(pkg.weight) || 0;
      totalWeightVol += Number(pkg.weightVol) || 0;
      totalDecValue += Number(pkg.decValue) || 0;
      maxL = Math.max(maxL, Number(pkg.length) || 0);
      maxW = Math.max(maxW, Number(pkg.width) || 0);
      maxH = Math.max(maxH, Number(pkg.height) || 0);
      if (Array.isArray(pkg.items) && pkg.items.length > 0) {
        for (const it of pkg.items) if (it.description?.trim()) pkgDescs.push(`${Number(it.qty) || 1} ${it.description.trim()}`);
      } else if (pkg.packageDescription) {
        pkgDescs.push(`${Number(pkg.amount) || 1} ${pkg.packageDescription.trim()}`);
      }
    }
    if (!maxL && !maxW && !maxH) { maxL = Number(shipment?.length) || 0; maxW = Number(shipment?.width) || 0; maxH = Number(shipment?.height) || 0; }
  } else {
    totalPieces = Number(shipment?.totalPackages || shipment?.amount) || 1;
    totalWeight = Number(shipment?.totalWeight ?? shipment?.weight ?? invoice.weight) || 0;
    totalWeightVol = Number(shipment?.totalWeightVol ?? shipment?.weightVol) || 0;
    totalDecValue = Number(shipment?.decValue) || 0;
    maxL = Number(shipment?.length) || 0; maxW = Number(shipment?.width) || 0; maxH = Number(shipment?.height) || 0;
  }

  const chargedWeight = Math.max(totalWeight, totalWeightVol);
  const dimensions = maxL || maxW || maxH ? `${maxL.toFixed(2)} x ${maxW.toFixed(2)} x ${maxH.toFixed(2)}` : '0.00 x 0.00 x 0.00';
  const lineItems = Array.isArray(invoice.lineItems) && invoice.lineItems.length > 0 ? invoice.lineItems : [{ description: 'Shipping Service', value: Number(invoice.totalAmount) || 0 }];
  const pkgType = (shipment?.packaging || '').toLowerCase();
  const packagingLabel = pkgType.includes('document') || pkgType === 'doc' ? 'DOC' : pkgType.includes('wpx') ? 'WPX' : '';
  const contentsDescription = pkgDescs.length > 0 ? pkgDescs.join(', ') : (lineItems.map((it) => it.description || it.name || '').filter(Boolean).join(', ') || 'Shipping Service');
  const declaredValue = totalDecValue > 0 ? totalDecValue : (Number(shipment?.decValue) || 0);
  const orgName = org?.name || 'PSS Worldwide Express';
  const websiteHref = org?.website ? (org.website.startsWith('http') ? org.website : `https://${org.website}`) : 'https://psswwe.com';
  const termsClauses = buildTerms(orgName);

  return (
    <div className="w-full p-4 sm:p-6 bg-gray-50 dark:bg-gray-900 min-h-full">
      <style>{WAYBILL_PREVIEW_CSS}</style>
      <div className="waybill-wrapper">
        <div className="waybill-container" style={{ position: 'relative' }}>
          {org?.slug === 'pss-demo' && (
            <div className="demo-watermark-overlay" style={{ position: 'absolute', top: '32%', left: '5%', width: '90%', transform: 'rotate(-25deg)', fontSize: '26px', fontWeight: '900', color: 'rgba(220, 38, 38, 0.35)', border: '4px dashed rgba(220, 38, 38, 0.45)', padding: '10px 16px', textAlign: 'center', textTransform: 'uppercase', letterSpacing: '2px', pointerEvents: 'none', zIndex: 100, fontFamily: 'Arial, Helvetica, sans-serif', backgroundColor: 'rgba(254, 242, 242, 0.25)' }}>
              DEMO MODE — NOT VALID FOR COMMERCIAL USE
            </div>
          )}

          <div className="header-area" style={{ position: 'relative' }}>
            <div className="logo" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '48px', width: '120px', overflow: 'hidden' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={org?.logoUrl || '/logo_final.png'} alt={`${org?.name || 'PSS'} Logo`} style={{ maxHeight: '100%', maxWidth: '100%', objectFit: 'contain' }} />
            </div>
            <div style={{ flex: 1, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
              <a href={websiteHref} target="_blank" rel="noopener noreferrer" style={{ fontSize: '14px', fontWeight: 600, color: '#111' }}>{org?.website || 'psswwe.com'}</a>
            </div>
            {packagingLabel && (
              <div className="packaging-label" style={{ background: 'black', color: 'white', fontSize: '32px', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center', marginLeft: 'auto' }}>
                {packagingLabel}
              </div>
            )}
          </div>

          <div className="main-grid">
            <div className="col-1">
              <div className="shipper-container border-bottom">
                <div className="section-header section-header-shipper-adjust" style={{ borderRight: '3px solid white', boxSizing: 'border-box' }}>SHIPPER</div>
                <div className="address-details">
                  <div className="address-block"><strong>{senderCompany.toUpperCase()}</strong><br />{(c?.Address || '').trim()}</div>
                  <div className="address-block">{c?.City || ''}{senderState && `, ${senderState}`}{c?.Zip && `, ${c.Zip}`}{senderCountry && <><br />{senderCountry}</>}</div>
                  <div>Attn: {c?.PersonName || 'N/A'}<br /><span data-sender-phone>{c?.Phone || 'N/A'}<br /></span><br />CNIC/NTN: {c?.DocumentNumber || 'N/A'}</div>
                </div>
              </div>
              <div className="auth-section">
                <div className="section-header">SENDER&apos;S AUTHORIZATION &amp; SIGNATURE</div>
                <div className="terms-text">
                  The shipper declares that this shipment contains no money, explosives, weapons, jewelry, narcotics, or other prohibited items. Any customs duties, taxes, penalties, or charges arising from detention or seizure shall be borne by the shipper/consignee.
                  <br /><br />
                  {orgName}&apos;s liability is limited to USD 0.00–100.00 as per company appraisal and criteria. {orgName} is not responsible for loss, breakage, or damage to the shipment. The shipper authorizes visual inspection of the shipment by {orgName} or its agents.
                </div>
                <div className="signature-line"><span>SENDER&apos;S SIGNATURE</span></div>
                <div className="timestamp">DATE: {safeFormatDate(invoice.invoiceDate, 'dd MMM yy HH:mm:ss')}</div>
              </div>
              <div className="pod-section" />
            </div>

            <div className="col-2">
              <div className="shipper-container border-bottom">
                <div className="section-header">CONSIGNEE</div>
                <div className="address-details">
                  <div className="address-block"><strong>{recipientCompany.toUpperCase()}</strong><br />{recipientAddress}</div>
                  <div className="address-block">{r?.City ?? ''}{recipientState && `, ${recipientState}`}{r?.Zip && `, ${r.Zip}`}{recipientCountry && <><br />{recipientCountry}</>}</div>
                  <div>Attn.: {recipientName}<br />{r?.Phone || 'N/A'}<br /><br />EORI/VAT</div>
                </div>
              </div>
              <div className="dap-section">
                <div className="dap-box">** {resolveIncoterm(shipment?.calculatedValues)} **</div>
                <div className="currency-box">
                  <div className="declared-label" style={{ lineHeight: '1.2' }}>DECLARED VALUE FOR</div>
                  <div className="declared-label" style={{ lineHeight: '1.2' }}>CUSTOMS AND CURRENCY</div>
                  <div className="declared-value" style={{ lineHeight: '1.2' }}><strong>{declaredValue.toFixed(2)} USD.</strong></div>
                </div>
              </div>
              <div className="col-2-bottom-box">
                <div className="barcode-bottom barcode-bottom-padding" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: '100%' }}>
                  <div className="barcode" style={{ height: '50px', width: '150px' }} />
                  <div className="barcode-number" style={{ fontWeight: 'bold', fontSize: '18px' }}>{invoice.invoiceNumber}</div>
                </div>
                <div className="separator-small-margin" style={{ borderTop: '1px solid black', width: '100%' }} />
                <div className="urdu-block" style={{ fontSize: '11px', lineHeight: '1.5' }}>
                  <div><strong>انشورنس نوٹس:</strong> بھیجنے والے کی طرف سے انشورنس لازمی ہے۔ اگر اعلان نہیں کیا گیا تو، بھیجنے والا مکمل خطرہ قبول کرتا ہے اور بیان کردہ ذمہ داری کی حد کو تسلیم کرتا ہے۔</div>
                </div>
              </div>
            </div>

            <div className="col-3">
              <div className="section-header text-center" style={{ borderLeft: '2px solid white', boxSizing: 'border-box' }}>CUSTOMER REFERENCE</div>
              <div className="ref-box">{shipment?.referenceNumber || orgName}</div>
              <div className="service-section">
                <div className="section-header">SERVICE MODE</div>
                <div className="bold service-type-line" style={{ borderBottom: '1px solid black' }}>{shipment?.serviceMode || shipment?.packaging || 'Standard'}</div>
                <div className="address-block" style={{ fontSize: '9px' }}><strong>IMPORTANT:</strong> ATTACH ORIGINAL THREE COPIES OF INVOICES, CNIC AND UNDERTAKING WITH PACKAGE FOR CUSTOM PURPOSE</div>
              </div>
              <div>
                <div className="section-header" style={{ borderTop: '1px solid black' }}>FULL DESCRIPTION OF CONTENTS</div>
                <div className="description-row" style={{ borderBottom: '1px solid #eee' }}><strong>{contentsDescription.toUpperCase()}</strong></div>
              </div>
              <div>
                <div className="section-header" style={{ borderTop: '1px solid black' }}>SPECIAL INSTRUCTIONS</div>
                <div className="instructions-row">N/A</div>
              </div>
              <div className="size-section">
                <div className="section-header">SIZE &amp; WEIGHT</div>
                <div className="size-section-inner">
                  <div className="size-row-primary" style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid black' }}><span>NO. OF PIECES</span><strong>{totalPieces}</strong></div>
                  <div className="size-row-secondary" style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid black' }}><span>WEIGHT</span><strong>{totalWeight.toFixed(3)} KGS</strong></div>
                  <div className="dimensions-label">DIMENSIONS IN CM <span style={{ float: 'right' }}>LxWxH</span></div>
                  <div className="dimensions-value" style={{ textAlign: 'center' }}>{dimensions}</div>
                  <div className="charged-weight-block">
                    <div className="charged-weight-label">VOLUMETRIC / CHARGED WEIGHT</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold' }}><span>{chargedWeight.toFixed(2)}</span><span>KGS</span></div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="footer-strip" data-copy-label>SENDER COPY</div>

          <div className="terms-conditions-wrapper" style={{ marginTop: '1px', paddingTop: '2px', borderTop: '1.5px solid black', fontFamily: 'Arial, Helvetica, sans-serif' }}>
            <div className="terms-title" style={{ textAlign: 'center', fontWeight: 'bold', fontSize: '9.5px', textTransform: 'uppercase', marginBottom: '3px', letterSpacing: '0.4px' }}>
              Terms and Conditions of Transportation
            </div>
            <div className="terms-body" style={{ fontSize: '7.2px', lineHeight: '1.25', color: '#000' }}>
              <div className="terms-notice" style={{ marginBottom: '4px', textAlign: 'justify' }}>
                <strong>IMPORTANT NOTICE:</strong> When ordering {orgName}’s services you, as “Shipper”, are agreeing, on your behalf and on behalf of the consignee of the Shipment (“Consignee”) and anyone else with an interest in the Shipment that these Terms and Conditions shall apply. “Shipment” means all documents or parcels that travel under one waybill and which may be carried by any means {orgName} chooses, including air, road or any other carrier. A “waybill” shall include any Shipment identifier or document produced by {orgName} or Shipper automated systems such as a label, barcode, waybill or consignment note as well as any electronic version thereof. Every Shipment is transported on a limited liability basis as provided herein. If Shipper requires greater protection, then insurance may be arranged at an additional cost. “{orgName}” means any member of the {orgName} Network.
              </div>
              <div className="terms-columns" style={{ columnCount: 2, columnGap: '12px', textAlign: 'justify' }}>
                {termsClauses.map((clause, idx) => (
                  <div key={idx} className={idx < 2 ? 'terms-section' : undefined} style={{ marginBottom: '3px' }}>
                    <strong>{clause.title}</strong> {clause.body}
                    {clause.bullets && (
                      <ul style={{ margin: '1px 0 1px 8px', paddingLeft: '8px', listStyleType: 'disc' }}>
                        {clause.bullets.map((b, bi) => <li key={bi}>{b}</li>)}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="support-info-footer" style={{ marginTop: '4px', paddingTop: '2px', borderTop: '1px solid #000', textAlign: 'center', fontSize: '7.5px', fontWeight: 'bold', color: '#000', fontFamily: 'Arial, Helvetica, sans-serif', letterSpacing: '0.2px' }}>
            {branding.supportAddress} | {branding.supportPhone} | {branding.supportEmail}
          </div>
        </div>
      </div>

      <div className="waybill-print-btns">
        <Link href="/dashboard/shipments"><Button variant="outline" className="waybill-cancel-btn"><ArrowLeft className="mr-2 h-4 w-4" />Cancel</Button></Link>
        <button className="waybill-print-btn vendor" onClick={() => handlePrint('vendor')}>Print Vendor Copy</button>
        <button className="waybill-print-btn" onClick={() => handlePrint('sender')}>Print Waybill</button>
      </div>
    </div>
  );
}
