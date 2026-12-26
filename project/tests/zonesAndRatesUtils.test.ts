import assert from "node:assert/strict";
import {
  buildRateMatrix,
  computeCoveragePct,
  escapeCsvCell,
  formatExactCurrency,
  formatExactNumber,
  matchZoneQuery,
  naturalZoneCompare,
  validateRateInput,
  validateZoneInput,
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

console.log("ALL_ZONES_RATES_ASSERTIONS_PASSED");
