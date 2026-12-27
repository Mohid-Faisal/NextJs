import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  COUNTRY_AUTOFILL_LIST,
  extractAllPhoneCodes,
  findExactCountryByCode,
  findExactCountryByName,
  findUniqueCountryByPhoneCode,
  normalizePhoneCode,
  resolveCountryMatch,
  searchCountries,
} from "@/lib/rates/countryAutofill";

describe("countryAutofill helpers", () => {
  it("normalizes single, prefixed, and multi phone codes", () => {
    assert.equal(normalizePhoneCode("1"), "+1");
    assert.equal(normalizePhoneCode("92"), "+92");
    assert.equal(normalizePhoneCode("+1-684"), "+1-684");
    assert.equal(normalizePhoneCode("+1-787 and 1-939"), "+1-787");
    assert.deepEqual(extractAllPhoneCodes("+1-787 and 1-939"), ["+1-787", "+1-939"]);
    assert.equal(normalizePhoneCode(""), "");
  });

  it("loads full ISO country list with normalized phone codes", () => {
    assert.ok(COUNTRY_AUTOFILL_LIST.length >= 240);
    const pk = findExactCountryByCode("pk");
    assert.ok(pk);
    assert.equal(pk.code, "PK");
    assert.equal(pk.name, "Pakistan");
    assert.equal(pk.phoneCode, "+92");
  });

  it("resolves countries by exact name or common alias", () => {
    assert.equal(findExactCountryByName("united arab emirates")?.code, "AE");
    assert.equal(findExactCountryByName("UAE")?.code, "AE");
    assert.equal(findExactCountryByName("USA")?.code, "US");
    assert.equal(findExactCountryByName("uk")?.code, "GB");
    assert.equal(findExactCountryByName("nonexistent"), null);
  });

  it("only auto-matches unique phone codes and avoids ambiguous shared codes", () => {
    assert.equal(findUniqueCountryByPhoneCode("+92")?.code, "PK");
    assert.equal(findUniqueCountryByPhoneCode("971")?.code, "AE");
    assert.equal(findUniqueCountryByPhoneCode("+44")?.code, "GB");
    assert.equal(findUniqueCountryByPhoneCode("+1"), null); // US, CA, UM share +1
    assert.equal(findUniqueCountryByPhoneCode("+7"), null); // RU, KZ share +7
  });

  it("resolves matched country prioritizing code then name then unique phone code", () => {
    assert.equal(resolveCountryMatch({ code: "AE", country: "", phoneCode: "" })?.code, "AE");
    assert.equal(resolveCountryMatch({ code: "", country: "Pakistan", phoneCode: "" })?.code, "PK");
    assert.equal(resolveCountryMatch({ code: "", country: "", phoneCode: "+971" })?.code, "AE");
    assert.equal(resolveCountryMatch({ code: "", country: "", phoneCode: "+1" }), null);
  });

  it("searches and ranks across code, country name, and phone code modes", () => {
    const byCode = searchCountries("AE", "code");
    assert.equal(byCode[0]?.code, "AE");

    const byCountry = searchCountries("emirates", "country");
    assert.equal(byCountry[0]?.code, "AE");

    const byPhone = searchCountries("+1", "phoneCode");
    assert.ok(byPhone.slice(0, 3).some((c) => c.code === "US"));
    assert.ok(byPhone.slice(0, 3).some((c) => c.code === "CA"));

    const bySecondaryPhone = searchCountries("1939", "phoneCode");
    assert.equal(bySecondaryPhone[0]?.code, "PR");
  });
});
