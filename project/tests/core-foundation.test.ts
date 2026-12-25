import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  buildShipmentDebitTransactionLineDescription,
  escapeHtml,
  formatCompact,
  formatDateShort,
  formatDisplayDate,
  formatMoney,
  generateVendorInvoiceNumber,
  getColumnIndex,
  getInitials,
  getStatusBadgeClass,
  isUniqueViolation,
  money,
  monthKey,
  monthLabel,
  normalizeZoneKey,
  numberToWords,
  parseAmount,
  parseFlexibleDate,
  parseListPaging,
  pctChange,
  resolvePeriodRange,
  round2,
} from "@/lib/core/format";
import {
  computeDateRangeForPeriod,
  generateSubPeriods,
  resolvePeriodDateRange,
} from "@/lib/accounts/periodDateRange";
import {
  defaultAccounts,
  resolveDefaultPaymentAccounts,
  type ChartAccountLike,
} from "@/lib/accounts/defaultAccounts";

const mockGetSession = vi.fn();
const mockCheckPermissionForSession = vi.fn();

vi.mock("@/lib/core/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/core/auth")>();
  return {
    ...actual,
    getSession: (...args: unknown[]) => mockGetSession(...args),
    checkPermissionForSession: (...args: unknown[]) =>
      mockCheckPermissionForSession(...args),
  };
});

import { createHandler, HttpError, ok } from "@/lib/api/handler";

const BASE_SESSION = {
  userId: 7,
  email: "owner@example.com",
  name: "Owner",
  organizationId: 42,
  orgRole: "ADMIN",
  platformRole: null,
  planCode: "pro",
};

function makeReq(
  url: string,
  init?: ConstructorParameters<typeof NextRequest>[1]
): NextRequest {
  return new NextRequest(url, init);
}

const EMPTY_CTX = { params: Promise.resolve({}) };

