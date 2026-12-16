"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import AddCustomerDialog from "@/components/AddCustomerDialog";
import AddRecipientDialog from "@/components/AddRecipientDialog";
import { useRouter, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FaBoxOpen,
  FaInfoCircle,
  FaTruck,
  FaFileInvoice,
  FaTrash,
} from "react-icons/fa";
import BulkUploadModal from "@/components/BulkUploadModal";
import { Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, MapPin, Plus, PlusCircle, Trash2, Upload } from "lucide-react";
import { CountryFlagSelect, StateSelect, CitySelect } from "@/components/ui/location-pickers";
import { Switch } from "@/components/ui/switch";
import { Country, State } from "country-state-city";
import { matchHsCode, type HsCodeItem } from "@/lib/matchHsCode";
import { parseDateInputAsLocalDate, toDatetimeLocalValue } from "@/lib/noteFormats";

// Add type for sender/recipient
interface Party {
  id: number;
  Company: string;
  PersonName?: string;
  Email?: string;
  Phone?: string;
  Address: string;
  Country: string;
  State: string;
  City: string;
  Zip: string;
}

function partyOptionLabel(party: Party) {
  const countryObj =
    party.Country && party.Country.length === 2
      ? Country.getCountryByCode(party.Country)
      : null;
  const loc = [party.City, countryObj?.name || party.Country]
    .filter(Boolean)
    .join(", ");
  const hasDistinctNames =
    party.Company &&
    party.PersonName &&
    party.Company.toLowerCase().trim() !== party.PersonName.toLowerCase().trim();
  const nameLabel = hasDistinctNames
    ? `${party.Company} (${party.PersonName})`
    : party.Company || party.PersonName || "";
  const contact = [party.Phone, party.Email].filter(Boolean).join(" · ");
  return `${nameLabel}${loc ? ` — ${loc}` : ""}${contact ? ` (${contact})` : ""}`;
}

/**
 * Searchable party picker without Radix Select portals.
 * Select+Input inside a portal was throwing removeChild and white-screening
 * the add-shipment page when a result was chosen.
 */
function PartyCombobox({
  selected,
  results,
  draft,
  onDraftChange,
  onSelect,
  open,
  onOpenChange,
  searchRef,
  placeholder,
  searchPlaceholder,
}: {
  selected: Party | null;
  results: Party[];
  draft: string;
  onDraftChange: (value: string) => void;
  onSelect: (party: Party) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  searchRef: React.RefObject<HTMLInputElement | null>;
  placeholder: string;
  searchPlaceholder: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocMouseDown = (event: MouseEvent) => {
      if (
        rootRef.current &&
        !rootRef.current.contains(event.target as Node)
      ) {
        onOpenChange(false);
      }
    };
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (open) {
      const id = window.setTimeout(() => searchRef.current?.focus(), 0);
      return () => window.clearTimeout(id);
    }
  }, [open, searchRef]);

  const selectedDisplay = selected
    ? selected.Company &&
      selected.PersonName &&
      selected.Company.toLowerCase().trim() !== selected.PersonName.toLowerCase().trim()
      ? `${selected.Company} (${selected.PersonName})`
      : selected.Company || selected.PersonName
    : placeholder;

  return (
    <div ref={rootRef} className="relative w-full">
      <button
        type="button"
        className="border-input bg-transparent dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 flex h-9 w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px]"
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
      >
        <span
          className={
            selected?.Company || selected?.PersonName
              ? "truncate text-left text-foreground"
              : "truncate text-left text-muted-foreground"
          }
        >
          {selectedDisplay}
        </span>
        <ChevronDown className="size-4 shrink-0 opacity-50" />
      </button>
      {open && (
        <div className="bg-popover text-popover-foreground absolute z-50 mt-1 w-full rounded-md border p-2 shadow-md">
          <Input
            ref={searchRef}
            placeholder={searchPlaceholder}
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            className="mb-2"
            onKeyDown={(e) => e.stopPropagation()}
          />
          <div className="max-h-60 overflow-y-auto">
            {Array.isArray(results) &&
              results.map((party) => (
                <button
                  key={party.id}
                  type="button"
                  className="hover:bg-accent hover:text-accent-foreground flex w-full rounded-sm px-2 py-1.5 text-left text-sm"
                  onClick={() => {
                    onSelect(party);
                    onOpenChange(false);
                  }}
                >
                  {partyOptionLabel(party)}
                </button>
              ))}
            {draft.length > 0 && draft.length < 2 && (
              <div className="text-muted-foreground px-2 py-1 text-sm">
                Type at least 2 characters
              </div>
            )}
            {draft.length >= 2 &&
              Array.isArray(results) &&
              results.length === 0 && (
                <div className="text-muted-foreground px-2 py-1 text-sm">
                  No matches found
                </div>
              )}
          </div>
        </div>
      )}
    </div>
  );
}

interface PackageItem {
  id: string;
  description: string;
  hsCode?: string;
  qty: number;
  unitValue: number;
}

type WeightUnit = "kg" | "lbs";
type DimUnit = "cm" | "in" | "ft" | "m";

const DIM_TO_CM: Record<DimUnit, number> = {
  cm: 1,
  in: 2.54,
  ft: 30.48,
  m: 100,
};

const KG_TO_LBS = 2.20462;

// Add type for package/box
interface Package {
  id: string;
  amount: number;
  itemQty?: number;
  packageDescription: string;
  weight: number;
  length: number;
  width: number;
  height: number;
  weightVol: number;
  cbm?: number;
  fixedCharge: number;
  unitValue?: number;
  decValue: number;
  vendorWeight: number;
  remarks: string;
  hsCode?: string;
  items?: PackageItem[];
}

const DECLARED_CURRENCIES: { code: string; symbol: string }[] = [
  { code: "USD", symbol: "$" },
  { code: "PKR", symbol: "Rs" },
  { code: "EUR", symbol: "€" },
  { code: "GBP", symbol: "£" },
  { code: "AED", symbol: "AED " },
];

const DEFAULT_SHIPPING_MODES = [
  { id: "sm-courier", name: "Courier / Express" },
  { id: "sm-air", name: "Air Freight" },
  { id: "sm-sea-fcl", name: "Sea Freight FCL" },
  { id: "sm-sea-lcl", name: "Sea Freight LCL" },
  { id: "sm-road", name: "Road Freight" },
  { id: "sm-rail", name: "Rail Freight" },
  { id: "sm-customs", name: "Customs Clearance" },
  { id: "sm-warehousing", name: "Warehousing" },
  { id: "sm-d2d", name: "Door-to-Door Logistics" },
  { id: "sm-ecom", name: "E-commerce Fulfilment" },
];

const INCOTERM_OPTIONS = [
  { id: "EXW", name: "EXW" },
  { id: "FCA", name: "FCA" },
  { id: "CPT", name: "CPT" },
  { id: "CIP", name: "CIP" },
  { id: "DAP", name: "DAP" },
  { id: "DPU", name: "DPU" },
  { id: "DDU", name: "DDU" },
  { id: "DDP", name: "DDP" },
  { id: "FAS", name: "FAS" },
  { id: "FOB", name: "FOB" },
  { id: "CFR", name: "CFR" },
  { id: "CIF", name: "CIF" },
];

const PAYMENT_OPTIONS = [
  { id: "Manual", name: "Manual" },
  { id: "Cash", name: "Cash" },
  { id: "Card", name: "Card" },
  { id: "Bank Transfer", name: "Bank Transfer" },
  { id: "Cheque", name: "Cheque" },
  { id: "Online / Wallet", name: "Online / Wallet" },
];

