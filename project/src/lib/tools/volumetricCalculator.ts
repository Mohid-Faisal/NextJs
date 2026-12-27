export type DimensionUnit = "cm" | "in" | "mm" | "m";
export type WeightUnit = "kg" | "lb" | "g";
export type RoundingMode = "none" | "half_kg" | "one_kg";
export type RatioPresetId =
  | "express_5000"
  | "air_6000"
  | "domestic_4000"
  | "sea_1000"
  | "custom";

export interface RatioPreset {
  id: RatioPresetId;
  label: string;
  shortLabel: string;
  divisorCm3PerKg: number;
  imperialHint: string;
  description: string;
}

export const RATIO_PRESETS: RatioPreset[] = [
  {
    id: "express_5000",
    label: "Express / Courier (1:5000)",
    shortLabel: "Express 5000",
    divisorCm3PerKg: 5000,
    imperialHint: "139 in³/lb",
    description: "DHL Express, FedEx, UPS, TNT, Aramex standard international",
  },
  {
    id: "air_6000",
    label: "Air Freight IATA (1:6000)",
    shortLabel: "Air 6000",
    divisorCm3PerKg: 6000,
    imperialHint: "166 in³/lb",
    description: "Standard commercial airline / IATA cargo ratio (1 CBM = 166.67 kg)",
  },
  {
    id: "domestic_4000",
    label: "Ground / Economy (1:4000)",
    shortLabel: "Ground 4000",
    divisorCm3PerKg: 4000,
    imperialHint: "111 in³/lb",
    description: "Strict domestic courier and road-freight dimensional ratio",
  },
  {
    id: "sea_1000",
    label: "Sea LCL W/M (1:1000)",
    shortLabel: "Sea LCL 1000",
    divisorCm3PerKg: 1000,
    imperialHint: "1 CBM = 1,000 kg",
    description: "Ocean LCL revenue-ton ratio (1 cubic meter = 1 metric ton)",
  },
];

export interface PackageLineInput {
  id: string;
  label: string;
  qty: number;
  length: number;
  width: number;
  height: number;
  actualWeight: number;
}

export interface ComputedPackageLine {
  id: string;
  label: string;
  qty: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  unitVolumeCm3: number;
  totalVolumeCm3: number;
  totalCbm: number;
  totalCft: number;
  unitActualKg: number;
  totalActualKg: number;
  unitVolKg: number;
  totalVolKg: number;
  rawChargeableKg: number;
  billedChargeableKg: number;
  billedBasis: "actual" | "volumetric" | "equal";
  densityKgPerCbm: number;
  lengthPlusGirthCm: number;
  alerts: string[];
}

export interface ModeComparisonItem {
  id: string;
  label: string;
  shortLabel: string;
  divisor: number;
  volKg: number;
  chargeableKg: number;
  billedBasis: "actual" | "volumetric" | "equal";
  estimatedCost: number | null;
}

export interface ShipmentCalculationResult {
  divisor: number;
  dimUnit: DimensionUnit;
  weightUnit: WeightUnit;
  rounding: RoundingMode;
  lines: ComputedPackageLine[];
  totalPieces: number;
  totalVolumeCm3: number;
  totalCbm: number;
  totalCft: number;
  totalActualKg: number;
  totalVolKg: number;
  rawChargeableKg: number;
  billedChargeableKg: number;
  billedBasis: "actual" | "volumetric" | "equal";
  dimFactorRatio: number;
  densityKgPerCbm: number;
  densityClass: "Dense Cargo" | "Balanced" | "Volumetric-Heavy" | "Ultra-Light";
  totalAlerts: string[];
  comparisons: ModeComparisonItem[];
  costEstimate: {
    ratePerKg: number;
    actualCost: number;
    chargeableCost: number;
    surchargeImpact: number;
    surchargePct: number;
  } | null;
}

const CM_PER_UNIT: Record<DimensionUnit, number> = {
  cm: 1,
  in: 2.54,
  mm: 0.1,
  m: 100,
};

const KG_PER_UNIT: Record<WeightUnit, number> = {
  kg: 1,
  lb: 0.45359237,
  g: 0.001,
};

export const LB_PER_KG = 2.2046226218;
export const CFT_PER_CBM = 35.3146667215;

export function toCm(value: number, unit: DimensionUnit): number {
  return Number.isFinite(value) && value > 0 ? value * CM_PER_UNIT[unit] : 0;
}

export function toKg(value: number, unit: WeightUnit): number {
  return Number.isFinite(value) && value > 0 ? value * KG_PER_UNIT[unit] : 0;
}

export function kgToLb(kg: number): number {
  return kg * LB_PER_KG;
}

