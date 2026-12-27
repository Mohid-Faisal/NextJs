import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  applyRounding,
  calculateReverseDivisor,
  calculateShipmentWeights,
  classifyDensity,
  escapeCsvCell,
  toCm,
  toKg,
} from "../src/lib/tools/volumetricCalculator";

describe("volumetricCalculator", () => {
  it("converts units and applies rounding rules", () => {
    assert.equal(Math.round(toCm(10, "in") * 10) / 10, 25.4);
    assert.equal(toCm(2, "m"), 200);
    assert.equal(toCm(500, "mm"), 50);
    assert.equal(Math.round(toKg(10, "lb") * 100) / 100, 4.54);
    assert.equal(toKg(500, "g"), 0.5);

    assert.equal(applyRounding(11.1, "half_kg"), 11.5);
    assert.equal(applyRounding(11.5, "half_kg"), 11.5);
    assert.equal(applyRounding(11.51, "half_kg"), 12);
    assert.equal(applyRounding(11.1, "one_kg"), 12);
    assert.equal(applyRounding(11.123, "none"), 11.12);
  });

  it("calculates multi-package weights, reverse divisor, density, CSV escaping, and oversize alerts", () => {
    const res = calculateShipmentWeights({
      packages: [
        { id: "1", label: "Box A", qty: 1, length: 30, width: 41, height: 45, actualWeight: 10 },
      ],
      dimUnit: "cm",
      weightUnit: "kg",
      divisorCm3PerKg: 5000,
      rounding: "half_kg",
      ratePerKg: 10,
    });
    assert.equal(res.totalPieces, 1);
    assert.equal(res.totalVolumeCm3, 55350);
    assert.equal(res.totalVolKg, 11.07);
    assert.equal(res.totalActualKg, 10);
    assert.equal(res.billedChargeableKg, 11.5);
    assert.equal(res.billedBasis, "volumetric");
    assert.equal(res.costEstimate?.actualCost, 100);
    assert.equal(res.costEstimate?.chargeableCost, 115);
    assert.equal(res.costEstimate?.surchargeImpact, 15);
    assert.equal(res.comparisons.length, 4);

    const div = calculateReverseDivisor({
      length: 60,
      width: 40,
      height: 40,
      dimUnit: "cm",
      volumetricWeight: 16,
      weightUnit: "kg",
    });
    assert.equal(div, 6000);

    assert.equal(classifyDensity(300), "Dense Cargo");
    assert.equal(classifyDensity(200), "Balanced");
    assert.equal(classifyDensity(120), "Volumetric-Heavy");
    assert.equal(classifyDensity(50), "Ultra-Light");

    assert.equal(escapeCsvCell("=SUM(A1)"), "'=SUM(A1)");
    assert.equal(escapeCsvCell("Box, Large"), '"Box, Large"');

    const big = calculateShipmentWeights({
      packages: [
        { id: "p1", label: "Pallet", qty: 2, length: 130, width: 80, height: 100, actualWeight: 80 },
      ],
      dimUnit: "cm",
      weightUnit: "kg",
      divisorCm3PerKg: 6000,
      rounding: "one_kg",
      includeCustomComparison: false,
    });
    assert.equal(big.totalPieces, 2);
    assert.equal(big.totalActualKg, 160);
    assert.ok(big.totalAlerts.length >= 2);
  });
});
