export interface RemoteAreaEntry {
  id: number;
  organizationId: number;
  company: string;
  country: string;
  iataCode: string;
  low: string;
  high: string;
  city: string | null;
  filename: string | null;
  uploadedAt: string;
}

export interface RemoteAreaCarrierStat {
  company: string;
  logo: string | null;
  count: number;
  sharePct: number;
  countries: number;
  iataCodes: number;
  cityRules: number;
  postalRules: number;
  filename: string;
  uploadedAt: string | null;
}

export interface RemoteAreaStatsPayload {
  success: boolean;
  stats: {
    totalEntries: number;
    totalCarriers: number;
    totalCountries: number;
    totalIataCodes: number;
    withCities: number;
    withPostal: number;
    singleOrRangePostal: number;
    lastUploadedAt: string | null;
    latestFilename: string;
  };
  carriers: RemoteAreaCarrierStat[];
  topCountries: Array<{ country: string; count: number; sharePct: number }>;
  entryTypes: Array<{ key: string; label: string; count: number }>;
  countriesList: string[];
}

export interface RemoteAreaCheckResult {
  success: boolean;
  query: {
    countryCode: string;
    countryName: string;
    city: string;
    postalCode: string;
  };
  scannedRows: number;
  isRemote: boolean;
  matchCount: number;
  carriers: Array<{
    key: string;
    name: string;
    logo: string;
    isRemote: boolean;
    matchCount: number;
    sampleMatch: RemoteAreaEntry | null;
  }>;
  extraCarriers: Array<{
    company: string;
    logo: string | null;
    count: number;
    sampleMatch: RemoteAreaEntry;
  }>;
  matches: RemoteAreaEntry[];
}

export function formatNumber(value: number): string {
  return (Number.isFinite(value) ? value : 0).toLocaleString("en-US");
}

export function formatUploadedAt(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
