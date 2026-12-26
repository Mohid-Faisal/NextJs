import { matchHsCode, type HsCodeItem } from "@/lib/matchHsCode";
import { toDatetimeLocalValue } from "@/lib/noteFormats";

export interface Party {
  id: number; Company: string; PersonName?: string; Email?: string; Phone?: string;
  Address: string; Country: string; State: string; City: string; Zip: string;
}
export interface PackageItem { id: string; description: string; hsCode?: string; qty: number; unitValue: number }
export type WeightUnit = "kg" | "lbs";
export type DimUnit = "cm" | "in" | "ft" | "m";
export interface Package {
  id: string; amount: number; itemQty?: number; packageDescription: string;
  weight: number; length: number; width: number; height: number; weightVol: number; cbm?: number;
  fixedCharge: number; unitValue?: number; decValue: number; vendorWeight: number; remarks: string;
  hsCode?: string; items?: PackageItem[];
}
export interface SelectOption { id: string; name: string; code?: string }
export interface VendorServiceRecord { vendor?: string; service?: string }
export interface CalculatedValues { subtotal: number; total: number; vendorPrice: number }

export interface ShipmentFormState {
  shipmentDate: string; trackingId: string; referenceNumber: string; invoiceNumber: string;
  agency: string; office: string; senderName: string; senderAddress: string;
  recipientName: string; recipientAddress: string; deliveryStatus: string; shippingMode: string;
  incoterm: string; packaging: string; vendor: string; serviceMode: string;
  amount: number; packageDescription: string; weight: number; length: number; width: number; height: number;
  weightVol: number; fixedCharge: number | string; decValue: number; price: string; discount: string;
  fuelSurcharge: string; insurance: string; customs: string; tax: string; declaredValue: string;
  reissue: string; profitPercentage: string; cos: string; cosPending: boolean; vendorPrice?: string;
  manualRate: boolean; paymentOption: string;
}

export const DIM_TO_CM: Record<DimUnit, number> = { cm: 1, in: 2.54, ft: 30.48, m: 100 };
export const KG_TO_LBS = 2.20462;

export const DECLARED_CURRENCIES = [
  { code: "USD", symbol: "$" }, { code: "PKR", symbol: "Rs" }, { code: "EUR", symbol: "€" },
  { code: "GBP", symbol: "£" }, { code: "AED", symbol: "AED " },
];

export const DEFAULT_SHIPPING_MODES: SelectOption[] = [
  ["sm-courier", "Courier / Express"], ["sm-air", "Air Freight"], ["sm-sea-fcl", "Sea Freight FCL"],
  ["sm-sea-lcl", "Sea Freight LCL"], ["sm-road", "Road Freight"], ["sm-rail", "Rail Freight"],
  ["sm-customs", "Customs Clearance"], ["sm-warehousing", "Warehousing"],
  ["sm-d2d", "Door-to-Door Logistics"], ["sm-ecom", "E-commerce Fulfilment"],
].map(([id, name]) => ({ id, name }));

export const INCOTERM_OPTIONS: SelectOption[] = [
  "EXW", "FCA", "CPT", "CIP", "DAP", "DPU", "DDU", "DDP", "FAS", "FOB", "CFR", "CIF",
].map((id) => ({ id, name: id }));

export const PAYMENT_OPTIONS: SelectOption[] = [
  "Manual", "Cash", "Card", "Bank Transfer", "Cheque", "Online / Wallet",
].map((id) => ({ id, name: id }));

export const WIZARD_STEPS = [
  { id: 1 as const, label: "Origin & Destination" },
  { id: 2 as const, label: "Package Details" },
  { id: 3 as const, label: "Service Selection" },
  { id: 4 as const, label: "Review & Confirm" },
];

export interface RateFieldConfig {
  name: keyof ShipmentFormState; label: string; suffix?: string; readOnly?: boolean;
  manualOnly?: boolean; type?: string; step?: string; placeholder?: string;
}

export const RATE_FIELDS: RateFieldConfig[] = [
  { name: "price", label: "Price kg" },
  { name: "discount", label: "Discount %" },
  { name: "fuelSurcharge", label: "Fuel surcharge" },
  { name: "insurance", label: "Shipping Insurance %" },
  { name: "customs", label: "Customs Duties %" },
  { name: "tax", label: "Tax %" },
  { name: "declaredValue", label: "Declared value %" },
  { name: "reissue", label: "Reissue" },
  { name: "fixedCharge", label: "Fixed charge", suffix: "(Auto)", readOnly: true },
  { name: "profitPercentage", label: "Profit %", placeholder: "0" },
  { name: "cos", label: "CoS (Cost of Service)", manualOnly: true, type: "number", step: "0.01", placeholder: "0" },
];