export function applyRounding(value: number, mode: RoundingMode): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (mode === "half_kg") return Math.ceil(value * 2 - 1e-9) / 2;
  if (mode === "one_kg") return Math.ceil(value - 1e-9);
  return Math.round(value * 100) / 100;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function classifyDensity(
  densityKgPerCbm: number
): "Dense Cargo" | "Balanced" | "Volumetric-Heavy" | "Ultra-Light" {
  if (densityKgPerCbm >= 250) return "Dense Cargo";
  if (densityKgPerCbm >= 167) return "Balanced";
  if (densityKgPerCbm >= 80) return "Volumetric-Heavy";
  return "Ultra-Light";
}

export function getBilledBasis(
  actualKg: number,
  volKg: number
): "actual" | "volumetric" | "equal" {
  if (Math.abs(volKg - actualKg) < 0.005) return "equal";
  return volKg > actualKg ? "volumetric" : "actual";
}

export function computePackageAlerts(
  lengthCm: number,
  widthCm: number,
  heightCm: number,
  unitActualKg: number
): string[] {
  const alerts: string[] = [];
  const dims = [lengthCm, widthCm, heightCm].sort((a, b) => b - a);
  const longest = dims[0];
  const lengthPlusGirth = longest + 2 * (dims[1] + dims[2]);
  if (longest > 120) {
    alerts.push(`Oversize side (${round2(longest)} cm > 120 cm)`);
  }
  if (lengthPlusGirth > 300) {
    alerts.push(`L+G ${round2(lengthPlusGirth)} cm > 300 cm`);
  }
  if (unitActualKg > 70) {
    alerts.push(`Heavy pallet/freight (${round2(unitActualKg)} kg > 70 kg)`);
  } else if (unitActualKg > 30) {
    alerts.push(`Heavy parcel (${round2(unitActualKg)} kg > 30 kg)`);
  }
  return alerts;
}