describe("createHandler (API foundation)", () => {
  const prevCronSecret = process.env.CRON_SECRET;

  beforeEach(() => {
    mockGetSession.mockReset();
    mockCheckPermissionForSession.mockReset();
    mockCheckPermissionForSession.mockResolvedValue(null);
  });

  afterEach(() => {
    if (prevCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCronSecret;
  });

  it("returns 401 when unauthenticated on default session route", async () => {
    mockGetSession.mockResolvedValue(null);
    const handler = createHandler(async () => ok({ ok: true }));
    const res = await handler(makeReq("http://localhost/api/test"), EMPTY_CTX);
    expect(res.status).toBe(401);
  });

  it("enforces superAdmin gate (403 for non-superAdmin, 200 for SUPER_ADMIN)", async () => {
    mockGetSession.mockResolvedValueOnce(BASE_SESSION);
    const handler = createHandler({ auth: "superAdmin" }, async ({ orgId }) =>
      ok({ orgId })
    );
    const denied = await handler(makeReq("http://localhost/api/admin"), EMPTY_CTX);
    expect(denied.status).toBe(403);

    mockGetSession.mockResolvedValueOnce({
      ...BASE_SESSION,
      platformRole: "SUPER_ADMIN",
    });
    const allowed = await handler(makeReq("http://localhost/api/admin"), EMPTY_CTX);
    expect(allowed.status).toBe(200);
    expect(await allowed.json()).toEqual({ orgId: 42 });
  });

  it("calls getSession() exactly once even when permission option is enabled", async () => {
    mockGetSession.mockResolvedValue(BASE_SESSION);
    mockCheckPermissionForSession.mockResolvedValue(null);

    const handler = createHandler({ permission: "manage_billing" }, async ({ orgId }) =>
      ok({ orgId })
    );
    const res = await handler(makeReq("http://localhost/api/accounts"), EMPTY_CTX);
    expect(res.status).toBe(200);
    expect(mockGetSession).toHaveBeenCalledTimes(1);
    expect(mockCheckPermissionForSession).toHaveBeenCalledWith(
      BASE_SESSION,
      "manage_billing"
    );
  });

  it("returns permission denial response from checkPermissionForSession", async () => {
    mockGetSession.mockResolvedValue(BASE_SESSION);
    mockCheckPermissionForSession.mockResolvedValue(
      NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 })
    );

    const handler = createHandler({ permission: "manage_billing" }, async () =>
      ok({ ok: true })
    );
    const res = await handler(makeReq("http://localhost/api/accounts"), EMPTY_CTX);
    expect(res.status).toBe(403);
  });

  it("enforces org roles gate while allowing SUPER_ADMIN bypass", async () => {
    mockGetSession.mockResolvedValueOnce({ ...BASE_SESSION, orgRole: "STAFF" });
    const handler = createHandler({ roles: ["OWNER", "ADMIN"] }, async () =>
      ok({ ok: true })
    );
    const denied = await handler(makeReq("http://localhost/api/org"), EMPTY_CTX);
    expect(denied.status).toBe(403);

    mockGetSession.mockResolvedValueOnce({
      ...BASE_SESSION,
      orgRole: "STAFF",
      platformRole: "SUPER_ADMIN",
    });
    const allowed = await handler(makeReq("http://localhost/api/org"), EMPTY_CTX);
    expect(allowed.status).toBe(200);
  });

  it("enforces cron secret (503 missing env, 401 wrong header, 200 valid bearer)", async () => {
    const handler = createHandler({ auth: "cron" }, async () => ok({ ran: true }));

    delete process.env.CRON_SECRET;
    expect((await handler(makeReq("http://localhost/api/cron"), EMPTY_CTX)).status).toBe(503);

    process.env.CRON_SECRET = "top-secret-cron";
    expect((await handler(makeReq("http://localhost/api/cron"), EMPTY_CTX)).status).toBe(401);

    const okRes = await handler(
      makeReq("http://localhost/api/cron", {
        headers: { authorization: "Bearer top-secret-cron" },
      }),
      EMPTY_CTX
    );
    expect(okRes.status).toBe(200);
  });

  it("validates bodySchema, parseIdParam, HttpError, and Prisma P2002/P2025/P2003 errors", async () => {
    mockGetSession.mockResolvedValue(BASE_SESSION);
    const schema = z.object({ name: z.string().min(2) });

    const handler = createHandler(
      { bodySchema: schema, parseIdParam: "id" },
      async ({ body, id }) => ok({ id, name: body.name })
    );

    const badBody = await handler(
      makeReq("http://localhost/api/items/5", {
        method: "POST",
        body: JSON.stringify({ name: "a" }),
      }),
      { params: Promise.resolve({ id: "5" }) }
    );
    expect(badBody.status).toBe(400);

    const badId = await handler(
      makeReq("http://localhost/api/items/abc", {
        method: "POST",
        body: JSON.stringify({ name: "Valid" }),
      }),
      { params: Promise.resolve({ id: "abc" }) }
    );
    expect(badId.status).toBe(400);

    const good = await handler(
      makeReq("http://localhost/api/items/12", {
        method: "POST",
        body: JSON.stringify({ name: "Valid" }),
      }),
      { params: Promise.resolve({ id: "12" }) }
    );
    expect(good.status).toBe(200);
    expect(await good.json()).toEqual({ id: 12, name: "Valid" });

    const httpErrHandler = createHandler({ auth: "none" }, async () => {
      throw new HttpError(422, "Unprocessable");
    });
    expect((await httpErrHandler(makeReq("http://localhost/api/x"), EMPTY_CTX)).status).toBe(422);

    const p2002 = createHandler({ auth: "none" }, async () => {
      throw { code: "P2002", meta: { target: ["email"] } };
    });
    expect((await p2002(makeReq("http://localhost/api/x"), EMPTY_CTX)).status).toBe(409);

    const p2025 = createHandler({ auth: "none" }, async () => {
      throw { code: "P2025" };
    });
    expect((await p2025(makeReq("http://localhost/api/x"), EMPTY_CTX)).status).toBe(404);

    const p2003 = createHandler({ auth: "none" }, async () => {
      throw { code: "P2003" };
    });
    expect((await p2003(makeReq("http://localhost/api/x"), EMPTY_CTX)).status).toBe(400);
  });
});

describe("core/format utilities", () => {
  it("formats numbers, money, compact figures, words, dates, and HTML safely", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(money({ toNumber: () => 42.5 })).toBe(42.5);
    expect(escapeHtml(`<script>"x"&'y'</script>`)).toBe(
      "&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/script&gt;"
    );
    expect(formatMoney(12500.5, { currency: "USD" })).toBe("$12,500.50");
    expect(formatMoney(-500, { currency: "PKR", decimals: 0 })).toBe("-Rs 500");
    expect(formatCompact(1_550_000)).toBe("1.55M");
    expect(formatCompact(-2400)).toBe("-2.4K");
    expect(formatDisplayDate(null)).toBe("-");
    expect(formatDateShort("2026-03-05T00:00:00Z")).toContain("26");
    expect(getInitials("Muhammad Ali")).toBe("MA");
    expect(getInitials("Solo")).toBe("SO");
    expect(getStatusBadgeClass("Delivered")).toContain("emerald");
    expect(getStatusBadgeClass("Overdue")).toContain("red");
    expect(numberToWords(0)).toBe("Zero");
    expect(numberToWords(1234)).toBe("One Thousand Two Hundred Thirty Four");
    expect(numberToWords(42.5)).toBe("Forty Two and Fifty/100");
  });

  it("handles periods, keys, zones, Excel helpers, and invoice helpers", () => {
    const fixedNow = new Date(2026, 2, 15); // Mar 15, 2026 (FY starts Jul 1, 2025)
    const fy = resolvePeriodRange("financialyear", null, null, fixedNow);
    expect(fy.from?.getFullYear()).toBe(2025);
    expect(fy.from?.getMonth()).toBe(6);
    expect(fy.prevFrom).not.toBeNull();

    expect(monthKey(new Date(2026, 0, 5))).toBe("2026-01");
    expect(monthLabel("2026-01")).toContain("Jan");
    expect(pctChange(120, 100)).toBe(20);
    expect(pctChange(100, 0)).toBeNull();
    expect(normalizeZoneKey("Zone 03")).toBe("3");
    expect(getColumnIndex(["Invoice_No", "Total Amount"], "total amount")).toBe(1);
    expect(parseAmount("1,250.75")).toBe(1250.75);
    expect(parseFlexibleDate("15/03/2026")?.getFullYear()).toBe(2026);
    expect(generateVendorInvoiceNumber("600010")).toBe("600012");
    expect(
      buildShipmentDebitTransactionLineDescription("TRK-1", "UK", "Box", 5)
    ).toBe("Tracking: TRK-1 | Country: UK | Type: Box | Weight: 5Kg");
    expect(isUniqueViolation({ code: "P2002", meta: { target: ["invoiceNumber"] } })).toBe(
      true
    );
    expect(isUniqueViolation({ code: "P2002", meta: { target: ["trackingId"] } })).toBe(
      false
    );
    expect(parseListPaging(new URLSearchParams("page=2&limit=25"))).toEqual({
      page: 2,
      take: 25,
      skip: 25,
    });
  });
});