export const createEmptyPackage = (id = "1"): Package => ({
  id, amount: 1, packageDescription: "", weight: 0, length: 0, width: 0, height: 0,
  weightVol: 0, fixedCharge: 0, decValue: 0, vendorWeight: 0, remarks: "",
});

export const createDefaultForm = (): ShipmentFormState => ({
  shipmentDate: toDatetimeLocalValue(new Date()), trackingId: "", referenceNumber: "", invoiceNumber: "",
  agency: "PSS", office: "LHE", senderName: "", senderAddress: "", recipientName: "", recipientAddress: "",
  deliveryStatus: "", shippingMode: "Courier / Express", incoterm: "DDP", packaging: "", vendor: "", serviceMode: "",
  amount: 1, packageDescription: "", weight: 0, length: 0, width: 0, height: 0, weightVol: 0, fixedCharge: 0, decValue: 0,
  price: "0", discount: "0", fuelSurcharge: "0", insurance: "0", customs: "0", tax: "0", declaredValue: "0",
  reissue: "0", profitPercentage: "0", cos: "0", cosPending: false, manualRate: true, paymentOption: "Manual",
});

export function computeBoxMetrics(pkg: Package, wUnit: WeightUnit, dUnit: DimUnit) {
  const f = DIM_TO_CM[dUnit];
  const lCm = (pkg.length || 0) * f, wCm = (pkg.width || 0) * f, hCm = (pkg.height || 0) * f;
  const pcs = Math.max(1, pkg.amount || 1);
  const rawVolKg = lCm > 0 && wCm > 0 && hCm > 0 ? (lCm * wCm * hCm) / 5000 : 0;
  const weightVolKg = rawVolKg > 0 ? Math.ceil(rawVolKg * 2) / 2 : 0;
  const cbm = lCm > 0 && wCm > 0 && hCm > 0 ? (lCm * wCm * hCm * pcs) / 1_000_000 : 0;
  const physicalKg = wUnit === "lbs" ? (pkg.weight || 0) / KG_TO_LBS : (pkg.weight || 0);
  const chargeableKg = Math.max(physicalKg, weightVolKg);
  return {
    weightVolKg, cbm, physicalKg, chargeableKg,
    displayWeightVol: wUnit === "lbs" ? weightVolKg * KG_TO_LBS : weightVolKg,
    displayChargeable: wUnit === "lbs" ? chargeableKg * KG_TO_LBS : chargeableKg,
  };
}

export function computePackageTotals(packages: Package[], wUnit: WeightUnit, dUnit: DimUnit) {
  return packages.reduce(
    (acc, pkg) => {
      const m = computeBoxMetrics(pkg, wUnit, dUnit);
      return {
        amount: acc.amount + pkg.amount, weight: acc.weight + m.chargeableKg, weightVol: acc.weightVol + m.weightVolKg,
        cbm: acc.cbm + m.cbm, physicalWeight: acc.physicalWeight + m.physicalKg,
        displayPhysicalWeight: acc.displayPhysicalWeight + (pkg.weight || 0),
        displayWeightVol: acc.displayWeightVol + m.displayWeightVol,
        displayChargeableWeight: acc.displayChargeableWeight + m.displayChargeable,
        fixedCharge: acc.fixedCharge + pkg.fixedCharge, decValue: acc.decValue + pkg.decValue,
      };
    },
    { amount: 0, weight: 0, weightVol: 0, cbm: 0, physicalWeight: 0, displayPhysicalWeight: 0, displayWeightVol: 0, displayChargeableWeight: 0, fixedCharge: 0, decValue: 0 }
  );
}

export function normalizePackagesForSubmit(packages: Package[], wUnit: WeightUnit, dUnit: DimUnit, hsCodesList: HsCodeItem[]) {
  const f = DIM_TO_CM[dUnit];
  return packages.map((pkg) => {
    const m = computeBoxMetrics(pkg, wUnit, dUnit);
    return {
      ...pkg,
      length: Number(((pkg.length || 0) * f).toFixed(2)),
      width: Number(((pkg.width || 0) * f).toFixed(2)),
      height: Number(((pkg.height || 0) * f).toFixed(2)),
      weightVol: m.weightVolKg,
      cbm: Number(m.cbm.toFixed(4)),
      hsCode: pkg.hsCode || matchHsCode(pkg.packageDescription, hsCodesList) || "",
    };
  });
}

