import assert from "node:assert/strict";
import {
  buildRateMatrix,
  buildZoneMatrix,
  computeCoveragePct,
  deduplicateParsedZones,
  escapeCsvCell,
  findDuplicateZoneEntry,
  findMissingZoneCountries,
  formatDuplicateZoneMessage,
  formatExactCurrency,
  formatExactNumber,
  matchZoneQuery,
  naturalZoneCompare,
  validateRateInput,
  validateZoneInput,
  validateZoneRenameInput,
  validateZoneShiftInput,
} from "../src/lib/rates/zonesAndRatesUtils";

// naturalZoneCompare
const unsortedZones = ["Zone 10", "Zone 2", "Zone 1", "Zone 12", "Zone 3"];
assert.deepEqual([...unsortedZones].sort(naturalZoneCompare), [
  "Zone 1",
  "Zone 2",
  "Zone 3",
  "Zone 10",
  "Zone 12",
]);
assert.deepEqual(["10", "2", "1", "B", "A"].sort(naturalZoneCompare), [
  "1",
  "2",
  "10",
  "A",
  "B",
]);

// computeCoveragePct
assert.equal(computeCoveragePct(3, 6), 50);
assert.equal(computeCoveragePct(1, 3), 33.3);
assert.equal(computeCoveragePct(0, 0), 0);

// exact formatting
assert.equal(formatExactNumber(1234567), "1,234,567");
assert.equal(formatExactCurrency(65000, "PKR"), "PKR 65,000");
assert.equal(formatExactCurrency(1234.5, "USD"), "USD 1,234.50");