describe("accounts/periodDateRange", () => {
  it("resolves presets including all, financialyear, and endOfMonth", () => {
    const fixedNow = new Date(2026, 2, 15); // Mar 15, 2026
    expect(resolvePeriodDateRange("all", { now: fixedNow })).toEqual({
      startDate: "",
      endDate: "",
    });
    expect(resolvePeriodDateRange("month", { now: fixedNow })).toEqual({
      startDate: "2026-03-01",
      endDate: "2026-03-15",
    });
    expect(resolvePeriodDateRange("month", { endOfMonth: true, now: fixedNow })).toEqual({
      startDate: "2026-03-01",
      endDate: "2026-03-31",
    });
    expect(resolvePeriodDateRange("financialyear", { now: fixedNow })).toEqual({
      startDate: "2025-07-01",
      endDate: "2026-03-15",
    });
    expect(computeDateRangeForPeriod("month", "", "")?.from.getDate()).toBe(1);
  });

  it("generates monthly and quarterly sub-periods cleanly", () => {
    const months = generateSubPeriods("2026-01-01", "2026-03-31", "monthly");
    expect(months).toHaveLength(3);
    expect(months[0]).toEqual({
      label: "Jan 2026",
      startDate: "2026-01-01",
      endDate: "2026-01-31",
    });

    const quarters = generateSubPeriods("2026-01-01", "2026-06-30", "quarterly");
    expect(quarters).toHaveLength(2);
    expect(quarters[0].label).toBe("Q1 2026");
    expect(quarters[1].label).toBe("Q2 2026");
  });
});

describe("accounts/defaultAccounts", () => {
  const sampleAccounts: ChartAccountLike[] = defaultAccounts.map((a, idx) => ({
    id: idx + 1,
    code: a.code,
    accountName: a.accountName,
    category: a.category,
  }));

  const idOf = (code: string) => sampleAccounts.find((a) => a.code === code)!.id;

  it("maps EXPENSE, INCOME, TRANSFER, EQUITY, and ADJUSTMENT transactions faithfully", () => {
    expect(
      resolveDefaultPaymentAccounts(sampleAccounts, "EXPENSE", "Vendor Payment", "BANK_TRANSFER")
    ).toEqual({ debitAccountId: idOf("2101"), creditAccountId: idOf("1102") });

    expect(
      resolveDefaultPaymentAccounts(sampleAccounts, "EXPENSE", "Fuel", "CASH")
    ).toEqual({ debitAccountId: idOf("4104"), creditAccountId: idOf("1101") });

    expect(
      resolveDefaultPaymentAccounts(sampleAccounts, "INCOME", "Customer Payment", "CASH")
    ).toEqual({ debitAccountId: idOf("1101"), creditAccountId: idOf("1103") });

    expect(
      resolveDefaultPaymentAccounts(
        sampleAccounts,
        "INCOME",
        "Logistics Services Revenue",
        "BANK_TRANSFER"
      )
    ).toEqual({ debitAccountId: idOf("1102"), creditAccountId: idOf("5101") });

    expect(
      resolveDefaultPaymentAccounts(sampleAccounts, "TRANSFER", "Cash to Bank", "CASH")
    ).toEqual({ debitAccountId: idOf("1101"), creditAccountId: idOf("1102") });

    expect(
      resolveDefaultPaymentAccounts(sampleAccounts, "EQUITY", "Retained Earnings", "BANK_TRANSFER")
    ).toEqual({ debitAccountId: idOf("1102"), creditAccountId: idOf("3102") });

    expect(
      resolveDefaultPaymentAccounts(sampleAccounts, "ADJUSTMENT", "Balance Adjustment", "CASH")
    ).toEqual({ debitAccountId: idOf("1101"), creditAccountId: idOf("1103") });
  });
});
