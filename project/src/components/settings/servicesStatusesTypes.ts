import type {
  DeliveryStatusItem,
  ServiceModeItem,
  SimpleCatalogItem,
  VendorServiceMapping,
} from "@/lib/settings/servicesStatusesUtils";

export interface ServicesStatusesStatsPayload {
  success: boolean;
  summary: {
    totalStatuses: number;
    activeStatuses: number;
    totalServices: number;
    activeServices: number;
    totalVendorMappings: number;
    vendorsWithMappings: number;
    totalShippingModes: number;
    totalDeliveryTimes: number;
    totalPackagingTypes: number;
    totalBranches: number;
    totalOffices: number;
    totalShipmentsTracked: number;
  };
  statuses: DeliveryStatusItem[];
  services: ServiceModeItem[];
  shippingModes: SimpleCatalogItem[];
  deliveryTimes: SimpleCatalogItem[];
  packagingTypes: SimpleCatalogItem[];
  agencies: SimpleCatalogItem[];
  offices: SimpleCatalogItem[];
  vendorServices: VendorServiceMapping[];
  vendors: Array<{ id: number; CompanyName: string }>;
  charts: {
    shipmentsByStatus: Array<{ name: string; count: number; color: string }>;
    servicesByMode: Array<{ mode: string; count: number }>;
    vendorCoverage: Array<{ vendor: string; services: number; rates: number }>;
  };
}