export function extractUniqueServices(records: VendorServiceRecord[], vendorName?: string): SelectOption[] {
  const norm = vendorName?.trim().toLowerCase();
  const list = norm ? records.filter((r) => (r.vendor?.trim().toLowerCase() ?? "") === norm) : records;
  const unique = new Map<string, SelectOption>();
  for (const r of list) {
    if (r.service && !unique.has(r.service)) unique.set(r.service, { id: r.service, name: r.service });
  }
  return Array.from(unique.values());
}

export function parseJsonField<T>(raw: unknown, fallback: T): T {
  if (!raw) return fallback;
  if (typeof raw !== "string") return raw as T;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

export interface PartyRowLike {
  id: number; CompanyName?: string | null; PersonName?: string | null; Email?: string | null; Phone?: string | null;
  Address?: string | null; Country?: string | null; State?: string | null; City?: string | null; Zip?: string | null;
}

export function toPartyFromRow(row: PartyRowLike | null | undefined, fallbackName: string, fallbackAddr: string, fallbackCountry = ""): Party | null {
  if (row?.id) {
    return {
      id: row.id, Company: row.CompanyName || row.PersonName || fallbackName, PersonName: row.PersonName || undefined,
      Email: row.Email || "", Phone: row.Phone || "", Address: row.Address || fallbackAddr || "",
      Country: row.Country || fallbackCountry || "", State: row.State || "", City: row.City || "", Zip: row.Zip || "",
    };
  }
  return fallbackName ? { id: -1, Company: fallbackName, Address: fallbackAddr || "", Country: fallbackCountry || "", State: "", City: "", Zip: "" } : null;
}

export function matchBestParty(list: Party[], targetName: string, secondary: (p: Party) => boolean): Party | undefined {
  const norm = targetName.toLowerCase().trim();
  const byName = (p: Party) => p.Company.toLowerCase().trim() === norm || Boolean(p.PersonName && p.PersonName.toLowerCase().trim() === norm);
  return list.find((p) => byName(p) && secondary(p)) || list.find(byName) || list[0];
}

export function mapShipmentToForm(s: Record<string, unknown>, vendorInvoice?: { totalAmount?: number | string | null } | null): ShipmentFormState {
  const cv = parseJsonField<Record<string, unknown>>(s.calculatedValues, {});
  const basePrice = Number(s.price) || 0;
  const profitPct = Number(s.profitPercentage) || 0;
  const resolvedPrice = basePrice > 0 ? String(profitPct > 0 ? Math.round(basePrice * (1 + profitPct / 100)) : basePrice) : String(Number(s.totalCost) || 0);
  const resolvedCos = Number(s.cos) > 0 ? String(s.cos) : Number(vendorInvoice?.totalAmount) > 0 ? String(vendorInvoice?.totalAmount) : "0";

  return {
    shipmentDate: s.shipmentDate ? toDatetimeLocalValue(String(s.shipmentDate)) : toDatetimeLocalValue(new Date()),
    trackingId: String(s.trackingId || ""), invoiceNumber: String(s.invoiceNumber || ""),
    referenceNumber: String(s.referenceNumber || ""), agency: String(s.agency || ""), office: String(s.office || ""),
    senderName: String(s.senderName || ""), senderAddress: String(s.senderAddress || ""),
    recipientName: String(s.recipientName || ""), recipientAddress: String(s.recipientAddress || ""),
    deliveryStatus: String(s.deliveryStatus || ""), shippingMode: String(s.shippingMode || ""),
    incoterm: String(cv.incoterm || "DDP"), packaging: String(s.packaging || ""),
    vendor: String(s.vendor || ""), serviceMode: String(s.serviceMode || ""),
    amount: Number(s.amount) || 1, packageDescription: String(s.packageDescription || ""),
    weight: Number(s.weight) || 0, length: Number(s.length) || 0, width: Number(s.width) || 0, height: Number(s.height) || 0,
    weightVol: Number(s.weightVol) || 0, fixedCharge: Number(s.fixedCharge) || 0, decValue: Number(s.decValue) || 0,
    price: resolvedPrice, discount: String(s.discount ?? 0), fuelSurcharge: String(s.fuelSurcharge ?? 0),
    insurance: String(s.insurance ?? 0), customs: String(s.customs ?? 0), tax: String(s.tax ?? 0),
    declaredValue: String(s.declaredValue ?? 0), reissue: String(s.reissue ?? 0),
    profitPercentage: String(s.profitPercentage || "0"), cos: resolvedCos, cosPending: Boolean(s.cosPending), vendorPrice: resolvedCos,
    manualRate: Boolean(s.manualRate), paymentOption: String(cv.paymentOption || "Manual"),
  };
}