// escapeCsvCell
assert.equal(escapeCsvCell("plain"), "plain");
assert.equal(escapeCsvCell("hello, world"), '"hello, world"');
assert.equal(escapeCsvCell('a "quote"'), '"a ""quote"""');
assert.equal(escapeCsvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");

// validateZoneInput
const zOk = validateZoneInput({
  code: "us",
  country: "United States",
  zone: "Zone 4",
  service: "DHL_PK",
  phoneCode: "+1",
});
assert.equal(zOk.ok, true);
if (zOk.ok) {
  assert.equal(zOk.data.code, "US");
  assert.equal(zOk.data.service, "dhl_pk");
  assert.equal(zOk.data.phoneCode, "+1");
}
assert.equal(validateZoneInput({ code: "", country: "US", zone: "1", service: "dhl" }).ok, false);
assert.equal(validateZoneInput({ code: "US", country: "", zone: "1", service: "dhl" }).ok, false);

// validateRateInput
const rOk = validateRateInput({
  vendor: "Movers Group",
  service: "DHL_PK",
  zone: "Zone 1",
  weight: "2.5",
  price: "12500.4",
  docType: "Non Document",
});
assert.equal(rOk.ok, true);
if (rOk.ok) {
  assert.equal(rOk.data.weight, 2.5);
  assert.equal(rOk.data.price, 12500);
}
assert.equal(validateRateInput({ vendor: "V", service: "S", zone: "1", weight: 0, price: 100 }).ok, false);
assert.equal(validateRateInput({ vendor: "V", service: "S", zone: "1", weight: 1, price: -5 }).ok, false);

// buildRateMatrix
const matrix = buildRateMatrix([
  { id: 1, weight: 1, zone: "Zone 10", price: 5000, docType: "Non Document" },
  { id: 2, weight: 0.5, zone: "Zone 2", price: 3000, docType: "Non Document" },
  { id: 3, weight: 0.5, zone: "Zone 1", price: 2500, docType: "Non Document" },
  { id: 4, weight: 0.5, zone: "Zone 1", price: 1800, docType: "Document" },
]);
assert.equal(matrix.length, 2);
assert.equal(matrix[0].docType, "Document");
assert.equal(matrix[1].docType, "Non Document");
assert.deepEqual(matrix[1].zones, ["Zone 1", "Zone 2", "Zone 10"]);
assert.deepEqual(matrix[1].rows.map((r) => r.weight), [0.5, 1]);
assert.equal(matrix[1].rows[0].prices["Zone 1"].price, 2500);

// matchZoneQuery
const rows = [
  { code: "US", country: "United States", zone: "Zone 4", service: "dhl", phoneCode: "+1" },
  { code: "AE", country: "United Arab Emirates", zone: "Zone 2", service: "dhl", phoneCode: "+971" },
  { code: "GB", country: "United Kingdom", zone: "Zone 3", service: "dhl", phoneCode: "+44" },
];
assert.equal(matchZoneQuery(rows, "US").length, 1);
assert.equal(matchZoneQuery(rows, "971")[0].code, "AE");
assert.equal(matchZoneQuery(rows, "united").length, 3);

// isActive parsing in validateZoneInput
const zInactive = validateZoneInput({
  code: "pk",
  country: "Pakistan",
  zone: "Zone 1",
  service: "DHL_PK",
  isActive: false,
});
assert.equal(zInactive.ok, true);
if (zInactive.ok) {
  assert.equal(zInactive.data.isActive, false);
}
const zDefaultActive = validateZoneInput({
  code: "ae",
  country: "United Arab Emirates",
  zone: "Zone 2",
  service: "DHL_PK",
});
assert.equal(zDefaultActive.ok, true);
if (zDefaultActive.ok) {
  assert.equal(zDefaultActive.data.isActive, true);
}

// findDuplicateZoneEntry enforces uniqueness across active & inactive rows per service
const existingZoneEntries = [
  { id: 1, code: "US", country: "United States", zone: "Zone 4", service: "dhl_pk", isActive: true },
  { id: 2, code: "GB", country: "United Kingdom", zone: "Zone 3", service: "dhl_pk", isActive: false },
];
const dupByCode = findDuplicateZoneEntry(existingZoneEntries, {
  code: "us",
  country: "USA",
  service: "DHL_PK",
});
assert.equal(dupByCode?.id, 1);
assert.equal(
  formatDuplicateZoneMessage(dupByCode!, "DHL_PK"),
  "United States (US) is already assigned to Zone 4 (Active) for DHL_PK."
);

const dupInactive = findDuplicateZoneEntry(existingZoneEntries, {
  code: "UK",
  country: "united kingdom",
  service: "dhl_pk",
});
assert.equal(dupInactive?.id, 2);
assert.equal(
  formatDuplicateZoneMessage(dupInactive!, "DHL_PK"),
  "United Kingdom (GB) is already assigned to Zone 3 (Inactive) for DHL_PK."
);

// Editing the same entry is allowed
assert.equal(
  findDuplicateZoneEntry(
    existingZoneEntries,
    { code: "US", country: "United States", service: "dhl_pk" },
    1
  ),
  null
);

// Same country in a different service is allowed
assert.equal(
  findDuplicateZoneEntry(existingZoneEntries, {
    code: "US",
    country: "United States",
    service: "ups_pk",
  }),
  null
);

// deduplicateParsedZones
const deduped = deduplicateParsedZones([
  { code: "US", country: "United States", zone: "Zone 4", service: "dhl_pk" },
  { code: "US", country: "United States", zone: "Zone 6", service: "dhl_pk" },
  { code: "AE", country: "United Arab Emirates", zone: "Zone 2", service: "dhl_pk" },
  { code: "US", country: "United States", zone: "Zone 5", service: "ups_pk" },
]);
assert.equal(deduped.unique.length, 3);
assert.equal(deduped.skippedCount, 1);

// buildZoneMatrix
const zMatrix = buildZoneMatrix([
  { id: 1, code: "US", country: "United States", zone: "Zone 10", service: "snwwe", isActive: true },
  { id: 2, code: "PK", country: "Pakistan", zone: "Zone 2", service: "snwwe", isActive: false },
  { id: 3, code: "AE", country: "United Arab Emirates", zone: "Zone 2", service: "snwwe", isActive: true },
  { id: 4, code: "GB", country: "United Kingdom", zone: "Zone 1", service: "snwwe", isActive: true },
]);
assert.deepEqual(
  zMatrix.columns.map((c) => c.zone),
  ["Zone 1", "Zone 2", "Zone 10"]
);
assert.equal(zMatrix.maxRows, 2);
assert.equal(zMatrix.totalCountries, 4);
assert.deepEqual(
  zMatrix.columns[1].rows.map((r) => r.code),
  ["PK", "AE"]
);
assert.equal(zMatrix.columns[1].activeCount, 1);
assert.equal(zMatrix.columns[1].inactiveCount, 1);

// validateZoneRenameInput
const rnOk = validateZoneRenameInput({
  service: "DHL_PK",
  fromZone: "Zone 2",
  toZone: "Zone 2A",
  syncRates: true,
});
assert.equal(rnOk.ok, true);
if (rnOk.ok) {
  assert.equal(rnOk.data.service, "dhl_pk");
  assert.equal(rnOk.data.fromZone, "Zone 2");
  assert.equal(rnOk.data.toZone, "Zone 2A");
  assert.equal(rnOk.data.syncRates, true);
}
assert.equal(
  validateZoneRenameInput({ service: "dhl_pk", fromZone: "Zone 2", toZone: "Zone 2" }).ok,
  false
);
assert.equal(
  validateZoneRenameInput({ service: "dhl_pk", fromZone: "Zone 2", toZone: "" }).ok,
  false
);
// Case-only rename allowed
assert.equal(
  validateZoneRenameInput({ service: "dhl_pk", fromZone: "zone 2", toZone: "Zone 2" }).ok,
  true
);

// validateZoneShiftInput
const shOk = validateZoneShiftInput({
  service: "DHL_PK",
  entryIds: [1, 2, 2, "3", -1, 0, "abc"],
  targetZone: "Zone 5",
});
assert.equal(shOk.ok, true);
if (shOk.ok) {
  assert.equal(shOk.data.service, "dhl_pk");
  assert.deepEqual(shOk.data.entryIds, [1, 2, 3]);
  assert.equal(shOk.data.targetZone, "Zone 5");
}
assert.equal(
  validateZoneShiftInput({ service: "dhl_pk", entryIds: [], targetZone: "Zone 5" }).ok,
  false
);
assert.equal(
  validateZoneShiftInput({ service: "dhl_pk", entryIds: [1], targetZone: "" }).ok,
  false
);

// findMissingZoneCountries
const missing = findMissingZoneCountries(
  [
    { code: "US", country: "United States" },
    { code: "AE", country: "United Arab Emirates" },
  ],
  [
    { code: "US", country: "United States", zone: "Zone 8" },
    { code: "PK", country: "Pakistan", zone: "Zone 10" },
    { code: "BD", country: "Bangladesh", zone: "Zone 2" },
    { code: "PK", country: "Pakistan", zone: "Zone 10" }, // duplicate in source
    { code: "ae", country: "united arab emirates", zone: "Zone 12" },
  ]
);
assert.deepEqual(
  missing.map((m) => m.code),
  ["BD", "PK"]
);

console.log("ALL_ZONES_RATES_ASSERTIONS_PASSED");
