import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  escapeCsvCell,
  formatExactNumber,
  groupVendorServices,
  sortStatusesByOrder,
  toSlugCode,
  validateServiceInput,
  validateStatusInput,
} from "../src/lib/settings/servicesStatusesUtils";

describe("servicesStatusesUtils", () => {
  it("formats slugs, numbers, CSV cells, sorts statuses, and groups vendor services", () => {
    assert.equal(toSlugCode("Out for Delivery!"), "out_for_delivery");
    assert.equal(toSlugCode("  DHL Express  "), "dhl_express");
    assert.equal(formatExactNumber(12345), "12,345");
    assert.equal(escapeCsvCell("=CMD()"), "'=CMD()");
    assert.equal(escapeCsvCell("Air, Express"), '"Air, Express"');

    const sorted = sortStatusesByOrder([
      { name: "Delivered", order: 3 },
      { name: "Booked", order: 1 },
      { name: "In Transit", order: 2 },
      { name: "Arrived", order: 2 },
    ]);
    assert.deepEqual(sorted.map((s) => s.name), ["Booked", "Arrived", "In Transit", "Delivered"]);

    const grouped = groupVendorServices([
      { vendor: "UPS", service: "Express" },
      { vendor: "DHL", service: "Economy" },
      { vendor: "DHL", service: "Air" },
    ]);
    assert.equal(grouped.length, 2);
    assert.equal(grouped[0].vendor, "DHL");
    assert.deepEqual(grouped[0].items.map((i) => i.service), ["Air", "Economy"]);
  });

  it("validates status and service inputs", () => {
    const sOk = validateStatusInput({
      name: "Picked Up",
      code: "",
      color: "#10B981",
      order: "2",
      status: "Active",
      icon: "Truck",
    });
    assert.equal(sOk.ok, true);
    if (sOk.ok) {
      assert.equal(sOk.data.code, "picked_up");
      assert.equal(sOk.data.order, 2);
    }
    assert.equal(validateStatusInput({ name: "" }).ok, false);

    const svOk = validateServiceInput({
      name: "DHL Express",
      code: "",
      mode: "Air",
      currency: "usd",
      status: "Active",
    });
    assert.equal(svOk.ok, true);
    if (svOk.ok) {
      assert.equal(svOk.data.code, "dhl_express");
      assert.equal(svOk.data.currency, "USD");
    }
    assert.equal(validateServiceInput({ name: "  " }).ok, false);
  });
});
