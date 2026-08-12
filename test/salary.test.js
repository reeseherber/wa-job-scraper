// ABOUTME: Fixture-table tests for parseSalary.
// ABOUTME: Covers ranges, periods, K-notation, unicode dashes, edge cases.

import { test, expect, describe } from "bun:test";
import { parseSalary } from "../src/lib/salary.js";

const HOURS_PER_YEAR = 2080;

describe("parseSalary", () => {
  const cases = [
    {
      name: "simple annual range with dash",
      input: "$100,000 - $150,000 annually",
      want: { min: 100000, max: 150000, period: "year", annualized: 100000 },
    },
    {
      name: "en-dash range implies annual",
      input: "$100,000–$150,000",
      want: { min: 100000, max: 150000, period: "year", annualized: 100000 },
    },
    {
      name: "'to' range",
      input: "$100,000 to $150,000",
      want: { min: 100000, max: 150000, period: "year", annualized: 100000 },
    },
    {
      name: "K notation uppercase",
      input: "$81K-$144K",
      want: { min: 81000, max: 144000, period: "year", annualized: 81000 },
    },
    {
      name: "K notation lowercase",
      input: "$90k-$120k",
      want: { min: 90000, max: 120000, period: "year", annualized: 90000 },
    },
    {
      name: "explicit annually",
      input: "$100,000 annually",
      want: { min: 100000, max: 100000, period: "year", annualized: 100000 },
    },
    {
      name: "single dollar value, large enough to imply annual",
      input: "$100,000",
      want: { min: 100000, max: 100000, period: "year", annualized: 100000 },
    },
    {
      name: "hourly rate /hr",
      input: "$50/hr",
      want: { min: 50, max: 50, period: "hour", annualized: 50 * HOURS_PER_YEAR },
    },
    {
      name: "hourly rate 'per hour'",
      input: "$25.00 - $30.00 per hour",
      want: { min: 25, max: 30, period: "hour", annualized: 25 * HOURS_PER_YEAR },
    },
    {
      name: "hourly rate 'hourly'",
      input: "$45.50 hourly",
      want: { min: 45.5, max: 45.5, period: "hour", annualized: 45.5 * HOURS_PER_YEAR },
    },
    {
      name: "monthly",
      input: "$10,000 per month",
      want: { min: 10000, max: 10000, period: "month", annualized: 120000 },
    },
    {
      name: "DOE",
      input: "DOE",
      want: { min: null, max: null, period: "unknown", annualized: null },
    },
    {
      name: "Not listed",
      input: "Not listed",
      want: { min: null, max: null, period: "unknown", annualized: null },
    },
    {
      name: "Negotiable",
      input: "Negotiable",
      want: { min: null, max: null, period: "unknown", annualized: null },
    },
    {
      name: "empty string",
      input: "",
      want: { min: null, max: null, period: "unknown", annualized: null },
    },
    {
      name: "whitespace only",
      input: "   ",
      want: { min: null, max: null, period: "unknown", annualized: null },
    },
    {
      name: "no dollar sign returns empty",
      input: "100000",
      want: { min: null, max: null, period: "unknown", annualized: null },
    },
    {
      name: "sub-10k unknown period stays unknown",
      input: "$9,000",
      want: { min: 9000, max: 9000, period: "unknown", annualized: null },
    },
    {
      name: "biannual on sub-threshold value stays unknown",
      input: "$500 biannual",
      want: { min: 500, max: 500, period: "unknown", annualized: null },
    },
    {
      name: "null input safe",
      input: null,
      want: { min: null, max: null, period: "unknown", annualized: null },
    },
    {
      name: "undefined input safe",
      input: undefined,
      want: { min: null, max: null, period: "unknown", annualized: null },
    },
  ];

  for (const c of cases) {
    test(c.name, () => {
      const got = parseSalary(c.input);
      expect(got.min).toBe(c.want.min);
      expect(got.max).toBe(c.want.max);
      expect(got.period).toBe(c.want.period);
      expect(got.annualized).toBe(c.want.annualized);
      expect(got.raw).toBe(c.input == null ? "" : c.input);
    });
  }
});

describe("parseSalary: noisy body text", () => {
  test("ignores dollar amounts not near a period keyword; picks labeled range", () => {
    const body = "Donate $100.00 to the cause. SALARY $93,804.00 - $123,084.00 Annually. Apply now.";
    const got = parseSalary(body);
    expect(got.min).toBe(93804);
    expect(got.max).toBe(123084);
    expect(got.period).toBe("year");
    expect(got.annualized).toBe(93804);
  });

  test("SALARY section with Monthly+Annually — either interpretation annualizes the same", () => {
    const body = `Senior .NET Software Developer
SALARY

$7,817.00 - $10,257.00 Monthly

$93,804.00 - $123,084.00 Annually

LOCATION Olympia, WA`;
    const got = parseSalary(body);
    expect(got.annualized).toBeGreaterThanOrEqual(90000);
    expect(got.annualized).toBeLessThanOrEqual(95000);
    expect(["month", "year"]).toContain(got.period);
  });

  test("unlabeled range in a noisy body auto-detects annual when >=10k", () => {
    const body = "Some junk up here. $90,000 - $120,000 is the pay. More text.";
    const got = parseSalary(body);
    expect(got.min).toBe(90000);
    expect(got.max).toBe(120000);
    expect(got.period).toBe("year");
    expect(got.annualized).toBe(90000);
  });

  test("hourly rate buried in a body", () => {
    const body = "We're hiring. $50/hr. Apply today.";
    const got = parseSalary(body);
    expect(got.min).toBe(50);
    expect(got.period).toBe("hour");
    expect(got.annualized).toBe(50 * HOURS_PER_YEAR);
  });

  test("body with only footer noise and no period keyword returns no salary", () => {
    const body = "$100.00) U.S. DOLLARS. Site © 2026 City of Somewhere. More footer.";
    const got = parseSalary(body);
    expect(got.annualized).toBeNull();
  });

  test("range with no nearby period keyword but 'monthly' elsewhere in body stays annual", () => {
    const body = "Base Pay Range: $90,300 - $162,800 Corporate Bonus 15%. Employees receive a monthly stipend for parking. Other benefits apply.";
    const got = parseSalary(body);
    expect(got.min).toBe(90300);
    expect(got.max).toBe(162800);
    expect(got.period).toBe("year");
    expect(got.annualized).toBe(90300);
  });

  test("body with both unrelated $ amount and single labeled salary picks the labeled one", () => {
    const body = "Processing fee $25.00. Compensation: $85,000 annually. Apply by email.";
    const got = parseSalary(body);
    expect(got.min).toBe(85000);
    expect(got.period).toBe("year");
    expect(got.annualized).toBe(85000);
  });
});
