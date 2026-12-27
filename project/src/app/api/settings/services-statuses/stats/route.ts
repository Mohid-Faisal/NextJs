import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { sortStatusesByOrder } from "@/lib/settings/servicesStatusesUtils";

export const GET = createHandler(
  { errorMessage: "Failed to load services and statuses analytics" },
  async ({ session }) => {
    const base = orgWhere(session);

    const [
      statuses,
      services,
      shippingModes,
      deliveryTimes,
      packagingTypes,
      agencies,
      offices,
      vendorServices,
      vendors,
      statusCounts,
      serviceCounts,
      shippingModeCounts,
      deliveryTimeCounts,
      packagingCounts,
      agencyCounts,
      officeCounts,
      zoneGroups,
      rateGroups,
    ] = await Promise.all([
      prisma.deliveryStatus.findMany({ where: base, orderBy: [{ order: "asc" }, { name: "asc" }] }),
      prisma.serviceMode.findMany({ where: base, orderBy: { name: "asc" } }),
      prisma.shippingMode.findMany({ where: base, orderBy: { name: "asc" } }),
      prisma.deliveryTime.findMany({ where: base, orderBy: { name: "asc" } }),
      prisma.packagingType.findMany({ where: base, orderBy: { name: "asc" } }),
      prisma.agency.findMany({ where: base, orderBy: { name: "asc" } }),
      prisma.office.findMany({ where: base, orderBy: { name: "asc" } }),
      prisma.vendorservice.findMany({ where: base, orderBy: [{ vendor: "asc" }, { service: "asc" }] }),
      prisma.vendors.findMany({ where: base, select: { id: true, CompanyName: true }, orderBy: { CompanyName: "asc" } }),
      prisma.shipment.groupBy({ by: ["deliveryStatus"], where: base, _count: { _all: true } }),
      prisma.shipment.groupBy({ by: ["serviceMode"], where: base, _count: { _all: true } }),
      prisma.shipment.groupBy({ by: ["shippingMode"], where: base, _count: { _all: true } }),
      prisma.shipment.groupBy({ by: ["deliveryTime"], where: base, _count: { _all: true } }),
      prisma.shipment.groupBy({ by: ["packaging"], where: base, _count: { _all: true } }),
      prisma.shipment.groupBy({ by: ["agency"], where: base, _count: { _all: true } }),
      prisma.shipment.groupBy({ by: ["office"], where: base, _count: { _all: true } }),
      prisma.zone.groupBy({ by: ["service"], where: base, _count: { _all: true } }),
      prisma.rate.groupBy({ by: ["vendor", "service"], where: base, _count: { _all: true } }),
    ]);

    const toCountMap = (rows: Array<Record<string, unknown>>, keyField: string) => {
      const m = new Map<string, number>();
      for (const r of rows) {
        const key = String(r[keyField] ?? "").trim().toLowerCase();
        if (!key) continue;
        const cnt = (r._count as { _all?: number } | undefined)?._all ?? 0;
        m.set(key, (m.get(key) ?? 0) + cnt);
      }
      return m;
    };

    const statusCountMap = toCountMap(statusCounts as Array<Record<string, unknown>>, "deliveryStatus");
    const serviceCountMap = toCountMap(serviceCounts as Array<Record<string, unknown>>, "serviceMode");
    const shipModeCountMap = toCountMap(shippingModeCounts as Array<Record<string, unknown>>, "shippingMode");
    const delTimeCountMap = toCountMap(deliveryTimeCounts as Array<Record<string, unknown>>, "deliveryTime");
    const packCountMap = toCountMap(packagingCounts as Array<Record<string, unknown>>, "packaging");
    const agencyCountMap = toCountMap(agencyCounts as Array<Record<string, unknown>>, "agency");
    const officeCountMap = toCountMap(officeCounts as Array<Record<string, unknown>>, "office");

    const zoneCountMap = new Map<string, number>();
    for (const zg of zoneGroups) {
      zoneCountMap.set(zg.service.toLowerCase(), zg._count._all);
    }

    const rateCountBySvc = new Map<string, number>();
    const rateCountByPair = new Map<string, number>();
    const rateCountByVendor = new Map<string, number>();
    for (const rg of rateGroups) {
      const sKey = rg.service.toLowerCase();
      const vKey = rg.vendor.toLowerCase();
      rateCountBySvc.set(sKey, (rateCountBySvc.get(sKey) ?? 0) + rg._count._all);
      rateCountByPair.set(`${vKey}::${sKey}`, rg._count._all);
      rateCountByVendor.set(rg.vendor, (rateCountByVendor.get(rg.vendor) ?? 0) + rg._count._all);
    }

    const vendorsBySvc = new Map<string, number>();
    const servicesByVendor = new Map<string, number>();
    for (const vs of vendorServices) {
      const sKey = vs.service.toLowerCase();
      vendorsBySvc.set(sKey, (vendorsBySvc.get(sKey) ?? 0) + 1);
      servicesByVendor.set(vs.vendor, (servicesByVendor.get(vs.vendor) ?? 0) + 1);
    }

    const enrichedStatuses = sortStatusesByOrder(
      statuses.map((st) => ({
        id: st.id,
        name: st.name,
        code: st.code,
        icon: st.icon,
        color: st.color,
        order: st.order,
        status: st.status,
        shipmentCount: statusCountMap.get(st.name.toLowerCase()) ?? 0,
      }))
    );

    const enrichedServices = services.map((sv) => {
      const key = sv.name.toLowerCase();
      return {
        id: sv.id,
        name: sv.name,
        code: sv.code,
        mode: sv.mode,
        currency: sv.currency,
        status: sv.status,
        shipmentCount: serviceCountMap.get(key) ?? 0,
        zoneCount: zoneCountMap.get(key) ?? 0,
        rateCount: rateCountBySvc.get(key) ?? 0,
        vendorCount: vendorsBySvc.get(key) ?? 0,
      };
    });

    const enrichedVendorServices = vendorServices.map((vs) => ({
      id: vs.id,
      vendor: vs.vendor,
      service: vs.service,
      rateCount: rateCountByPair.get(`${vs.vendor.toLowerCase()}::${vs.service.toLowerCase()}`) ?? 0,
    }));

    const modeCountMap = new Map<string, number>();
    for (const sv of services) {
      const mode = (sv.mode || "Other").trim();
      modeCountMap.set(mode, (modeCountMap.get(mode) ?? 0) + 1);
    }

    const totalShipmentsTracked = Array.from(statusCountMap.values()).reduce((a, b) => a + b, 0);

    return ok({
      success: true,
      summary: {
        totalStatuses: enrichedStatuses.length,
        activeStatuses: enrichedStatuses.filter((s) => !s.status || s.status === "Active").length,
        totalServices: enrichedServices.length,
        activeServices: enrichedServices.filter((s) => !s.status || s.status === "Active").length,
        totalVendorMappings: enrichedVendorServices.length,
        vendorsWithMappings: servicesByVendor.size,
        totalShippingModes: shippingModes.length,
        totalDeliveryTimes: deliveryTimes.length,
        totalPackagingTypes: packagingTypes.length,
        totalBranches: agencies.length,
        totalOffices: offices.length,
        totalShipmentsTracked,
      },
      statuses: enrichedStatuses,
      services: enrichedServices,
      shippingModes: shippingModes.map((m) => ({
        id: m.id,
        name: m.name,
        shipmentCount: shipModeCountMap.get(m.name.toLowerCase()) ?? 0,
      })),
      deliveryTimes: deliveryTimes.map((d) => ({
        id: d.id,
        name: d.name,
        shipmentCount: delTimeCountMap.get(d.name.toLowerCase()) ?? 0,
      })),
      packagingTypes: packagingTypes.map((p) => ({
        id: p.id,
        name: p.name,
        shipmentCount: packCountMap.get(p.name.toLowerCase()) ?? 0,
      })),
      agencies: agencies.map((a) => ({
        id: a.id,
        code: a.code,
        name: a.name,
        shipmentCount: agencyCountMap.get(a.name.toLowerCase()) ?? 0,
      })),
      offices: offices.map((o) => ({
        id: o.id,
        code: o.code,
        name: o.name,
        shipmentCount: officeCountMap.get(o.name.toLowerCase()) ?? 0,
      })),
      vendorServices: enrichedVendorServices,
      vendors,
      charts: {
        shipmentsByStatus: enrichedStatuses.map((s) => ({
          name: s.name,
          count: s.shipmentCount ?? 0,
          color: s.color || "#4F46E5",
        })),
        servicesByMode: Array.from(modeCountMap.entries())
          .map(([mode, count]) => ({ mode, count }))
          .sort((a, b) => b.count - a.count),
        vendorCoverage: Array.from(servicesByVendor.entries())
          .map(([vendor, svcCount]) => ({
            vendor,
            services: svcCount,
            rates: rateCountByVendor.get(vendor) ?? 0,
          }))
          .sort((a, b) => b.services - a.services || b.rates - a.rates)
          .slice(0, 10),
      },
    });
  }
);