const AddShipmentPage = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("id");

  const [senderQuery, setSenderQuery] = useState("");
  const [recipientQuery, setRecipientQuery] = useState("");
  const [senderResults, setSenderResults] = useState<Party[]>([]);
  const [recipientResults, setRecipientResults] = useState<Party[]>([]);
  const [selectedSender, setSelectedSender] = useState<Party | null>(null);
  const [selectedRecipient, setSelectedRecipient] = useState<Party | null>(
    null
  );
  // Search draft for the combobox panels (independent of selected display name)
  const [senderSearchDraft, setSenderSearchDraft] = useState("");
  const [recipientSearchDraft, setRecipientSearchDraft] = useState("");
  const [hsCodesList, setHsCodesList] = useState<HsCodeItem[]>([]);

  // Refs for search inputs
  const senderSearchRef = useRef<HTMLInputElement>(null);
  const recipientSearchRef = useRef<HTMLInputElement>(null);
  const shipmentDateRef = useRef<HTMLInputElement | null>(null);

  // State to track dropdown open status
  const [senderDropdownOpen, setSenderDropdownOpen] = useState(false);
  const [recipientDropdownOpen, setRecipientDropdownOpen] = useState(false);
  const [isLoadingEdit, setIsLoadingEdit] = useState(false);
  const [showBulkUpload, setShowBulkUpload] = useState(false);
  const [formResetKey, setFormResetKey] = useState(0);

  // State for packages/boxes
  const [packages, setPackages] = useState<Package[]>([
    {
      id: "1",
      amount: 1,
      packageDescription: "",
      weight: 0,
      length: 0,
      width: 0,
      height: 0,
      weightVol: 0,
      fixedCharge: 0,
      decValue: 0,
      vendorWeight: 0,
      remarks: "",
    },
  ]);

  // Focus shipment date on initial load
  useEffect(() => {
    if (shipmentDateRef.current) {
      shipmentDateRef.current.focus();
    }
  }, []);

  // Fetch agencies, offices, and HS codes
  useEffect(() => {
    const fetchAgenciesAndOffices = async () => {
      try {
        const [agenciesRes, officesRes, hsCodesRes] = await Promise.all([
          fetch("/api/agencies"),
          fetch("/api/offices"),
          fetch("/api/settings/hscodes"),
        ]);

        if (agenciesRes.ok) {
          const agenciesData = await agenciesRes.json();
          setAgencies(
            agenciesData.map((agency: any) => ({
              id: agency.id,
              name: agency.name,
              code: agency.code,
            }))
          );
        }

        if (officesRes.ok) {
          const officesData = await officesRes.json();
          setOffices(
            officesData.map((office: any) => ({
              id: office.id,
              name: office.name,
              code: office.code,
            }))
          );
        }

        if (hsCodesRes.ok) {
          const hsCodesData = await hsCodesRes.json();
          if (Array.isArray(hsCodesData)) {
            setHsCodesList(hsCodesData);
          }
        }
      } catch (error) {
        console.error("Failed to fetch initial settings:", error);
      }
    };

    fetchAgenciesAndOffices();
  }, []);

  const [weightUnit, setWeightUnit] = useState<WeightUnit>("kg");
  const [dimUnit, setDimUnit] = useState<DimUnit>("cm");
  const [declaredCurrency, setDeclaredCurrency] = useState<string>("USD");
  const declaredCurrencySymbol =
    DECLARED_CURRENCIES.find((c) => c.code === declaredCurrency)?.symbol || "$";
  const [collapsedBoxes, setCollapsedBoxes] = useState<Record<string, boolean>>({});

  const computeBoxMetrics = (pkg: Package, wUnit: WeightUnit, dUnit: DimUnit) => {
    const factor = DIM_TO_CM[dUnit];
    const lCm = (pkg.length || 0) * factor;
    const wCm = (pkg.width || 0) * factor;
    const hCm = (pkg.height || 0) * factor;
    const pcs = Math.max(1, pkg.amount || 1);
    const rawVolKg = lCm > 0 && wCm > 0 && hCm > 0 ? (lCm * wCm * hCm) / 5000 : 0;
    const weightVolKg = rawVolKg > 0 ? Math.ceil(rawVolKg * 2) / 2 : 0;
    const cbm = lCm > 0 && wCm > 0 && hCm > 0 ? (lCm * wCm * hCm * pcs) / 1000000 : 0;
    const physicalKg = wUnit === "lbs" ? (pkg.weight || 0) / KG_TO_LBS : (pkg.weight || 0);
    const chargeableKg = Math.max(physicalKg, weightVolKg);
    const displayWeightVol = wUnit === "lbs" ? weightVolKg * KG_TO_LBS : weightVolKg;
    const displayChargeable = wUnit === "lbs" ? chargeableKg * KG_TO_LBS : chargeableKg;
    return { weightVolKg, cbm, physicalKg, chargeableKg, displayWeightVol, displayChargeable };
  };

  // Calculate totals
  const totals = useMemo(() => {
    return packages.reduce(
      (acc, pkg) => {
        const m = computeBoxMetrics(pkg, weightUnit, dimUnit);
        return {
          amount: acc.amount + pkg.amount,
          weight: acc.weight + m.chargeableKg,
          weightVol: acc.weightVol + m.weightVolKg,
          cbm: acc.cbm + m.cbm,
          physicalWeight: acc.physicalWeight + m.physicalKg,
          displayPhysicalWeight:
            acc.displayPhysicalWeight + (pkg.weight || 0),
          displayWeightVol: acc.displayWeightVol + m.displayWeightVol,
          displayChargeableWeight:
            acc.displayChargeableWeight + m.displayChargeable,
          fixedCharge: acc.fixedCharge + pkg.fixedCharge,
          decValue: acc.decValue + pkg.decValue,
        };
      },
      {
        amount: 0,
        weight: 0,
        weightVol: 0,
        cbm: 0,
        physicalWeight: 0,
        displayPhysicalWeight: 0,
        displayWeightVol: 0,
        displayChargeableWeight: 0,
        fixedCharge: 0,
        decValue: 0,
      }
    );
  }, [packages, weightUnit, dimUnit]);

  const toggleBoxCollapse = (id: string) => {
    setCollapsedBoxes((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const addPackageItem = (pkgId: string) => {
    setPackages((prev) =>
      prev.map((pkg) => {
        if (pkg.id !== pkgId) return pkg;
        const nextItems = [
          ...(pkg.items || []),
          { id: `${Date.now()}-${Math.random()}`, description: "", hsCode: pkg.hsCode || "", qty: 1, unitValue: 0 },
        ];
        const itemDecTotal = nextItems.reduce(
          (s, it) => s + (Number(it.qty) || 0) * (Number(it.unitValue) || 0),
          0
        );
        return {
          ...pkg,
          items: nextItems,
          decValue: Math.round(itemDecTotal * 100) / 100,
        };
      })
    );
  };

  const updatePackageItem = (
    pkgId: string,
    itemId: string,
    field: keyof PackageItem,
    value: string | number
  ) => {
    setPackages((prev) =>
      prev.map((pkg) => {
        if (pkg.id !== pkgId) return pkg;
        let nextHsCode = pkg.hsCode;
        const nextItems = (pkg.items || []).map((it) => {
          if (it.id !== itemId) return it;
          const updated = { ...it, [field]: value };
          if (field === "description" && typeof value === "string") {
            const matched = matchHsCode(value, hsCodesList);
            if (matched) {
              updated.hsCode = matched;
              nextHsCode = matched;
            }
          }
          if (field === "hsCode" && typeof value === "string") {
            nextHsCode = value;
          }
          return updated;
        });
        const itemDecTotal = nextItems.reduce(
          (s, it) => s + (Number(it.qty) || 0) * (Number(it.unitValue) || 0),
          0
        );
        const syncedDesc = nextItems
          .map((it) => it.description.trim())
          .filter(Boolean)
          .join(", ");
        return {
          ...pkg,
          items: nextItems,
          packageDescription: syncedDesc || pkg.packageDescription,
          hsCode: nextHsCode,
          decValue: Math.round(itemDecTotal * 100) / 100,
        };
      })
    );
  };

  const removePackageItem = (pkgId: string, itemId: string) => {
    setPackages((prev) =>
      prev.map((pkg) => {
        if (pkg.id !== pkgId) return pkg;
        const nextItems = (pkg.items || []).filter((it) => it.id !== itemId);
        const itemDecTotal = nextItems.reduce(
          (s, it) => s + (Number(it.qty) || 0) * (Number(it.unitValue) || 0),
          0
        );
        const syncedDesc = nextItems
          .map((it) => it.description.trim())
          .filter(Boolean)
          .join(", ");
        return {
          ...pkg,
          items: nextItems,
          packageDescription: nextItems.length > 0 ? syncedDesc : pkg.packageDescription,
          decValue: nextItems.length > 0 ? Math.round(itemDecTotal * 100) / 100 : pkg.decValue,
        };
      })
    );
  };

  // Add new package/box
  const addPackage = () => {
    const newPackage: Package = {
      id: Date.now().toString(),
      amount: 1,
      packageDescription: "",
      weight: 0,
      length: 0,
      width: 0,
      height: 0,
      weightVol: 0,
      fixedCharge: 0,
      decValue: 0,
      vendorWeight: 0,
      remarks: "",
    };
    setPackages([...packages, newPackage]);
  };

  // Remove package/box
  const removePackage = (id: string) => {
    if (packages.length > 1) {
      setPackages(packages.filter((pkg) => pkg.id !== id));
    }
  };

  // Update package
  const updatePackage = (id: string, field: keyof Package, value: any) => {
    setPackages(
      packages.map((pkg) => {
        if (pkg.id === id) {
          const updatedPackage = { ...pkg, [field]: value };

          // Auto-match HS Code when package description changes
          if (field === "packageDescription" && typeof value === "string") {
            const autoHs = matchHsCode(value, hsCodesList);
            if (autoHs) {
              updatedPackage.hsCode = autoHs;
            }
          }

          // Auto-calculate weight volume & CBM when length, width, height, or amount changes
          if (
            field === "length" ||
            field === "width" ||
            field === "height" ||
            field === "amount"
          ) {
            const factor = DIM_TO_CM[dimUnit];
            const lCm = (updatedPackage.length || 0) * factor;
            const wCm = (updatedPackage.width || 0) * factor;
            const hCm = (updatedPackage.height || 0) * factor;
            const pcs = Math.max(1, updatedPackage.amount || 1);
            if (lCm > 0 && wCm > 0 && hCm > 0) {
              const rawWeightVol = (lCm * wCm * hCm) / 5000;
              updatedPackage.weightVol = Math.ceil(rawWeightVol * 2) / 2;
              updatedPackage.cbm = Number(((lCm * wCm * hCm * pcs) / 1000000).toFixed(4));
            } else {
              updatedPackage.weightVol = 0;
              updatedPackage.cbm = 0;
            }
          }

          return updatedPackage;
        }
        return pkg;
      })
    );
  };

  // Calculate rate when manual rate is off
  const calculateRate = async () => {
    if (!form.manualRate) {
      try {
        // Get recipient country from selected recipient
        if (!selectedRecipient || !selectedRecipient.Country) {
          toast.error("Please select a recipient with a valid country");
          return;
        }

        const recipientCountry = selectedRecipient.Country;
        let recipientCountryName: string;

        // Use the country code directly as the country name
        recipientCountryName = recipientCountry;
        console.log(`Using country code '${recipientCountry}' as country name`);

        // Validate required form fields
        if (!form.vendor || !form.serviceMode) {
          toast.error("Please select both vendor and service mode");
          return;
        }

        if (totals.weight <= 0) {
          toast.error("Please add package weight information");
          return;
        }

        // Prepare the request payload with all required data including fuel surcharge, discount, and profit percentage
        const requestPayload = {
          weight: totals.weight, // Total weight from packages
          vendor: form.vendor, // Selected vendor
          serviceMode: form.serviceMode, // Selected service mode
          destination: recipientCountryName, // Recipient country name as destination
          fuelSurcharge: parseFloat(form.fuelSurcharge) || 0, // Fuel surcharge from form
          discount: parseFloat(form.discount) || 0, // Discount from form
          profitPercentage: parseFloat(form.profitPercentage) || 0, // Profit percentage from form
          packaging: form.packaging, // Packaging type (used as docType)
        };

        console.log("Rate calculation request payload:", requestPayload);
        console.log("Additional context:", {
          totalWeight: totals.weight,
          selectedVendor: form.vendor,
          selectedServiceMode: form.serviceMode,
          recipientCountryCode: recipientCountry,
          recipientCountryName: recipientCountryName,
          recipientCompany: selectedRecipient?.Company,
          recipientAddress: selectedRecipient?.Address,
          fuelSurcharge: form.fuelSurcharge,
          discount: form.discount,
        });

        const response = await fetch("/api/rates/calc", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(requestPayload),
        });

        if (response.ok) {
          const data = await response.json();
          console.log("Rate calculation API response:", data);

          if (data.success && data.price) {
            // Calculate profit-adjusted price
            const basePrice = data.originalCost;
            const finalPrice = data.totalCost;
            const profitPercentage = data.profitPercentage;
            const fixedCharge = data.fixedCharge || 0;
            const vendorPrice = data.vendorPrice || 0;

            // Calculate ceiling values (rounded up)
            const ceilingBasePrice = Math.ceil(basePrice);
            const ceilingFinalPrice = Math.ceil(finalPrice);
            const ceilingProfitAmount = ceilingFinalPrice - ceilingBasePrice;

            // Update the form with the ceiling final price, fixed charge, and vendor price
            setForm((prev) => ({
              ...prev,
              price: ceilingFinalPrice.toString(),
              fixedCharge: fixedCharge.toString(),
              vendorPrice: vendorPrice.toString(),
              cos: vendorPrice > 0 ? vendorPrice.toString() : prev.cos,
            }));

            // Store the backend-calculated values with ceiling profit applied
            setCalculatedValues({
              subtotal: ceilingFinalPrice,
              total: data.totalCost
                ? Math.ceil(data.totalCost)
                : ceilingFinalPrice,
              vendorPrice: vendorPrice,
            });

            const profitMessage =
              profitPercentage > 0
                ? ` (includes ${profitPercentage}% profit: +$${ceilingProfitAmount.toFixed(
                    2
                  )})`
                : "";
            const fixedChargeMessage = fixedCharge > 0 ? `, Fixed Charge: $${fixedCharge.toFixed(2)}` : "";
            const vendorPriceMessage = vendorPrice > 0 ? `, Vendor Price: $${vendorPrice.toFixed(2)}` : "";
            toast.success(
              `Rate calculated successfully! Original: $${ceilingBasePrice.toFixed(
                2
              )}, Final: $${ceilingFinalPrice.toFixed(2)}${profitMessage}${fixedChargeMessage}${vendorPriceMessage}`
            );
          } else {
            toast.error(data.error || "Failed to calculate rate");
          }
        } else {
          const errorData = await response.json();
          console.error("Rate calculation API error:", errorData);
          toast.error(errorData.error || "Failed to calculate rate");
        }
      } catch (error) {
        console.error("Error calculating rate:", error);
        toast.error("Error calculating rate");
      }
    } else {
      toast.info("Manual rate is enabled. Please enter the price manually.");
    }
  };

  const [settingsLoaded, setSettingsLoaded] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      const endpoints = [
        { fn: setDeliveryStatuses, url: "/api/settings/deliveryStatus" },
        { fn: setShippingModes, url: "/api/settings/shippingMode" },
        { fn: setPackagingTypes, url: "/api/settings/packagingType" },
        { fn: setVendors, url: "/api/vendors?limit=all" },
      ];

      for (const { fn, url } of endpoints) {
        try {
          const res = await fetch(url);
          const data = await res.json();

          // Handle vendors API response differently
          if (url.includes("/api/vendors")) {
            if (!data.vendors || !Array.isArray(data.vendors)) {
              toast.error("Invalid vendors data received from server");
              return;
            }
            const vendorOptions = data.vendors.map((vendor: any) => ({
              id: vendor.id.toString(),
              name: vendor.CompanyName,
            }));
            fn(vendorOptions);
          } else {
            // Validate data is an array
            if (!Array.isArray(data)) {
              toast.error(
                `Invalid data format received from ${url.split("/").pop()}`
              );
              return;
            }
            if (url.includes("/api/settings/shippingMode")) {
              const seen = new Set(DEFAULT_SHIPPING_MODES.map((m) => m.name.toLowerCase()));
              const merged = [
                ...DEFAULT_SHIPPING_MODES,
                ...data.filter((d: any) => d?.name && !seen.has(String(d.name).toLowerCase())),
              ];
              fn(merged);
            } else {
              fn(data);
            }
          }
        } catch (error) {
          console.error(`Error fetching data from ${url}:`, error);
          toast.error(
            `Failed to load ${url.split("/").pop()} data. Please try again.`
          );
        }
      }

      // Fetch vendor services separately
      try {
        const vendorServiceRes = await fetch("/api/settings/vendorService");
        const vendorServiceData = await vendorServiceRes.json();

        if (vendorServiceData && Array.isArray(vendorServiceData)) {
          setAllVendorServices(vendorServiceData);

          // Extract unique services from vendor services for initial load
          const uniqueServices = new Map();
          vendorServiceData.forEach((item: any) => {
            if (item.service && !uniqueServices.has(item.service)) {
              uniqueServices.set(item.service, {
                id: item.service,
                name: item.service,
              });
            }
          });
          setServiceModes(Array.from(uniqueServices.values()));
        }
      } catch (error) {
        console.error("Error fetching vendor services:", error);
        toast.error("Failed to load vendor services data. Please try again.");
      }

      // Prefill booking number is disabled (Coming Soon)
      setSettingsLoaded(true);
    };

    fetchData();
  }, []);

  // Fetch senders
  useEffect(() => {
    // Skip search if we're loading edit data to avoid race conditions
    if (isLoadingEdit) return;
    
    const delayDebounce = setTimeout(() => {
      if (senderSearchDraft.length >= 2) {
        fetch(`/api/search/customers?query=${encodeURIComponent(senderSearchDraft)}`)
          .then((res) => res.json())
          .then((data) => {
            console.log("Sender search results:", data);
            if (!Array.isArray(data)) {
              toast.error("Invalid sender search results");
              return;
            }
            setSenderResults(data);
          })
          .catch((error) => {
            console.error("Error fetching senders:", error);
            toast.error("Failed to search senders");
          });
      } else {
        setSenderResults([]);
      }
    }, 300); // Debounce

    return () => clearTimeout(delayDebounce);
  }, [senderSearchDraft, isLoadingEdit]);

  // Fetch recipients
  useEffect(() => {
    // Skip search if we're loading edit data to avoid race conditions
    if (isLoadingEdit) return;
    
    const delayDebounce = setTimeout(() => {
      if (recipientSearchDraft.length >= 2) {
        fetch(
          `/api/search/recipients?query=${encodeURIComponent(recipientSearchDraft)}`
        )
          .then((res) => res.json())
          .then((data) => {
            console.log("Recipient search results:", data);
            if (!Array.isArray(data)) {
              toast.error("Invalid recipient search results");
              return;
            }
            setRecipientResults(data);
          })
          .catch((error) => {
            console.error("Error fetching recipients:", error);
            toast.error("Failed to search recipients");
          });
      } else {
        setRecipientResults([]);
      }
    }, 300);

    return () => clearTimeout(delayDebounce);
  }, [recipientSearchDraft, isLoadingEdit]);

  // Types
  type Option = { id: string; name: string; code?: string };

  const [deliveryStatuses, setDeliveryStatuses] = useState<Option[]>([]);
  const [shippingModes, setShippingModes] = useState<Option[]>(DEFAULT_SHIPPING_MODES);
  const [packagingTypes, setPackagingTypes] = useState<Option[]>([]);
  const [vendors, setVendors] = useState<Option[]>([]);
  const [serviceModes, setServiceModes] = useState<Option[]>([]);
  const [allVendorServices, setAllVendorServices] = useState<any[]>([]);
  const [agencies, setAgencies] = useState<Option[]>([]);
  const [offices, setOffices] = useState<Option[]>([]);

  const [form, setForm] = useState({
    shipmentDate: toDatetimeLocalValue(new Date()), // Default to current date and time in Lahore timezone
    trackingId: "",
    referenceNumber: "", // Add reference number field
    invoiceNumber: "", // Add invoice number field
    agency: "PSS", // Default to PSS
    office: "LHE", // Default to LHE
    senderName: "",
    senderAddress: "",
    recipientName: "",
    recipientAddress: "",
    deliveryStatus: "",
    shippingMode: "Courier / Express",
    incoterm: "DDP",
    packaging: "",
    vendor: "",
    serviceMode: "",
    amount: 1,
    packageDescription: "",
    weight: 0,
    length: 0,
    width: 0,
    height: 0,
    weightVol: 0,
    fixedCharge: 0,
    decValue: 0,
    price: "0",
    discount: "0",
    fuelSurcharge: "0",
    insurance: "0",
    customs: "0",
    tax: "0",
    declaredValue: "0",
    reissue: "0",
    profitPercentage: "0",
    cos: "0", // Cost of Service - only used in manual mode
    manualRate: true,
    paymentOption: "Manual",
  });

  // Store backend-calculated values
  const [calculatedValues, setCalculatedValues] = useState({
    subtotal: 0,
    total: 0,
    vendorPrice: 0,
  });

  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  // Filter services based on selected vendor
  const filterServicesByVendor = (vendorName: string) => {
    if (!vendorName) {
      // If no vendor selected, show all services
      const uniqueServices = new Map();
      allVendorServices.forEach((item: any) => {
        if (item.service && !uniqueServices.has(item.service)) {
          uniqueServices.set(item.service, {
            id: item.service,
            name: item.service,
          });
        }
      });
      setServiceModes(Array.from(uniqueServices.values()));
      return;
    }

    // Normalize vendor name for comparison (trim and case-insensitive)
    const normalizedVendorName = vendorName.trim().toLowerCase();
    console.log("Filtering services for vendor:", vendorName, "Normalized:", normalizedVendorName);

    // Filter services for the selected vendor (case-insensitive comparison)
    const vendorServices = allVendorServices.filter(
      (item: any) => {
        const itemVendorNormalized = item.vendor ? item.vendor.trim().toLowerCase() : "";
        const matches = itemVendorNormalized === normalizedVendorName;
        if (matches) {
          console.log("Matched vendor service:", item);
        }
        return matches;
      }
    );
    
    console.log("Filtered vendor services:", vendorServices);

    const uniqueServices = new Map();
    vendorServices.forEach((item: any) => {
      if (item.service && !uniqueServices.has(item.service)) {
        uniqueServices.set(item.service, {
          id: item.service,
          name: item.service,
        });
      }
    });
    setServiceModes(Array.from(uniqueServices.values()));
  };

  const handleSelect = (name: string, value: string) => {
    console.log("handleSelect called:", { name, value });
    setForm((prev) => {
      const newForm = { ...prev, [name]: value };
      console.log("Updated form state:", newForm);
      return newForm;
    });

    // If vendor is selected, filter services
    if (name === "vendor") {
      const selectedVendor = vendors.find((v) => v.name === value);
      console.log("Selected vendor:", selectedVendor);
      console.log("All vendor services:", allVendorServices);
      if (selectedVendor) {
        filterServicesByVendor(value);
        // Clear service mode when vendor changes
        setForm((prev) => ({ ...prev, serviceMode: "" }));
      } else {
        console.warn("Vendor not found in vendors list:", value);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validate required fields
    if (!form.trackingId || form.trackingId.trim() === "") {
      toast.error("Please enter a tracking ID");
      return;
    }

    if (!selectedRecipient || !selectedRecipient.Country) {
      toast.error("Please select a recipient with a valid country");
      return;
    }

    // Get destination from recipient's country
    const destination = selectedRecipient.Country;

    const normalizedPackages = packages.map((pkg) => {
      const m = computeBoxMetrics(pkg, weightUnit, dimUnit);
      const factor = DIM_TO_CM[dimUnit];
      return {
        ...pkg,
        length: Number(((pkg.length || 0) * factor).toFixed(2)),
        width: Number(((pkg.width || 0) * factor).toFixed(2)),
        height: Number(((pkg.height || 0) * factor).toFixed(2)),
        weightVol: m.weightVolKg,
        cbm: Number(m.cbm.toFixed(4)),
        hsCode: pkg.hsCode || matchHsCode(pkg.packageDescription, hsCodesList) || "",
      };
    });
    const firstPkg = normalizedPackages[0];

    // Prepare all collected data
    const shipmentData = {
      // Basic form data with tracking ID and destination
      ...form,
      destination: destination,
      length: firstPkg?.length || form.length || 0,
      width: firstPkg?.width || form.width || 0,
      height: firstPkg?.height || form.height || 0,
      weight: totals.physicalWeight || firstPkg?.weight || form.weight || 0,
      weightVol: totals.weightVol || firstPkg?.weightVol || form.weightVol || 0,
      decValue: totals.decValue || form.decValue || 0,
      packageDescription:
        normalizedPackages
          .map((p) => p.packageDescription)
          .filter(Boolean)
          .join(", ") || form.packageDescription,

      // Package information
      packages: normalizedPackages,
      packageTotals: totals,

      // Selected sender and recipient data
      selectedSender: selectedSender,
      selectedRecipient: selectedRecipient,

      // Calculated values from backend
      calculatedValues: {
        ...(calculatedValues || {}),
        incoterm: form.incoterm,
        paymentOption: form.paymentOption,
      },

      // Additional metadata
      submissionTimestamp: new Date().toISOString(),
      shipmentDate: parseDateInputAsLocalDate(form.shipmentDate).toISOString(), // Use selected shipment date in Lahore timezone
      totalPackages: packages.length,
      totalWeight: totals.weight,
      totalWeightVol: totals.weightVol,
      amount: totals.amount,
    };

    console.log("Sending complete shipment data to backend:", shipmentData);
    console.log("Tracking ID:", form.trackingId);
    console.log("Destination (Recipient Country):", destination);

    const isEditing = Boolean(editId);
    try {
      setIsSubmitting(true);
      const res = await fetch(
        isEditing ? "/api/update-shipment" : "/api/add-shipment",
        {
          method: isEditing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            isEditing ? { id: Number(editId), ...shipmentData } : shipmentData
          ),
        }
      );

    const data = await res.json();
    console.log("Backend response:", data);

    if (res.ok && data.success) {
      toast.success(
        isEditing
          ? "Shipment updated successfully!"
          : "Shipment added successfully!"
      );
      console.log("Shipment saved successfully with data:", data.receivedData);
      if (!isEditing) {
      setForm({
          shipmentDate: toDatetimeLocalValue(new Date()),
        trackingId: "",
          invoiceNumber: "",
          referenceNumber: "",
          agency: "PSS",
          office: "LHE",
        senderName: "",
        senderAddress: "",
        recipientName: "",
        recipientAddress: "",
          deliveryStatus: "",
          shippingMode: "Courier / Express",
          incoterm: "DDP",
          packaging: "",
          vendor: "",
          serviceMode: "",
          amount: 1,
          packageDescription: "",
          weight: 0,
          length: 0,
          width: 0,
          height: 0,
          weightVol: 0,
          fixedCharge: 0,
          decValue: 0,
          price: "0",
          discount: "0",
          fuelSurcharge: "0",
          insurance: "0",
          customs: "0",
          tax: "0",
          declaredValue: "0",
          reissue: "0",
          profitPercentage: "0",
          cos: "0",
          manualRate: true,
          paymentOption: "Manual",
        });
        // Reset calculated values
        setCalculatedValues({
          subtotal: 0,
          total: 0,
          vendorPrice: 0,
        });
        // Reset packages to initial state
        setPackages([
          {
            id: "1",
            amount: 1,
            packageDescription: "",
            weight: 0,
            length: 0,
            width: 0,
            height: 0,
            weightVol: 0,
            fixedCharge: 0,
            decValue: 0,
            vendorWeight: 0,
            remarks: "",
          },
        ]);
        // Reset selected sender and recipient
        setSelectedSender(null);
        setSelectedRecipient(null);
        setSenderQuery("");
        setRecipientQuery("");
        
        // Increment form reset key to force Select components to remount and reset
        setFormResetKey(prev => prev + 1);

        // Return wizard to Step 1 automatically after shipment creation
        setCurrentStep(1);
        
        // Reset shipping mode to Courier if available, otherwise empty
        setTimeout(() => {
          if (shippingModes.length > 0) {
            const courierOption = shippingModes.find(
              (mode) => mode.name.toLowerCase() === "courier"
            );
            if (courierOption) {
              setForm((prev) => ({ ...prev, shippingMode: courierOption.name }));
            } else {
              setForm((prev) => ({ ...prev, shippingMode: "" }));
            }
          }
        }, 100);
        
        // Bring cursor back to shipment date field
        if (shipmentDateRef.current) {
          shipmentDateRef.current.focus();
        }
      }
    } else {
      // Handle different error response structures
      let errorMessage = "Failed to add shipment.";
      
      if (data.error) {
        // API validation errors (e.g., "Tracking ID is required")
        errorMessage = data.error;
      } else if (data.message) {
        // API success: false responses
        errorMessage = data.message;
      } else if (!res.ok) {
        // HTTP error status without specific error message
        errorMessage = `HTTP ${res.status}: ${res.statusText}`;
      }
      
      console.error("Shipment creation failed:", { 
        status: res.status, 
        statusText: res.statusText,
        data: data,
        errorMessage: errorMessage 
      });
      
      toast.error(errorMessage);
    }
  } finally {
    setIsSubmitting(false);
  }
};

  // Prefill once per shipment after settings (vendors + services) are fully loaded.
  // Do not re-run when filterServicesByVendor changes serviceModes (that wiped edits).
  const editHydratedForIdRef = useRef<string | null>(null);

  useEffect(() => {
    editHydratedForIdRef.current = null;
  }, [editId]);

  useEffect(() => {
    if (!editId || !settingsLoaded) return;
    if (editHydratedForIdRef.current === editId) return;

    let cancelled = false;

    const loadForEdit = async () => {
      setIsLoadingEdit(true);
      try {
        const res = await fetch(`/api/shipments/${editId}`);
        const data = await res.json();
        if (cancelled) return;

        if (!res.ok || !data.shipment) {
          console.error("Failed to load shipment for edit", data);
          return;
        }

        const s = data.shipment;

        const completeFormData = {
          shipmentDate: s.shipmentDate
            ? toDatetimeLocalValue(s.shipmentDate)
            : toDatetimeLocalValue(new Date()),
          trackingId: s.trackingId || "",
          invoiceNumber: s.invoiceNumber || "",
          referenceNumber: s.referenceNumber || "",
          agency: s.agency || "",
          office: s.office || "",
          senderName: s.senderName || "",
          senderAddress: s.senderAddress || "",
          recipientName: s.recipientName || "",
          recipientAddress: s.recipientAddress || "",
          deliveryStatus: s.deliveryStatus || "",
          shippingMode: s.shippingMode || "",
          incoterm: (() => {
            try {
              const cv =
                typeof s.calculatedValues === "string"
                  ? JSON.parse(s.calculatedValues)
                  : s.calculatedValues;
              return cv?.incoterm || "DDP";
            } catch {
              return "DDP";
            }
          })(),
          packaging: s.packaging || "",
          vendor: s.vendor || "",
          serviceMode: s.serviceMode || "",
          amount: s.amount || 1,
          packageDescription: s.packageDescription || "",
          weight: s.weight || 0,
          length: s.length || 0,
          width: s.width || 0,
          height: s.height || 0,
          weightVol: s.weightVol || 0,
          fixedCharge: s.fixedCharge || 0,
          decValue: s.decValue || 0,
          price: (() => {
            const basePrice = Number(s.price) || 0;
            const profitPct = Number(s.profitPercentage) || 0;
            if (basePrice > 0) {
              return String(
                profitPct > 0
                  ? Math.round(basePrice * (1 + profitPct / 100))
                  : basePrice
              );
            }
            return String(Number(s.totalCost) || 0);
          })(),
          discount: s.discount || 0,
          fuelSurcharge: s.fuelSurcharge || 0,
          insurance: s.insurance || 0,
          customs: s.customs || 0,
          tax: s.tax || 0,
          declaredValue: s.declaredValue || 0,
          reissue: s.reissue || 0,
          profitPercentage: s.profitPercentage || "0",
          cos:
            Number(s.cos) > 0
              ? String(s.cos)
              : Number(data.vendorInvoice?.totalAmount) > 0
                ? String(data.vendorInvoice.totalAmount)
                : "0",
          vendorPrice:
            Number(s.cos) > 0
              ? String(s.cos)
              : Number(data.vendorInvoice?.totalAmount) > 0
                ? String(data.vendorInvoice.totalAmount)
                : "0",
          manualRate: s.manualRate || false,
          paymentOption: s.calculatedValues?.paymentOption || "Manual",
        };

        setForm(completeFormData);

        // Prefer customer/recipient already resolved by GET /api/shipments/[id]
        const toParty = (
          row: {
            id: number;
            CompanyName?: string | null;
            PersonName?: string | null;
            Email?: string | null;
            Phone?: string | null;
            Address?: string | null;
            Country?: string | null;
            State?: string | null;
            City?: string | null;
            Zip?: string | null;
          } | null | undefined,
          fallbackName: string,
          fallbackAddress: string,
          fallbackCountry = ""
        ): Party | null => {
          if (row?.id) {
            return {
              id: row.id,
              Company: row.CompanyName || row.PersonName || fallbackName,
              PersonName: row.PersonName || undefined,
              Email: row.Email || "",
              Phone: row.Phone || "",
              Address: row.Address || fallbackAddress || "",
              Country: row.Country || fallbackCountry || "",
              State: row.State || "",
              City: row.City || "",
              Zip: row.Zip || "",
            };
          }
          if (!fallbackName) return null;
          // Use a stable non-zero synthetic id so Radix Select value is not ""
          // (id 0 is falsy and previously left the trigger showing the placeholder)
          return {
            id: -1,
            Company: fallbackName,
            Address: fallbackAddress || "",
            Country: fallbackCountry || "",
            State: "",
            City: "",
            Zip: "",
          };
        };

        const senderParty = toParty(
          data.customer,
          s.senderName || "",
          s.senderAddress || ""
        );
        const recipientParty = toParty(
          data.recipient,
          s.recipientName || "",
          s.recipientAddress || "",
          s.destination || ""
        );

        if (senderParty) {
          setSelectedSender(senderParty);
          setSenderQuery(senderParty.Company);
          setSenderResults([senderParty]);
        }
        if (recipientParty) {
          setSelectedRecipient(recipientParty);
          setRecipientQuery(recipientParty.Company);
          setRecipientResults([recipientParty]);
        }

        try {
          if (s.packages) {
            const parsed =
              typeof s.packages === "string"
                ? JSON.parse(s.packages)
                : s.packages;
            if (Array.isArray(parsed)) {
              const packagesWithDefaults = parsed.map((pkg: any) => ({
                ...pkg,
                vendorWeight: pkg.vendorWeight ?? 0,
                remarks: pkg.remarks ?? "",
              }));
              setPackages(packagesWithDefaults);
            }
          }
          if (s.calculatedValues) {
            const parsedCalc =
              typeof s.calculatedValues === "string"
                ? JSON.parse(s.calculatedValues)
                : s.calculatedValues;
            if (parsedCalc && typeof parsedCalc === "object") {
              setCalculatedValues(parsedCalc);
            }
          } else {
            const price = parseFloat(s.price) || 0;
            setCalculatedValues({
              subtotal: price,
              total: price,
              vendorPrice: 0,
            });
          }
        } catch (e) {
          console.error("Failed to parse stored JSON fields", e);
          const price = parseFloat(s.price) || 0;
          setCalculatedValues({
            subtotal: price,
            total: price,
            vendorPrice: 0,
          });
        }

        // Filter services now that allVendorServices is loaded, then restore serviceMode
        if (s.vendor) {
          filterServicesByVendor(s.vendor);
        }
        setForm((prev) => ({
          ...prev,
          vendor: s.vendor || prev.vendor,
          serviceMode: s.serviceMode || prev.serviceMode,
          packaging: s.packaging || prev.packaging,
          shippingMode: s.shippingMode || prev.shippingMode,
          incoterm: s.calculatedValues?.incoterm || prev.incoterm,
          paymentOption: s.calculatedValues?.paymentOption || prev.paymentOption,
          deliveryStatus: s.deliveryStatus || prev.deliveryStatus,
        }));

        // Enrich sender/recipient from search (optional; mocks already shown)
        const fetchPromises: Promise<any>[] = [];
        if (s.senderName) {
          fetchPromises.push(
            fetch(`/api/search/customers?query=${encodeURIComponent(s.senderName)}`)
              .then((r) => r.json())
              .then((senderData) => ({ type: "sender", data: senderData }))
              .catch((error) => ({ type: "sender", data: null, error }))
          );
        }
        if (s.recipientName) {
          fetchPromises.push(
            fetch(`/api/search/recipients?query=${encodeURIComponent(s.recipientName)}`)
              .then((r) => r.json())
              .then((recipientData) => ({ type: "recipient", data: recipientData }))
              .catch((error) => ({ type: "recipient", data: null, error }))
          );
        }

        if (fetchPromises.length > 0) {
          const results = await Promise.all(fetchPromises);
          if (cancelled) return;

          const senderResult = results.find((r) => r.type === "sender");
          if (senderResult && s.senderName && Array.isArray(senderResult.data) && senderResult.data.length > 0) {
            const senderData = senderResult.data;
            const exactSender =
              senderData.find(
                (sender: Party) =>
                  (sender.Company.toLowerCase().trim() === s.senderName.toLowerCase().trim() ||
                    (sender.PersonName && sender.PersonName.toLowerCase().trim() === s.senderName.toLowerCase().trim())) &&
                  (sender.Address?.toLowerCase().trim() === s.senderAddress?.toLowerCase().trim() ||
                    !s.senderAddress)
              ) ||
              senderData.find(
                (sender: Party) =>
                  sender.Company.toLowerCase().trim() === s.senderName.toLowerCase().trim() ||
                  (sender.PersonName && sender.PersonName.toLowerCase().trim() === s.senderName.toLowerCase().trim())
              ) ||
              senderData[0];
            if (exactSender) {
              setSelectedSender(exactSender);
              setSenderQuery(exactSender.Company || exactSender.PersonName || "");
              setSenderResults(senderData);
            }
          }

          const recipientResult = results.find((r) => r.type === "recipient");
          if (
            recipientResult &&
            s.recipientName &&
            Array.isArray(recipientResult.data) &&
            recipientResult.data.length > 0
          ) {
            const recipientData = recipientResult.data;
            const exactRecipient =
              recipientData.find(
                (recipient: Party) =>
                  (recipient.Company.toLowerCase().trim() ===
                    s.recipientName.toLowerCase().trim() ||
                    (recipient.PersonName &&
                      recipient.PersonName.toLowerCase().trim() ===
                        s.recipientName.toLowerCase().trim())) &&
                  (recipient.Country?.toLowerCase().trim() ===
                    s.destination?.toLowerCase().trim() ||
                    recipient.Address?.toLowerCase().trim() ===
                      s.recipientAddress?.toLowerCase().trim())
              ) ||
              recipientData.find(
                (recipient: Party) =>
                  recipient.Company.toLowerCase().trim() ===
                    s.recipientName.toLowerCase().trim() ||
                  (recipient.PersonName &&
                    recipient.PersonName.toLowerCase().trim() ===
                      s.recipientName.toLowerCase().trim())
              ) ||
              recipientData[0];
            if (exactRecipient) {
              setSelectedRecipient(exactRecipient);
              setRecipientQuery(exactRecipient.Company || exactRecipient.PersonName || "");
              setRecipientResults(recipientData);
            }
          }
        }

        if (!cancelled) {
          editHydratedForIdRef.current = editId;
        }
      } catch (e) {
        console.error("Failed to load shipment for edit", e);
        // Leave hydrated unset so a later settingsLoaded/editId cycle can retry
      } finally {
        if (!cancelled) setIsLoadingEdit(false);
      }
    };

    loadForEdit();
    return () => {
      cancelled = true;
    };
  }, [editId, settingsLoaded]);

  // Helper function to format full address
  const formatFullAddress = (party: Party | null) => {
    if (!party) return "";

    // Check if party has any address data
    if (!party.Address && !party.City && !party.State && !party.Country) {
      return "";
    }

    // Get full country name
    let countryName = party.Country;
    if (party.Country && party.Country.length === 2) {
      const country = Country.getCountryByCode(party.Country);
      if (country) {
        countryName = country.name;
      }
    }

    // Get full state/province name
    let stateName = party.State;
    if (party.State && party.Country) {
      const state = State.getStateByCodeAndCountry(party.State, party.Country);
      if (state) {
        stateName = state.name;
      }
    }

    const parts = [party.Address, party.City, stateName, countryName].filter(
      (part) => part != null && String(part).trim() !== ""
    );

    return parts.join(", ");
  };

  const renderSelect = (
    label: string,
    placeholder: string,
    options: Option[],
    value: string,
    onValueChange: (value: string) => void,
    selectKey?: string
  ) => {
    // Use formResetKey in the key to force remount only on form reset, not on value changes
    // This preserves focus during normal use while ensuring proper reset
    const selectValue = value && value.trim() !== "" ? value : undefined;
    
    return (
      <div>
        <Label className="mb-2 block">{label}</Label>
        <Select 
          key={selectKey ? `${selectKey}-${formResetKey}` : `select-${formResetKey}`}
          value={selectValue} 
          onValueChange={onValueChange}
          onOpenChange={(open) => {
            // When dropdown closes, refocus the trigger to maintain focus state for tab navigation
            if (!open) {
              // Use requestAnimationFrame to ensure DOM is updated after dropdown closes
              requestAnimationFrame(() => {
                // Find the trigger that was just closed and refocus it
                const activeElement = document.activeElement;
                const triggers = document.querySelectorAll('[data-slot="select-trigger"]');
                // Find the trigger that matches the current select
                const currentTrigger = Array.from(triggers).find(trigger => {
                  const select = trigger.closest('[role="combobox"]');
                  return select && select.getAttribute('aria-expanded') === 'false';
                }) as HTMLElement;
                if (currentTrigger) {
                  currentTrigger.focus();
                }
              });
            }
          }}
        >
          <SelectTrigger 
            className="w-full"
            tabIndex={0}
          >
            <SelectValue placeholder={placeholder} />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.id} value={option.name}>
                {option.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  };

  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);

  const WIZARD_STEPS = [
    { id: 1 as const, label: "Origin & Destination" },
    { id: 2 as const, label: "Package Details" },
    { id: 3 as const, label: "Service Selection" },
    { id: 4 as const, label: "Review & Confirm" },
  ];

  const handleNextStep = () => {
    if (currentStep === 1) {
      if (!form.senderName.trim()) {
        toast.error("Please select or enter Sender / Origin customer");
        return;
      }
      if (!form.recipientName.trim()) {
        toast.error("Please select or enter Recipient / Destination customer");
        return;
      }
      setCurrentStep(2);
      return;
    }
    if (currentStep === 2) {
      if (packages.length === 0 || totals.weight <= 0) {
        toast.error("Please enter package weight before continuing");
        return;
      }
      setCurrentStep(3);
      return;
    }
    if (currentStep === 3) {
      setCurrentStep(4);
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-8 lg:px-10 py-4 sm:py-5 text-foreground">
      <form
        onSubmit={(e) => {
          if (currentStep < 4) {
            e.preventDefault();
            handleNextStep();
            return;
          }
          handleSubmit(e);
        }}
      >
        {/* Record shipment header */}
        <div className="flex items-center justify-between gap-2 mb-5 sm:mb-6">
          <div className="flex items-center gap-2">
            <FaBoxOpen className="text-base text-primary" />
            <h1 className="text-base sm:text-lg font-semibold">
              {editId ? "Edit shipment" : "Add shipment"}
            </h1>
          </div>
          <Button
            type="button"
            onClick={() => setShowBulkUpload(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1 h-7 rounded-lg transition-colors duration-200 bg-linear-to-r from-blue-500 to-cyan-600 text-white hover:from-blue-600 hover:to-cyan-700 text-xs font-medium"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import shipment</span>
          </Button>
        </div>

        {/* 4-Step Wizard Stepper */}
        <div className="mb-5 sm:mb-6 px-2 sm:px-4">
          <div className="relative flex items-start justify-between max-w-4xl mx-auto">
            <div
              className="absolute top-3.5 left-6 right-6 h-0.5 bg-slate-200 dark:bg-zinc-800 -z-0"
              aria-hidden="true"
            />
            {WIZARD_STEPS.map((step) => {
              const isActive = currentStep === step.id;
              const isCompleted = currentStep > step.id;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => {
                    if (step.id <= currentStep) {
                      setCurrentStep(step.id);
                    } else if (step.id === currentStep + 1) {
                      handleNextStep();
                    }
                  }}
                  className="relative z-10 flex flex-col items-center gap-1 group cursor-pointer bg-transparent"
                >
                  <span
                    className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                      isActive
                        ? "bg-blue-600 text-white shadow-md ring-4 ring-blue-100 dark:ring-blue-950/60"
                        : isCompleted
                          ? "bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-300 dark:border-blue-800"
                          : "bg-white dark:bg-zinc-900 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-zinc-700"
                    }`}
                  >
                    {isCompleted ? <Check className="w-3.5 h-3.5" /> : step.id}
                  </span>
                  <span
                    className={`text-[11px] sm:text-xs font-semibold text-center whitespace-nowrap ${
                      isActive
                        ? "text-blue-600 dark:text-sky-400"
                        : isCompleted
                          ? "text-slate-700 dark:text-slate-200"
                          : "text-slate-400 dark:text-slate-500"
                    }`}
                  >
                    {step.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* STEP 1: Origin & Destination */}
        {currentStep === 1 && (
          <>
        {/* Origin & Destination Section (Step 1) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 mb-2">
          {/* Origin Card */}
          <Card className="bg-card border border-border shadow-sm rounded-2xl">
            <CardContent className="p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800/70 flex items-center justify-center text-blue-600 dark:text-sky-400">
                    <MapPin className="w-3.5 h-3.5" />
                  </span>
                  <span className="text-sm font-semibold text-foreground">Origin</span>
                </div>
                <AddCustomerDialog
                  triggerLabel={
                    <span className="inline-flex items-center gap-1.5">
                      <PlusCircle className="w-4 h-4 shrink-0" />
                      <span>Add Customer</span>
                    </span>
                  }
                  onSuccess={() => {
                    if (senderQuery.length >= 2) {
                      fetch(`/api/search/customers?query=${encodeURIComponent(senderQuery)}`)
                        .then((res) => res.json())
                        .then((data) => {
                          if (Array.isArray(data)) setSenderResults(data);
                        })
                        .catch((err) => console.error("Error refreshing senders:", err));
                    }
                  }}
                />
              </div>

              <div>
                <Label className="mb-0.5 block text-[11px] font-medium">Search customer</Label>
                <PartyCombobox
                  selected={selectedSender}
                  results={senderResults}
                  draft={senderSearchDraft}
                  onDraftChange={setSenderSearchDraft}
                  open={senderDropdownOpen}
                  onOpenChange={(open) => {
                    setSenderDropdownOpen(open);
                    if (open) setSenderSearchDraft("");
                  }}
                  searchRef={senderSearchRef}
                  placeholder="Search by name, company, email, phone..."
                  searchPlaceholder="Search by name, company, email, phone..."
                  onSelect={(sender) => {
                    setSelectedSender(sender);
                    const chosenName = sender.Company || sender.PersonName || "";
                    setSenderQuery(chosenName);
                    setForm((prev) => ({
                      ...prev,
                      senderName: chosenName,
                      senderAddress: sender.Address || "",
                    }));
                  }}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <Label className="mb-0.5 block text-[11px] font-medium">Full Name *</Label>
                  <Input
                    className="h-8 text-xs"
                    value={form.senderName}
                    placeholder="Full Name"
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((prev) => ({ ...prev, senderName: val }));
                      setSelectedSender((prev) =>
                        prev
                          ? { ...prev, Company: val, PersonName: val }
                          : { id: -1, Company: val, PersonName: val, Address: form.senderAddress, Country: "", State: "", City: "", Zip: "" }
                      );
                    }}
                  />
                </div>
                <div>
                  <Label className="mb-0.5 block text-[11px] font-medium">Phone *</Label>
                  <Input
                    className="h-8 text-xs"
                    value={selectedSender?.Phone || ""}
                    placeholder="+923001234567"
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedSender((prev) =>
                        prev
                          ? { ...prev, Phone: val }
                          : { id: -1, Company: form.senderName, Phone: val, Address: form.senderAddress, Country: "", State: "", City: "", Zip: "" }
                      );
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="sm:col-span-2">
                  <Label className="mb-0.5 block text-[11px] font-medium">Address *</Label>
                  <Input
                    className="h-8 text-xs"
                    value={selectedSender?.Address ?? form.senderAddress}
                    placeholder="Address"
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((prev) => ({ ...prev, senderAddress: val }));
                      setSelectedSender((prev) =>
                        prev
                          ? { ...prev, Address: val }
                          : { id: -1, Company: form.senderName, Address: val, Country: "", State: "", City: "", Zip: "" }
                      );
                    }}
                  />
                </div>
                <div>
                  <Label className="mb-0.5 block text-[11px] font-medium">Zip Code</Label>
                  <Input
                    className="h-8 text-xs"
                    value={selectedSender?.Zip || ""}
                    placeholder="Zip Code"
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedSender((prev) =>
                        prev
                          ? { ...prev, Zip: val }
                          : { id: -1, Company: form.senderName, Address: form.senderAddress, Country: "", State: "", City: "", Zip: val }
                      );
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <Label className="mb-0.5 block text-[11px] font-medium">Country *</Label>
                  <CountryFlagSelect
                    value={selectedSender?.Country || ""}
                    onValueChange={(val) => {
                      setSelectedSender((prev) =>
                        prev
                          ? { ...prev, Country: val, State: "", City: "" }
                          : { id: -1, Company: form.senderName, Address: form.senderAddress, Country: val, State: "", City: "", Zip: "" }
                      );
                    }}
                    placeholder="Select country"
                  />
                </div>
                <div>
                  <Label className="mb-1.5 block text-xs font-medium">State/Province *</Label>
                  <StateSelect
                    countryCode={selectedSender?.Country || ""}
                    value={selectedSender?.State || ""}
                    onValueChange={(val) => {
                      setSelectedSender((prev) =>
                        prev
                          ? { ...prev, State: val, City: "" }
                          : { id: -1, Company: form.senderName, Address: form.senderAddress, Country: "", State: val, City: "", Zip: "" }
                      );
                    }}
                    disabled={!selectedSender?.Country}
                    placeholder="State/Province"
                  />
                </div>
                <div>
                  <Label className="mb-1.5 block text-xs font-medium">City *</Label>
                  <CitySelect
                    countryCode={selectedSender?.Country || ""}
                    stateCode={selectedSender?.State || ""}
                    value={selectedSender?.City || ""}
                    onValueChange={(val) => {
                      setSelectedSender((prev) =>
                        prev
                          ? { ...prev, City: val }
                          : { id: -1, Company: form.senderName, Address: form.senderAddress, Country: "", State: "", City: val, Zip: "" }
                      );
                    }}
                    disabled={!selectedSender?.State}
                    placeholder="Select city"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Destination Card */}
          <Card className="bg-card border border-border shadow-sm rounded-2xl">
            <CardContent className="p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-purple-50 dark:bg-purple-950/60 border border-purple-200/80 dark:border-purple-800/70 flex items-center justify-center text-purple-600 dark:text-purple-400">
                    <MapPin className="w-3.5 h-3.5" />
                  </span>
                  <span className="text-sm font-semibold text-foreground">Destination</span>
                </div>
                <AddRecipientDialog
                  triggerLabel={
                    <span className="inline-flex items-center gap-1.5">
                      <PlusCircle className="w-4 h-4 shrink-0" />
                      <span>Add Recipient</span>
                    </span>
                  }
                  onSuccess={() => {
                    if (recipientQuery.length >= 2) {
                      fetch(`/api/search/recipients?query=${encodeURIComponent(recipientQuery)}`)
                        .then((res) => res.json())
                        .then((data) => {
                          if (Array.isArray(data)) setRecipientResults(data);
                        })
                        .catch((err) => console.error("Error refreshing recipients:", err));
                    }
                  }}
                />
              </div>

              <div>
                <Label className="mb-0.5 block text-[11px] font-medium">Search recipient</Label>
                <PartyCombobox
                  selected={selectedRecipient}
                  results={recipientResults}
                  draft={recipientSearchDraft}
                  onDraftChange={setRecipientSearchDraft}
                  open={recipientDropdownOpen}
                  onOpenChange={(open) => {
                    setRecipientDropdownOpen(open);
                    if (open) setRecipientSearchDraft("");
                  }}
                  searchRef={recipientSearchRef}
                  placeholder="Search by name, company, email, phone..."
                  searchPlaceholder="Search by name, company, email, phone..."
                  onSelect={(recipient) => {
                    setSelectedRecipient(recipient);
                    const chosenName = recipient.Company || recipient.PersonName || "";
                    setRecipientQuery(chosenName);
                    setForm((prev) => ({
                      ...prev,
                      recipientName: chosenName,
                      recipientAddress: recipient.Address || "",
                    }));
                  }}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <Label className="mb-0.5 block text-[11px] font-medium">Full Name *</Label>
                  <Input
                    className="h-8 text-xs"
                    value={form.recipientName}
                    placeholder="Full Name"
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((prev) => ({ ...prev, recipientName: val }));
                      setSelectedRecipient((prev) =>
                        prev
                          ? { ...prev, Company: val, PersonName: val }
                          : { id: -1, Company: val, PersonName: val, Address: form.recipientAddress, Country: "", State: "", City: "", Zip: "" }
                      );
                    }}
                  />
                </div>
                <div>
                  <Label className="mb-0.5 block text-[11px] font-medium">Phone *</Label>
                  <Input
                    className="h-8 text-xs"
                    value={selectedRecipient?.Phone || ""}
                    placeholder="+966501234567"
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedRecipient((prev) =>
                        prev
                          ? { ...prev, Phone: val }
                          : { id: -1, Company: form.recipientName, Phone: val, Address: form.recipientAddress, Country: "", State: "", City: "", Zip: "" }
                      );
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="sm:col-span-2">
                  <Label className="mb-0.5 block text-[11px] font-medium">Address *</Label>
                  <Input
                    className="h-8 text-xs"
                    value={selectedRecipient?.Address ?? form.recipientAddress}
                    placeholder="Address"
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((prev) => ({ ...prev, recipientAddress: val }));
                      setSelectedRecipient((prev) =>
                        prev
                          ? { ...prev, Address: val }
                          : { id: -1, Company: form.recipientName, Address: val, Country: "", State: "", City: "", Zip: "" }
                      );
                    }}
                  />
                </div>
                <div>
                  <Label className="mb-0.5 block text-[11px] font-medium">Zip Code</Label>
                  <Input
                    className="h-8 text-xs"
                    value={selectedRecipient?.Zip || ""}
                    placeholder="Zip Code"
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedRecipient((prev) =>
                        prev
                          ? { ...prev, Zip: val }
                          : { id: -1, Company: form.recipientName, Address: form.recipientAddress, Country: "", State: "", City: "", Zip: val }
                      );
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <Label className="mb-0.5 block text-[11px] font-medium">Country *</Label>
                  <CountryFlagSelect
                    value={selectedRecipient?.Country || ""}
                    onValueChange={(val) => {
                      setSelectedRecipient((prev) =>
                        prev
                          ? { ...prev, Country: val, State: "", City: "" }
                          : { id: -1, Company: form.recipientName, Address: form.recipientAddress, Country: val, State: "", City: "", Zip: "" }
                      );
                    }}
                    placeholder="Select country"
                  />
                </div>
                <div>
                  <Label className="mb-1.5 block text-xs font-medium">State/Province *</Label>
                  <StateSelect
                    countryCode={selectedRecipient?.Country || ""}
                    value={selectedRecipient?.State || ""}
                    onValueChange={(val) => {
                      setSelectedRecipient((prev) =>
                        prev
                          ? { ...prev, State: val, City: "" }
                          : { id: -1, Company: form.recipientName, Address: form.recipientAddress, Country: "", State: val, City: "", Zip: "" }
                      );
                    }}
                    disabled={!selectedRecipient?.Country}
                    placeholder="State/Province"
                  />
                </div>
                <div>
                  <Label className="mb-1.5 block text-xs font-medium">City *</Label>
                  <CitySelect
                    countryCode={selectedRecipient?.Country || ""}
                    stateCode={selectedRecipient?.State || ""}
                    value={selectedRecipient?.City || ""}
                    onValueChange={(val) => {
                      setSelectedRecipient((prev) =>
                        prev
                          ? { ...prev, City: val }
                          : { id: -1, Company: form.recipientName, Address: form.recipientAddress, Country: "", State: "", City: val, Zip: "" }
                      );
                    }}
                    disabled={!selectedRecipient?.State}
                    placeholder="Select city"
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
          </>
        )}

        {/* STEP 3: Service Selection (Shipping Info + Rate & Taxes) */}
        {currentStep === 3 && (
          <>
        {/* Shipping Information Section */}
        <Card className="bg-card border border-border shadow-sm mb-2">
          <CardContent className="p-2.5">
            <div className="flex items-center gap-2 mb-1.5">
              <FaTruck className="text-primary text-sm" />
              <span className="font-medium text-xs sm:text-sm">Shipping information:</span>
            </div>

            {/* All selects in one row */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
              {renderSelect(
                "Shipping Mode",
                "Select shipping mode",
                shippingModes,
                form.shippingMode,
                (value) => handleSelect("shippingMode", value),
                "shippingMode"
              )}
              {renderSelect(
                "Incoterm",
                "Select incoterm",
                INCOTERM_OPTIONS,
                form.incoterm,
                (value) => handleSelect("incoterm", value),
                "incoterm"
              )}
              {renderSelect(
                "Type of Packaging",
                "Select packaging type",
                packagingTypes,
                form.packaging,
                (value) => handleSelect("packaging", value),
                "packaging"
              )}
              {renderSelect(
                "Vendor",
                "Select vendor",
                vendors,
                form.vendor,
                (value) => handleSelect("vendor", value),
                "vendor"
              )}
              {renderSelect(
                "Service Mode",
                "Select service mode",
                serviceModes,
                form.serviceMode,
                (value) => handleSelect("serviceMode", value),
                "serviceMode"
              )}
              {renderSelect(
                "Status",
                "Select status",
                deliveryStatuses,
                form.deliveryStatus,
                (value) => handleSelect("deliveryStatus", value),
                "deliveryStatus"
              )}
            </div>
          </CardContent>
        </Card>
          </>
        )}

        {/* STEP 2: Package Details */}
        {currentStep === 2 && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-start mb-2">
            {/* Left: Package Boxes */}
            <div className="lg:col-span-8 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-orange-50 dark:bg-orange-950/50 border border-orange-200 dark:border-orange-800/70 flex items-center justify-center text-orange-600 dark:text-orange-400">
                    <FaBoxOpen className="w-3.5 h-3.5" />
                  </span>
                  <h2 className="text-sm sm:text-base font-semibold">Package Details</h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    onClick={addPackage}
                    className="h-8 inline-flex items-center gap-1.5 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add box</span>
                  </Button>
                </div>
              </div>

              {packages.map((pkg, idx) => {
                const isCollapsed = !!collapsedBoxes[pkg.id];
                const m = computeBoxMetrics(pkg, weightUnit, dimUnit);
                const hasItems = (pkg.items?.length || 0) > 0;

                return (
                  <Card key={pkg.id} className="bg-card border border-border shadow-sm rounded-2xl">
                    <CardContent className="p-2.5 sm:p-3 space-y-2">
                      {/* Box Header */}
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-border/70">
                        <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                          <span className="font-semibold text-foreground">Box {idx + 1}</span>
                          <span className="text-muted-foreground tabular-nums">
                            {pkg.weight || 0} {weightUnit} · {pkg.length || 0}×{pkg.width || 0}×{pkg.height || 0} {dimUnit} ·{" "}
                            Vol: {m.displayWeightVol.toFixed(2)} {weightUnit} · CBM: {m.cbm.toFixed(4)} · Chargeable: {m.displayChargeable.toFixed(2)} {weightUnit}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {packages.length > 1 && (
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() => removePackage(pkg.id)}
                              className="h-7 w-7 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                              aria-label="Remove box"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => toggleBoxCollapse(pkg.id)}
                            className="h-7 w-7"
                            aria-label="Toggle box details"
                          >
                            {isCollapsed ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronUp className="w-4 h-4" />
                            )}
                          </Button>
                        </div>
                      </div>

                      {!isCollapsed && (
                        <>
                          {/* Row 1: Weight, Weight Unit, Pieces, Declared Value */}
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            <div>
                              <Label className="mb-1.5 block text-xs font-medium">
                                Weight ({weightUnit})
                              </Label>
                              <Input
                                type="number"
                                step="0.5"
                                min="0"
                                value={pkg.weight}
                                onChange={(e) =>
                                  updatePackage(pkg.id, "weight", parseFloat(e.target.value) || 0)
                                }
                              />
                            </div>
                            <div>
                              <Label className="mb-1.5 block text-xs font-medium">Unit</Label>
                              <Select
                                value={weightUnit}
                                onValueChange={(v) => setWeightUnit(v as WeightUnit)}
                              >
                                <SelectTrigger className="w-full bg-card text-xs font-semibold">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="kg">Kgs (kg)</SelectItem>
                                  <SelectItem value="lbs">LBS (lbs)</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            <div>
                              <Label className="mb-1 block text-xs font-medium">
                                Pieces (Boxes)
                              </Label>
                              <Input
                                type="number"
                                min="1"
                                value={pkg.amount || 1}
                                readOnly
                                className="bg-muted tabular-nums"
                                title="Pieces count equals number of boxes; click + Add box to add more"
                              />
                            </div>
                            <div>
                              <Label className="mb-1.5 block text-xs font-medium">
                                Declared Value ({declaredCurrency})
                              </Label>
                              <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
                                  {declaredCurrencySymbol.trim()}
                                </span>
                                <Input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={pkg.decValue}
                                  readOnly={hasItems}
                                  className={`pl-9 ${hasItems ? "bg-muted" : ""}`}
                                  onChange={(e) =>
                                    updatePackage(
                                      pkg.id,
                                      "decValue",
                                      parseFloat(e.target.value) || 0
                                    )
                                  }
                                />
                              </div>
                            </div>
                          </div>

                          {/* Row 2: L, W, H, Measurement Unit, Volumetric Weight, CBM */}
                          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
                            <div>
                              <Label className="mb-1.5 block text-xs font-medium">
                                Length ({dimUnit})
                              </Label>
                              <Input
                                type="number"
                                min="0"
                                value={pkg.length}
                                onChange={(e) =>
                                  updatePackage(pkg.id, "length", parseFloat(e.target.value) || 0)
                                }
                              />
                            </div>
                            <div>
                              <Label className="mb-1.5 block text-xs font-medium">
                                Width ({dimUnit})
                              </Label>
                              <Input
                                type="number"
                                min="0"
                                value={pkg.width}
                                onChange={(e) =>
                                  updatePackage(pkg.id, "width", parseFloat(e.target.value) || 0)
                                }
                              />
                            </div>
                            <div>
                              <Label className="mb-1.5 block text-xs font-medium">
                                Height ({dimUnit})
                              </Label>
                              <Input
                                type="number"
                                min="0"
                                value={pkg.height}
                                onChange={(e) =>
                                  updatePackage(pkg.id, "height", parseFloat(e.target.value) || 0)
                                }
                              />
                            </div>
                            <div>
                              <Label className="mb-1.5 block text-xs font-medium">Unit</Label>
                              <Select
                                value={dimUnit}
                                onValueChange={(v) => setDimUnit(v as DimUnit)}
                              >
                                <SelectTrigger className="w-full bg-card text-xs font-semibold">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="cm">cm</SelectItem>
                                  <SelectItem value="in">Inches (in)</SelectItem>
                                  <SelectItem value="ft">Feet (ft)</SelectItem>
                                  <SelectItem value="m">Meter (m)</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            <div>
                              <Label
                                className="mb-1.5 block text-xs font-medium"
                                title="(L_cm × W_cm × H_cm) / 5000"
                              >
                                Volumetric ({weightUnit})
                              </Label>
                              <Input
                                value={m.displayWeightVol.toFixed(2)}
                                readOnly
                                className="bg-muted tabular-nums"
                                title="Formula: (L_cm × W_cm × H_cm) / 5000"
                              />
                            </div>
                            <div>
                              <Label
                                className="mb-1.5 block text-xs font-medium"
                                title="(L_cm × W_cm × H_cm × Pieces) / 1,000,000"
                              >
                                CBM (m³)
                              </Label>
                              <Input
                                value={m.cbm.toFixed(4)}
                                readOnly
                                className="bg-muted tabular-nums"
                                title="Formula: (L_cm × W_cm × H_cm × Pieces) / 1,000,000"
                              />
                            </div>
                          </div>

                          {/* Merged HS Code & Items (optional) in Single Row */}
                          <div className="pt-2 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-foreground">
                                Item Description &amp; HS Code - Auto Calculates Declared Value
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => addPackageItem(pkg.id)}
                                className="h-7 text-xs font-bold inline-flex items-center gap-1 bg-blue-600 hover:bg-blue-700 text-white shadow-sm"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Add item</span>
                              </Button>
                            </div>

                            <div className="hidden sm:grid sm:grid-cols-12 gap-2 px-2 text-[11px] font-semibold text-muted-foreground">
                              <div className="col-span-1 text-center">Qty</div>
                              <div className="col-span-3">Item Description</div>
                              <div className="col-span-2">HS Code</div>
                              <div className="col-span-2">Unit Value</div>
                              <div className="col-span-2 text-center">Currency</div>
                              <div className="col-span-1 text-right">Total</div>
                              <div className="col-span-1" />
                            </div>

                            {!hasItems && (
                              <div className="grid grid-cols-12 gap-2 items-center rounded-lg border border-border/80 bg-muted/20 p-2">
                                <div className="col-span-3 sm:col-span-1">
                                  <Input
                                    type="number"
                                    min="1"
                                    value={pkg.itemQty ?? 1}
                                    onChange={(e) => {
                                      const nextQty = Math.max(1, parseInt(e.target.value) || 1);
                                      setPackages((prev) =>
                                        prev.map((p) => {
                                          if (p.id !== pkg.id) return p;
                                          const curQty = p.itemQty ?? 1;
                                          const uVal =
                                            p.unitValue !== undefined
                                              ? p.unitValue
                                              : curQty > 0
                                                ? (p.decValue || 0) / curQty
                                                : 0;
                                          return {
                                            ...p,
                                            itemQty: nextQty,
                                            decValue: Math.round(nextQty * uVal * 100) / 100,
                                          };
                                        })
                                      );
                                    }}
                                    className="h-8 text-xs text-center"
                                  />
                                </div>
                                <div className="col-span-9 sm:col-span-3">
                                  <Input
                                    value={pkg.packageDescription}
                                    placeholder="Item description (auto-matches HS)"
                                    onChange={(e) =>
                                      updatePackage(pkg.id, "packageDescription", e.target.value)
                                    }
                                    className="h-8 text-xs"
                                  />
                                </div>
                                <div className="col-span-6 sm:col-span-2">
                                  <Input
                                    value={pkg.hsCode || ""}
                                    placeholder="HS Code"
                                    onChange={(e) =>
                                      updatePackage(pkg.id, "hsCode", e.target.value)
                                    }
                                    className="h-8 text-xs"
                                  />
                                </div>
                                <div className="col-span-6 sm:col-span-2">
                                  <Input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={
                                      pkg.unitValue !== undefined
                                        ? pkg.unitValue
                                        : (pkg.itemQty ?? 1) > 0 && pkg.decValue > 0
                                          ? Number((pkg.decValue / (pkg.itemQty ?? 1)).toFixed(2))
                                          : 0
                                    }
                                    placeholder="Unit Value"
                                    onChange={(e) => {
                                      const nextUnitVal = parseFloat(e.target.value) || 0;
                                      setPackages((prev) =>
                                        prev.map((p) => {
                                          if (p.id !== pkg.id) return p;
                                          const qty = Math.max(1, p.itemQty ?? 1);
                                          return {
                                            ...p,
                                            unitValue: nextUnitVal,
                                            decValue: Math.round(qty * nextUnitVal * 100) / 100,
                                          };
                                        })
                                      );
                                    }}
                                    className="h-8 text-xs"
                                  />
                                </div>
                                <div className="col-span-6 sm:col-span-2">
                                  <Select value={declaredCurrency} onValueChange={setDeclaredCurrency}>
                                    <SelectTrigger className="h-8 w-full bg-card text-xs font-semibold">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {DECLARED_CURRENCIES.map((c) => (
                                        <SelectItem key={c.code} value={c.code}>
                                          {c.code} ({c.symbol.trim()})
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>
                                <div className="col-span-6 sm:col-span-2 text-right text-xs font-semibold tabular-nums">
                                  {declaredCurrencySymbol}
                                  {Number(pkg.decValue || 0).toFixed(2)}
                                </div>
                              </div>
                            )}

                            {(pkg.items || []).map((item) => {
                              const lineTotal =
                                (Number(item.qty) || 0) * (Number(item.unitValue) || 0);
                              return (
                                <div
                                  key={item.id}
                                  className="grid grid-cols-12 gap-2 items-center rounded-lg border border-border/80 bg-muted/20 p-2"
                                >
                                  <div className="col-span-3 sm:col-span-1">
                                    <Input
                                      type="number"
                                      min="1"
                                      value={item.qty}
                                      placeholder="Qty"
                                      onChange={(e) =>
                                        updatePackageItem(
                                          pkg.id,
                                          item.id,
                                          "qty",
                                          Math.max(1, parseInt(e.target.value) || 1)
                                        )
                                      }
                                      className="h-8 text-xs text-center"
                                    />
                                  </div>
                                  <div className="col-span-9 sm:col-span-3">
                                    <Input
                                      value={item.description}
                                      placeholder="Item description (auto-matches HS)"
                                      onChange={(e) =>
                                        updatePackageItem(
                                          pkg.id,
                                          item.id,
                                          "description",
                                          e.target.value
                                        )
                                      }
                                      className="h-8 text-xs"
                                    />
                                  </div>
                                  <div className="col-span-6 sm:col-span-2">
                                    <Input
                                      value={item.hsCode ?? pkg.hsCode ?? ""}
                                      placeholder="HS Code"
                                      onChange={(e) =>
                                        updatePackageItem(
                                          pkg.id,
                                          item.id,
                                          "hsCode",
                                          e.target.value
                                        )
                                      }
                                      className="h-8 text-xs"
                                    />
                                  </div>
                                  <div className="col-span-6 sm:col-span-2">
                                    <Input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      value={item.unitValue}
                                      placeholder="Unit Value"
                                      onChange={(e) =>
                                        updatePackageItem(
                                          pkg.id,
                                          item.id,
                                          "unitValue",
                                          parseFloat(e.target.value) || 0
                                        )
                                      }
                                      className="h-8 text-xs"
                                    />
                                  </div>
                                  <div className="col-span-5 sm:col-span-2">
                                    <Select value={declaredCurrency} onValueChange={setDeclaredCurrency}>
                                      <SelectTrigger className="h-8 w-full bg-card text-xs font-semibold">
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        {DECLARED_CURRENCIES.map((c) => (
                                          <SelectItem key={c.code} value={c.code}>
                                            {c.code} ({c.symbol.trim()})
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  </div>
                                  <div className="col-span-5 sm:col-span-1 text-right text-xs font-semibold tabular-nums text-foreground">
                                    {declaredCurrencySymbol}
                                    {lineTotal.toFixed(2)}
                                  </div>
                                  <div className="col-span-2 sm:col-span-1 flex justify-end">
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="ghost"
                                      onClick={() => removePackageItem(pkg.id, item.id)}
                                      className="h-7 w-7 text-red-500 hover:text-red-600"
                                      aria-label="Remove item"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </Button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            {/* Right: Summary Sidebar */}
            <div className="lg:col-span-4">
              <Card className="bg-card border border-border shadow-sm rounded-2xl">
                <CardContent className="p-3 sm:p-4 space-y-2.5">
                  <h3 className="text-sm sm:text-base font-semibold text-foreground">Summary</h3>

                  <div className="rounded-xl bg-muted/50 border border-border/70 p-2.5 space-y-0.5 text-[11px] text-muted-foreground">
                    <p className="font-bold uppercase tracking-wider text-[10px] text-foreground/80">
                      Configuration
                    </p>
                    <p>Volumetric divisor: 5000 (L_cm × W_cm × H_cm) / 5000</p>
                    <p>CBM formula: (L_cm × W_cm × H_cm × Pcs) / 1,000,000</p>
                    <p>Units: {weightUnit === "kg" ? "Kilograms (kg)" : "Pounds (lbs)"} / {dimUnit}</p>
                    <p>Declared Currency: {declaredCurrency} ({declaredCurrencySymbol.trim()})</p>
                  </div>

                  <div className="space-y-2.5 text-xs">
                    <p className="font-bold uppercase tracking-wider text-[10px] text-muted-foreground">
                      Weight &amp; Volume Calculation
                    </p>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Physical Weight:</span>
                      <span className="font-semibold tabular-nums">
                        {totals.displayPhysicalWeight.toFixed(2)} {weightUnit}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Volumetric Weight:</span>
                      <span className="font-semibold tabular-nums">
                        {totals.displayWeightVol.toFixed(2)} {weightUnit}
                      </span>
                    </div>

                    <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900/50 p-3 space-y-1.5">
                      {packages.map((p, i) => {
                        const m = computeBoxMetrics(p, weightUnit, dimUnit);
                        return (
                          <div key={p.id} className="space-y-0.5 text-[11px]">
                            <div className="flex items-center justify-between font-medium text-foreground">
                              <span>
                                Box {i + 1} ({p.length || 0}×{p.width || 0}×{p.height || 0} {dimUnit}):
                              </span>
                              <span className="tabular-nums">
                                {m.displayWeightVol.toFixed(2)} {weightUnit}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-muted-foreground">
                              <span>CBM (×{p.amount || 1} pcs):</span>
                              <span className="tabular-nums">{m.cbm.toFixed(4)} m³</span>
                            </div>
                          </div>
                        );
                      })}
                      <div className="pt-1 border-t border-blue-200/70 dark:border-blue-800/50 flex items-center justify-between font-semibold text-foreground">
                        <span>Max (Physical vs Volumetric):</span>
                        <span className="tabular-nums">
                          {totals.displayChargeableWeight.toFixed(2)} {weightUnit}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="font-semibold text-sm text-foreground">
                        Chargeable weight:
                      </span>
                      <span className="font-bold text-sm text-blue-600 dark:text-sky-400 tabular-nums">
                        {totals.displayChargeableWeight.toFixed(2)} {weightUnit}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Total CBM:</span>
                      <span className="font-semibold tabular-nums">{totals.cbm.toFixed(4)} m³</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Pieces:</span>
                      <span className="font-semibold tabular-nums">{totals.amount}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Declared Value:</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {declaredCurrencySymbol}
                        {totals.decValue.toFixed(2)} {declaredCurrency}
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* STEP 3 CONTINUED: Rate & Taxes (shown inside Step 3) */}
        {currentStep === 3 && (
        <Card className="bg-card border border-border shadow-sm mb-2">
          <CardContent className="p-2.5">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 mb-2">
              <div className="flex items-center gap-2">
                <FaFileInvoice className="text-primary text-sm" />
                <span className="font-medium text-xs sm:text-sm">Rate & Taxes information</span>
              </div>
              <span className="flex items-center gap-2 ml-0 sm:ml-auto">
                <Label className="mr-1 text-xs font-medium">Manual Rate</Label>
                <Switch
                  checked={form.manualRate}
                  onCheckedChange={(checked) => {
                    setForm((prev) => ({ ...prev, manualRate: !!checked }));
                    if (!checked) {
                      calculateRate();
                    }
                  }}
                  className="data-[state=checked]:bg-blue-600 data-[state=checked]:border-blue-600"
                />
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              <div>
                <Label className="mb-0.5 block text-[11px]">Price kg</Label>
                <Input
                  name="price"
                  value={form.price}
                  className="w-full h-8 text-sm"
                  onChange={handleChange}
                />
              </div>
              <div>
                <Label className="mb-1 block text-xs">Discount %</Label>
                <Input
                  name="discount"
                  value={form.discount}
                  className="w-full h-8 text-sm"
                  onChange={handleChange}
                />
              </div>
              <div>
                <Label className="mb-1 block text-xs">Fuel surcharge</Label>
                <Input
                  name="fuelSurcharge"
                  value={form.fuelSurcharge}
                  className="w-full h-8 text-sm"
                  onChange={handleChange}
                />
              </div>
              <div>
                <Label className="mb-1 block text-xs">Shipping Insurance %</Label>
                <Input
                  name="insurance"
                  value={form.insurance}
                  className="w-full h-8 text-sm"
                  onChange={handleChange}
                />
              </div>
              <div>
                <Label className="mb-1 block text-xs">Customs Duties %</Label>
                <Input
                  name="customs"
                  value={form.customs}
                  className="w-full h-8 text-sm"
                  onChange={handleChange}
                />
              </div>
              <div>
                <Label className="mb-1 block text-xs">Tax %</Label>
                <Input
                  name="tax"
                  value={form.tax}
                  className="w-full h-8 text-sm"
                  onChange={handleChange}
                />
              </div>
              <div>
                <Label className="mb-1 block text-xs">Declared value %</Label>
                <Input
                  name="declaredValue"
                  value={form.declaredValue}
                  className="w-full h-8 text-sm"
                  onChange={handleChange}
                />
              </div>
              <div>
                <Label className="mb-1 block text-xs">Reissue</Label>
                <Input
                  name="reissue"
                  value={form.reissue}
                  className="w-full h-8 text-sm"
                  onChange={handleChange}
                />
              </div>
              <div>
                <Label className="mb-1 block text-xs">
                  Fixed charge <span className="text-[11px] text-gray-500">(Auto)</span>
                </Label>
                <Input
                  name="fixedCharge"
                  value={form.fixedCharge}
                  className="w-full h-8 text-sm bg-gray-50 cursor-not-allowed"
                  readOnly
                  disabled
                />
              </div>
              <div>
                <Label className="mb-1 block text-xs">Profit %</Label>
                <Input
                  name="profitPercentage"
                  value={form.profitPercentage}
                  className="w-full h-8 text-sm"
                  onChange={handleChange}
                  placeholder="0"
                />
              </div>
              {form.manualRate && (
                <div>
                  <Label className="mb-1 block text-xs">CoS (Cost of Service)</Label>
                  <Input
                    name="cos"
                    type="number"
                    step="0.01"
                    value={form.cos}
                    className="w-full h-8 text-sm"
                    onChange={handleChange}
                    placeholder="0"
                  />
                </div>
              )}
              <div>
                <Label className="mb-1 block text-xs">Payment Option</Label>
                <Select
                  value={form.paymentOption || "Manual"}
                  onValueChange={(value) => handleSelect("paymentOption", value)}
                >
                  <SelectTrigger className="w-full h-8 text-sm">
                    <SelectValue placeholder="Select payment option" />
                  </SelectTrigger>
                  <SelectContent>
                    {PAYMENT_OPTIONS.map((opt) => (
                      <SelectItem key={opt.id} value={opt.id}>
                        {opt.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 mt-2.5 pt-2.5 border-t border-border">
              <div className="flex flex-wrap items-center gap-4 text-sm">
                <div className="flex items-center gap-1.5">
                  <span className="font-medium">Subtotal</span>
                  <span className="text-green-600 font-semibold tabular-nums">
                    PKR{" "}
                    {calculatedValues.subtotal > 0
                      ? calculatedValues.subtotal.toFixed(2)
                      : "0.00"}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-medium">TOTAL</span>
                  <span className="text-green-600 font-semibold tabular-nums">
                    PKR{" "}
                    {calculatedValues.total > 0
                      ? calculatedValues.total.toFixed(2)
                      : "0.00"}
                  </span>
                </div>
              </div>
              <Button
                type="button"
                className="bg-blue-500 hover:bg-blue-600 h-8 text-xs w-full sm:w-auto"
                onClick={calculateRate}
              >
                Price list calculation
              </Button>
            </div>
          </CardContent>
        </Card>
        )}

        {/* STEP 4: Review & Confirm */}
        {currentStep === 4 && (
          <>
          {/* Shipment Info Section */}
          <div className="mb-2">
            <Card className="bg-white dark:bg-background border border-border shadow-sm">
              <CardContent className="p-2.5">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {/* List of Agencies */}
                  <div className="flex flex-col gap-2">
                    <Label className="text-sm font-medium mb-1">
                      Branch
                    </Label>
                    <Select
                      onValueChange={(value) => handleSelect("agency", value)}
                      value={form.agency || undefined}
                      key={form.agency || "agency-empty"}
                    >
                      <SelectTrigger className="bg-muted w-full">
                        <SelectValue placeholder="Select branch" />
                      </SelectTrigger>
                      <SelectContent>
                        {agencies.map((agency) => (
                          <SelectItem
                            key={agency.id}
                            value={agency.code || agency.id}
                          >
                            {agency.code || agency.id}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Office of Origin */}
                  <div className="flex flex-col gap-2">
                    <Label className="text-sm font-medium mb-1">
                      Office of Origin
                    </Label>
                    <Select
                      onValueChange={(value) => handleSelect("office", value)}
                      value={form.office || undefined}
                      key={form.office || "office-empty"}
                    >
                      <SelectTrigger className="bg-muted w-full">
                        <SelectValue placeholder="Select office" />
                      </SelectTrigger>
                      <SelectContent>
                        {offices.map((office) => (
                          <SelectItem
                            key={office.id}
                            value={office.code || office.id}
                          >
                            {office.code || office.id}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Shipment Date */}
                  <div className="flex flex-col gap-2">
                    <Label className="text-sm font-medium mb-1">
                      Shipment Date
                    </Label>
                    <Input
                      id="shipmentDate"
                      name="shipmentDate"
                      type="datetime-local"
                      ref={shipmentDateRef}
                      value={form.shipmentDate}
                      onChange={handleChange}
                      required
                      className="bg-muted"
                    />
                  </div>

                  {/* Invoice/Receipt Number */}
                  <div className="flex flex-col gap-2">
                    <Label className="text-sm font-medium mb-1">Booking #</Label>
                    <Input
                      id="invoiceNumber"
                      name="invoiceNumber"
                      value={form.invoiceNumber}
                      readOnly
                      className="bg-muted"
                      placeholder="Auto-generated"
                    />
                  </div>

                  {/* Reference Number */}
                  <div className="flex flex-col gap-2">
                    <Label className="text-sm font-medium mb-1">Reference #</Label>
                    <Input
                      id="referenceNumber"
                      name="referenceNumber"
                      value={form.referenceNumber}
                      onChange={handleChange}
                      className="bg-muted"
                      placeholder="Enter reference"
                    />
                  </div>

                  {/* Tracking ID */}
                  <div className="flex flex-col gap-2">
                    <Label className="text-sm font-medium mb-1">Tracking #</Label>
                    <Input
                      id="trackingId"
                      name="trackingId"
                      value={form.trackingId}
                      onChange={handleChange}
                      required
                      className="bg-muted"
                      placeholder="Enter tracking"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card className="bg-card border border-border shadow-sm mb-2">
            <CardContent className="p-2.5 sm:p-3 space-y-2">
              <div className="flex items-center gap-2 border-b border-border pb-1.5">
                <CheckCircle2 className="w-4 h-4 text-blue-600" />
                <div>
                  <h2 className="text-sm font-semibold">Review &amp; Confirm Shipment</h2>
                  <p className="text-[11px] text-muted-foreground">
                    Verify origin, destination, package details, service mode, and pricing before saving.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2 text-xs">
                <div className="rounded-xl border border-border p-2.5 sm:p-3 space-y-1 bg-muted/30">
                  <p className="text-xs font-bold uppercase tracking-wider text-blue-600">
                    Origin (Sender)
                  </p>
                  <p className="font-semibold">{form.senderName || "—"}</p>
                  <p className="text-xs text-muted-foreground">{form.senderAddress || "—"}</p>
                  <p className="text-xs text-muted-foreground">
                    {[selectedSender?.City, selectedSender?.State, selectedSender?.Country]
                      .filter(Boolean)
                      .join(", ") || "—"}
                  </p>
                </div>

                <div className="rounded-xl border border-border p-2.5 sm:p-3 space-y-1 bg-muted/30">
                  <p className="text-xs font-bold uppercase tracking-wider text-purple-600">
                    Destination (Recipient)
                  </p>
                  <p className="font-semibold">{form.recipientName || "—"}</p>
                  <p className="text-xs text-muted-foreground">{form.recipientAddress || "—"}</p>
                  <p className="text-xs text-muted-foreground">
                    {[selectedRecipient?.City, selectedRecipient?.State, selectedRecipient?.Country]
                      .filter(Boolean)
                      .join(", ") || "—"}
                  </p>
                </div>

                <div className="rounded-xl border border-border p-2.5 sm:p-3 space-y-1 bg-muted/30">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Booking &amp; Service
                  </p>
                  <p>
                    <span className="text-muted-foreground">Booking #:</span>{" "}
                    <span className="font-semibold">{form.invoiceNumber || "Auto-generated"}</span>
                  </p>
                  <p>
                    <span className="text-muted-foreground">Reference #:</span>{" "}
                    <span className="font-semibold">{form.referenceNumber || "—"}</span>
                  </p>
                  <p>
                    <span className="text-muted-foreground">Tracking #:</span>{" "}
                    <span className="font-semibold">{form.trackingId || "—"}</span>
                  </p>
                  <p>
                    <span className="text-muted-foreground">Mode &amp; Term:</span>{" "}
                    <span className="font-semibold">
                      {form.shippingMode || "—"} · {form.incoterm || "DDP"}
                    </span>
                  </p>
                  <p>
                    <span className="text-muted-foreground">Vendor / Service:</span>{" "}
                    <span className="font-semibold">
                      {[form.vendor, form.serviceMode, form.packaging].filter(Boolean).join(" · ") || "—"}
                    </span>
                  </p>
                </div>

                <div className="rounded-xl border border-border p-2.5 sm:p-3 space-y-1 bg-muted/30">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Packages &amp; Pricing
                  </p>
                  <p>
                    <span className="text-muted-foreground">Packages:</span>{" "}
                    <span className="font-semibold">
                      {totals.amount} pcs · {totals.weight} kg (Vol: {totals.weightVol} kg)
                    </span>
                  </p>
                  <p>
                    <span className="text-muted-foreground">Price:</span>{" "}
                    <span className="font-semibold">PKR {Number(form.price || 0).toLocaleString()}</span>
                  </p>
                  <p>
                    <span className="text-muted-foreground">Discount / Fuel / Profit:</span>{" "}
                    <span className="font-semibold">
                      {form.discount || 0}% · PKR {form.fuelSurcharge || 0} · {form.profitPercentage || 0}%
                    </span>
                  </p>
                  <p>
                    <span className="text-muted-foreground">Payment Option:</span>{" "}
                    <span className="font-semibold">{form.paymentOption || "Manual"}</span>
                  </p>
                  <p className="pt-0.5 text-sm sm:text-base font-bold text-emerald-600">
                    TOTAL: PKR{" "}
                    {(calculatedValues.total > 0
                      ? calculatedValues.total
                      : Number(form.price || 0)
                    ).toLocaleString()}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
          </>
        )}

        {/* Wizard Navigation Footer */}
        <div className="flex items-center justify-between gap-3 pt-1.5 pb-0.5 border-t border-border">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (currentStep === 1) {
                router.push("/dashboard/shipments");
              } else {
                setCurrentStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s));
              }
            }}
            className="h-8 text-xs inline-flex items-center gap-1.5"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>{currentStep === 1 ? "Back to Shipments" : "Back"}</span>
          </Button>

          <div className="flex items-center gap-2">
            {currentStep < 4 ? (
              <Button
                key="wizard-next-btn"
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  handleNextStep();
                }}
                className="h-8 text-xs bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1.5"
              >
                <span>Next Step</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            ) : (
              <Button
                key="wizard-submit-btn"
                type="submit"
                disabled={isSubmitting}
                className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{isSubmitting ? "Saving..." : editId ? "Update Shipment" : "Save Shipment"}</span>
              </Button>
            )}
          </div>
        </div>
      </form>

      {/* Import shipments modal */}
      <BulkUploadModal
        isOpen={showBulkUpload}
        onClose={() => setShowBulkUpload(false)}
      />
    </div>
  );
};

export default AddShipmentPage;
