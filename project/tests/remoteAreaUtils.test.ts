import { describe, expect, it } from "vitest";
import {
  classifyEntryType,
  escapeCsvCell,
  getCountrySearchAliases,
  isCityMatch,
  isPostalMatch,
  validateRemoteAreaInput,
} from "../src/lib/remoteAreas/remoteAreaUtils";

describe("classifyEntryType", () => {
  it("classifies postal ranges, single postal, city only, and combined rules", () => {
    expect(classifyEntryType({ low: "1000", high: "1999", city: null })).toBe("postal_range");
    expect(classifyEntryType({ low: "54000", high: "54000", city: "" })).toBe("single_postal");
    expect(classifyEntryType({ low: "0", high: "0", city: "Skardu" })).toBe("city_only");
    expect(classifyEntryType({ low: "99501", high: "99950", city: "Anchorage" })).toBe("combined");
  });
});

describe("isPostalMatch", () => {
  it("matches numeric ranges accurately", () => {
    expect(isPostalMatch({ low: "1000", high: "1999" }, "1500")).toBe(true);
    expect(isPostalMatch({ low: "1000", high: "1999" }, "2000")).toBe(false);
  });

  it("matches same-length alphanumeric ranges like Canadian postcodes", () => {
    expect(isPostalMatch({ low: "A0A 1A0", high: "A0A 2Z9" }, "A0A 1M5")).toBe(true);
    expect(isPostalMatch({ low: "A0A 1A0", high: "A0A 2Z9" }, "A0B 1M5")).toBe(false);
  });

  it("ignores empty or 0/0 postal placeholders", () => {
    expect(isPostalMatch({ low: "0", high: "0" }, "0")).toBe(false);
  });
});

describe("isCityMatch", () => {
  it("matches partial case-insensitive city names", () => {
    expect(isCityMatch({ city: "Skardu Valley" }, "skardu")).toBe(true);
    expect(isCityMatch({ city: null }, "skardu")).toBe(false);
  });
});

describe("validateRemoteAreaInput", () => {
  it("rejects missing carrier/country or empty range and city", () => {
    expect(validateRemoteAreaInput({ company: "", country: "US", low: "100" }).valid).toBe(false);
    expect(validateRemoteAreaInput({ company: "DHL", country: "", low: "100" }).valid).toBe(false);
    expect(validateRemoteAreaInput({ company: "DHL", country: "US" }).valid).toBe(false);
  });

  it("normalizes valid single-postal and city-only entries", () => {
    const postal = validateRemoteAreaInput({ company: "DHL", country: "US", low: "99501" });
    expect(postal.valid).toBe(true);
    expect(postal.normalized?.high).toBe("99501");

    const city = validateRemoteAreaInput({ company: "UPS", country: "PK", city: "Skardu" });
    expect(city.valid).toBe(true);
    expect(city.normalized?.low).toBe("0");
    expect(city.normalized?.high).toBe("0");
  });
});

describe("escapeCsvCell", () => {
  it("quotes and escapes internal quotes", () => {
    expect(escapeCsvCell('ACME "Air"')).toBe('"ACME ""Air"""');
  });
});

describe("getCountrySearchAliases", () => {
  it("includes common aliases for US, GB, and AE without duplicates", () => {
    const us = getCountrySearchAliases("US", "United States").map((a) => a.toLowerCase());
    expect(us).toContain("us");
    expect(us).toContain("usa");
    expect(us).toContain("united states");
    expect(us).toContain("united states of america");

    const gb = getCountrySearchAliases("GB", "United Kingdom").map((a) => a.toLowerCase());
    expect(gb).toContain("gb");
    expect(gb).toContain("uk");

    const ae = getCountrySearchAliases("AE", "United Arab Emirates").map((a) => a.toLowerCase());
    expect(ae).toContain("ae");
    expect(ae).toContain("uae");
  });

  it("returns code and name for countries without extra aliases", () => {
    expect(getCountrySearchAliases("PK", "Pakistan")).toEqual(["PK", "Pakistan"]);
  });
});