export function calculateShipmentWeights(params: {
  packages: PackageLineInput[];
  dimUnit: DimensionUnit;
  weightUnit: WeightUnit;
  divisorCm3PerKg: number;
  rounding: RoundingMode;
  ratePerKg?: number | null;
  includeCustomComparison?: boolean;
}): ShipmentCalculationResult {
  const divisor =
    Number.isFinite(params.divisorCm3PerKg) && params.divisorCm3PerKg > 0
      ? params.divisorCm3PerKg
      : 5000;

  const lines: ComputedPackageLine[] = [];
  let totalPieces = 0;
  let totalVolumeCm3 = 0;
  let totalActualKg = 0;
  const alertSet = new Set<string>();

  for (const pkg of params.packages) {
    const qty = Math.max(0, Math.floor(Number(pkg.qty) || 0));
    if (qty <= 0) continue;

    const lengthCm = toCm(Number(pkg.length) || 0, params.dimUnit);
    const widthCm = toCm(Number(pkg.width) || 0, params.dimUnit);
    const heightCm = toCm(Number(pkg.height) || 0, params.dimUnit);
    const unitActualKg = toKg(Number(pkg.actualWeight) || 0, params.weightUnit);

    const hasValidDims = lengthCm > 0 && widthCm > 0 && heightCm > 0;
    const unitVolumeCm3 = hasValidDims ? lengthCm * widthCm * heightCm : 0;
    const lineVolCm3 = unitVolumeCm3 * qty;
    const lineCbm = lineVolCm3 / 1_000_000;
    const lineCft = lineCbm * CFT_PER_CBM;
    const lineActualKg = unitActualKg * qty;
    const unitVolKg = unitVolumeCm3 > 0 ? unitVolumeCm3 / divisor : 0;
    const lineVolKg = unitVolKg * qty;
    const rawChargeableKg = Math.max(lineActualKg, lineVolKg);
    const billedChargeableKg = applyRounding(rawChargeableKg, params.rounding);
    const billedBasis = getBilledBasis(lineActualKg, lineVolKg);
    const densityKgPerCbm = lineCbm > 0 ? lineActualKg / lineCbm : 0;

    const sortedDims = [lengthCm, widthCm, heightCm].sort((a, b) => b - a);
    const lengthPlusGirthCm =
      hasValidDims ? sortedDims[0] + 2 * (sortedDims[1] + sortedDims[2]) : 0;
    const alerts = computePackageAlerts(lengthCm, widthCm, heightCm, unitActualKg);
    alerts.forEach((a) => alertSet.add(a));

    totalPieces += qty;
    totalVolumeCm3 += lineVolCm3;
    totalActualKg += lineActualKg;

    lines.push({
      id: pkg.id,
      label: pkg.label.trim() || "Package",
      qty,
      lengthCm: round2(lengthCm),
      widthCm: round2(widthCm),
      heightCm: round2(heightCm),
      unitVolumeCm3: round2(unitVolumeCm3),
      totalVolumeCm3: round2(lineVolCm3),
      totalCbm: round4(lineCbm),
      totalCft: round2(lineCft),
      unitActualKg: round2(unitActualKg),
      totalActualKg: round2(lineActualKg),
      unitVolKg: round2(unitVolKg),
      totalVolKg: round2(lineVolKg),
      rawChargeableKg: round2(rawChargeableKg),
      billedChargeableKg: round2(billedChargeableKg),
      billedBasis,
      densityKgPerCbm: round2(densityKgPerCbm),
      lengthPlusGirthCm: round2(lengthPlusGirthCm),
      alerts,
    });
  }

  const totalCbm = totalVolumeCm3 / 1_000_000;
  const totalCft = totalCbm * CFT_PER_CBM;
  const totalVolKg = totalVolumeCm3 > 0 ? totalVolumeCm3 / divisor : 0;
  const rawChargeableKg = Math.max(totalActualKg, totalVolKg);
  const billedChargeableKg = applyRounding(rawChargeableKg, params.rounding);
  const billedBasis = getBilledBasis(totalActualKg, totalVolKg);
  const dimFactorRatio = totalActualKg > 0 ? totalVolKg / totalActualKg : 0;
  const densityKgPerCbm = totalCbm > 0 ? totalActualKg / totalCbm : 0;
  const densityClass = classifyDensity(densityKgPerCbm);

  const validRate =
    params.ratePerKg != null && Number.isFinite(params.ratePerKg) && params.ratePerKg > 0
      ? params.ratePerKg
      : null;

  const comparisonSeeds: Array<{ id: string; label: string; shortLabel: string; divisor: number }> = [
    ...RATIO_PRESETS.map((p) => ({
      id: p.id,
      label: p.label,
      shortLabel: p.shortLabel,
      divisor: p.divisorCm3PerKg,
    })),
  ];
  if (
    params.includeCustomComparison &&
    !comparisonSeeds.some((s) => Math.abs(s.divisor - divisor) < 0.01)
  ) {
    comparisonSeeds.push({
      id: "custom",
      label: `Custom (1:${divisor})`,
      shortLabel: `Custom ${divisor}`,
      divisor,
    });
  }

  const comparisons: ModeComparisonItem[] = comparisonSeeds.map((seed) => {
    const vKg = totalVolumeCm3 > 0 ? totalVolumeCm3 / seed.divisor : 0;
    const chKg = applyRounding(Math.max(totalActualKg, vKg), params.rounding);
    return {
      id: seed.id,
      label: seed.label,
      shortLabel: seed.shortLabel,
      divisor: seed.divisor,
      volKg: round2(vKg),
      chargeableKg: round2(chKg),
      billedBasis: getBilledBasis(totalActualKg, vKg),
      estimatedCost: validRate !== null ? round2(chKg * validRate) : null,
    };
  });

  const costEstimate =
    validRate !== null
      ? (() => {
          const roundedActual = applyRounding(totalActualKg, params.rounding);
          const actualCost = round2(roundedActual * validRate);
          const chargeableCost = round2(billedChargeableKg * validRate);
          const surchargeImpact = round2(Math.max(0, chargeableCost - actualCost));
          const surchargePct =
            actualCost > 0 ? Math.round((surchargeImpact / actualCost) * 1000) / 10 : 0;
          return {
            ratePerKg: validRate,
            actualCost,
            chargeableCost,
            surchargeImpact,
            surchargePct,
          };
        })()
      : null;

  return {
    divisor,
    dimUnit: params.dimUnit,
    weightUnit: params.weightUnit,
    rounding: params.rounding,
    lines,
    totalPieces,
    totalVolumeCm3: round2(totalVolumeCm3),
    totalCbm: round4(totalCbm),
    totalCft: round2(totalCft),
    totalActualKg: round2(totalActualKg),
    totalVolKg: round2(totalVolKg),
    rawChargeableKg: round2(rawChargeableKg),
    billedChargeableKg: round2(billedChargeableKg),
    billedBasis,
    dimFactorRatio: round2(dimFactorRatio),
    densityKgPerCbm: round2(densityKgPerCbm),
    densityClass,
    totalAlerts: Array.from(alertSet),
    comparisons,
    costEstimate,
  };
}

/**
 * Reverse-calculate implied volumetric divisor (cm³/kg) from known dimensions and volumetric weight.
 */
export function calculateReverseDivisor(params: {
  length: number;
  width: number;
  height: number;
  dimUnit: DimensionUnit;
  volumetricWeight: number;
  weightUnit: WeightUnit;
}): number | null {
  const l = toCm(params.length, params.dimUnit);
  const w = toCm(params.width, params.dimUnit);
  const h = toCm(params.height, params.dimUnit);
  const volKg = toKg(params.volumetricWeight, params.weightUnit);
  if (l <= 0 || w <= 0 || h <= 0 || volKg <= 0) return null;
  return Math.round((l * w * h) / volKg);
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
