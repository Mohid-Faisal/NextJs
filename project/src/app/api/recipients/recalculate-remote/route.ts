import { Country } from "country-state-city";
import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { computeRemoteAreaStatus, formatRemoteCompanies, type RemoteAreaRecord } from "@/lib/rates/parser";

const REMOTE_AREA_SELECT = {
  company: true,
  country: true,
  iataCode: true,
  low: true,
  high: true,
  city: true,
} as const;

export const POST = createHandler({ errorMessage: "Failed to recalculate remote areas" }, async ({ session }) => {
  const recipients = await prisma.recipients.findMany({
    where: orgWhere(session),
    select: {
      id: true,
      Country: true,
      City: true,
      Zip: true,
      isRemoteArea: true,
      remoteAreaCompanies: true,
    },
  });

  if (recipients.length === 0) {
    return ok({
      success: true,
      totalRecipients: 0,
      updated: 0,
      remoteAreasCount: 0,
      matchedRecipients: 0,
    });
  }

  const remoteAreas = await prisma.remoteArea.findMany({
    where: orgWhere(session),
    select: REMOTE_AREA_SELECT,
    orderBy: { uploadedAt: "desc" },
  });

  // Pre-bucket remote areas by normalized country/iata prefix to avoid O(R * A) full scans
  // while preserving computeRemoteAreaStatus exact substring/code matching semantics.
  const exactCountryBuckets = new Map<string, RemoteAreaRecord[]>();
  const iataBuckets = new Map<string, RemoteAreaRecord[]>();
  const uniqueCountries = Array.from(new Set(recipients.map((r) => (r.Country || "").trim()).filter(Boolean)));
  const candidatesByCountry = new Map<string, RemoteAreaRecord[]>();

  for (const a of remoteAreas) {
    const ac = (a.country?.toLowerCase() || "").trim();
    const ai = (a.iataCode?.toLowerCase() || "").trim();
    if (ac) {
      const list = exactCountryBuckets.get(ac);
      if (list) list.push(a);
      else exactCountryBuckets.set(ac, [a]);
    }
    if (ai) {
      const list = iataBuckets.get(ai);
      if (list) list.push(a);
      else iataBuckets.set(ai, [a]);
    }
  }

  for (const rawCountry of uniqueCountries) {
    const codeLower = rawCountry.toLowerCase();
    const nameLower = (Country.getCountryByCode(rawCountry)?.name || rawCountry).toLowerCase();
    const seen = new Set<RemoteAreaRecord>();
    const pushAll = (arr?: RemoteAreaRecord[]) => {
      if (!arr) return;
      for (const item of arr) seen.add(item);
    };

    pushAll(exactCountryBuckets.get(codeLower));
    pushAll(exactCountryBuckets.get(nameLower));
    pushAll(iataBuckets.get(codeLower));
    for (const [ac, rows] of exactCountryBuckets) {
      if (ac.includes(nameLower) || nameLower.includes(ac)) {
        pushAll(rows);
      }
    }
    candidatesByCountry.set(codeLower, Array.from(seen));
  }

  let matchedRecipients = 0;
  const pendingUpdates: Array<{ id: number; isRemoteArea: boolean; remoteAreaCompanies: unknown }> = [];

  for (const r of recipients) {
    const countryKey = (r.Country || "").trim().toLowerCase();
    const scopedAreas = countryKey ? (candidatesByCountry.get(countryKey) ?? []) : [];
    const status = computeRemoteAreaStatus(scopedAreas, r.Country, r.City, r.Zip);
    const companiesJson = formatRemoteCompanies(status.companies);
    if (status.isRemote) matchedRecipients += 1;

    if (r.isRemoteArea !== status.isRemote || r.remoteAreaCompanies !== companiesJson) {
      pendingUpdates.push({
        id: r.id,
        isRemoteArea: status.isRemote,
        remoteAreaCompanies: companiesJson as never,
      });
    }
  }

  // Batch updates inside small transactions so each chunk uses a single DB connection (connection_limit=5).
  const CHUNK_SIZE = 25;
  for (let i = 0; i < pendingUpdates.length; i += CHUNK_SIZE) {
    const chunk = pendingUpdates.slice(i, i + CHUNK_SIZE);
    await prisma.$transaction(
      chunk.map((u) =>
        prisma.recipients.update({
          where: { id: u.id },
          data: { isRemoteArea: u.isRemoteArea, remoteAreaCompanies: u.remoteAreaCompanies as never },
        })
      )
    );
  }

  return ok({
    success: true,
    totalRecipients: recipients.length,
    updated: pendingUpdates.length,
    remoteAreasCount: remoteAreas.length,
    matchedRecipients,
  });
});
