export interface ZoneRow {
  id: number;
  organizationId?: number;
  code: string;
  country: string;
  zone: string;
  service: string;
  phoneCode?: string | null;
  isActive?: boolean;
  uploadedAt?: string | null;
  filename?: string | null;
}

export interface RateRow {
  id: number;
  organizationId?: number;
  weight: number;
  vendor: string;
  service: string;
  zone: string;
  price: number;
  docType: string;
}

export interface ZoneServiceStat {
  service: string;
  displayName: string;
  uploaded: boolean;
  count: number;
  countries: number;
  zones: number;
  filename: string | null;
  uploadedAt: string | null;
  linkedVendors: string[];
}

export interface RateListStat {
  key: string;
  vendor: string;
  service: string;
  count: number;
  zones: number;
  minWeight: number;
  maxWeight: number;
  minPrice: number;
  maxPrice: number;
  docTypes: string[];
  filename: string | null;
  uploadedAt: string | null;
}

export interface ZonesAndRatesStatsPayload {
  success: boolean;
  stats: {
    totalZoneMappings: number;
    totalZoneServices: number;
    configuredZoneServices: number;
    totalServiceModes: number;
    totalCountries: number;
    totalRateLists: number;
    totalRateEntries: number;
    totalVendorsWithRates: number;
    lastZoneUploadAt: string | null;
    lastRateUploadAt: string | null;
    latestFilename: string | null;
  };
  zoneServices: ZoneServiceStat[];
  rateLists: RateListStat[];
  vendorCoverage: Array<{ vendor: string; entries: number; lists: number; sharePct: number }>;
  docTypeBreakdown: Array<{ key: string; label: string; count: number }>;
  topZoneBuckets: Array<{ zone: string; count: number }>;
}

export interface LookupZoneMatch {
  id: number;
  service: string;
  country: string;
  code: string;
  zone: string;
  phoneCode: string | null;
  isActive?: boolean;
}

export interface LookupRateMatch {
  id: number;
  vendor: string;
  service: string;
  zone: string;
  weight: number;
  price: number;
  docType: string;
}

export interface ZoneLookupPayload {
  success: boolean;
  query: string;
  weight: number | null;
  docType: string;
  zoneMatches: LookupZoneMatch[];
  rateMatches: LookupRateMatch[];
}
