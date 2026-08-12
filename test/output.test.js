// ABOUTME: Tests for output formatters and threshold filter.
// ABOUTME: Pure in-memory — no filesystem I/O in these tests.

import { test, expect, describe } from "bun:test";
import {
  meetsThreshold,
  filterJobs,
  formatJobMarkdown,
  formatFilteredMarkdown,
  formatSummary,
} from "../src/lib/output.js";

const mkSalary = (overrides = {}) => ({
  min: 100000,
  max: 150000,
  period: 'year',
  annualized: 100000,
  raw: '$100,000-$150,000',
  ...overrides,
});

const mkJob = (overrides = {}) => ({
  title: 'Test role',
  employer: 'Test co',
  platform: 'neogov',
  portal: 'TestPortal',
  url: 'https://example.com/job/1',
  closingDate: null,
  location: null,
  datePosted: null,
  description: 'desc',
  salary: mkSalary(),
  ...overrides,
});

describe("meetsThreshold", () => {
  test("true when annualized >= threshold", () => {
    expect(meetsThreshold(mkJob(), 100000)).toBe(true);
    expect(meetsThreshold(mkJob({ salary: mkSalary({ annualized: 200000 }) }), 100000)).toBe(true);
  });
  test("false when annualized < threshold", () => {
    expect(meetsThreshold(mkJob({ salary: mkSalary({ annualized: 80000 }) }), 100000)).toBe(false);
  });
  test("null when annualized is null (unknown salary)", () => {
    expect(meetsThreshold(mkJob({ salary: mkSalary({ annualized: null }) }), 100000)).toBeNull();
  });
  test("true at exact threshold (>= semantics)", () => {
    expect(meetsThreshold(mkJob({ salary: mkSalary({ annualized: 100000 }) }), 100000)).toBe(true);
  });
  test("null when job.salary itself is null", () => {
    expect(meetsThreshold({ ...mkJob(), salary: null }, 100000)).toBeNull();
  });
});

describe("filterJobs", () => {
  test("splits meeting / unknown, drops below-threshold", () => {
    const jobs = [
      mkJob({ title: 'A', salary: mkSalary({ annualized: 120000 }) }),
      mkJob({ title: 'B', salary: mkSalary({ annualized: 50000 }) }),
      mkJob({ title: 'C', salary: mkSalary({ annualized: null, raw: 'DOE' }) }),
    ];
    const { meeting, unknown } = filterJobs(jobs, 100000);
    expect(meeting).toHaveLength(1);
    expect(meeting[0].title).toBe('A');
    expect(unknown).toHaveLength(1);
    expect(unknown[0].title).toBe('C');
  });
});

describe("formatJobMarkdown", () => {
  test("shows annualized hint when known", () => {
    const md = formatJobMarkdown(mkJob({
      salary: mkSalary({ min: 50, max: 50, period: 'hour', annualized: 104000, raw: '$50/hr' }),
    }));
    expect(md).toContain('SALARY: $50/hr');
    expect(md).toContain('annualized: $104,000');
  });
  test("no annualized hint when null", () => {
    const md = formatJobMarkdown(mkJob({
      salary: mkSalary({ min: null, max: null, period: 'unknown', annualized: null, raw: 'DOE' }),
    }));
    expect(md).toContain('SALARY: DOE');
    expect(md).not.toContain('annualized');
  });
  test("shows PARTIAL flag when set", () => {
    const md = formatJobMarkdown(mkJob({ partial: true }));
    expect(md).toContain('PARTIAL');
  });
  test("omits PARTIAL when unset", () => {
    const md = formatJobMarkdown(mkJob());
    expect(md).not.toContain('PARTIAL');
  });
});

describe("formatFilteredMarkdown", () => {
  test("splits meeting vs unknown, omits below-threshold", () => {
    const jobs = [
      mkJob({ title: 'Meets', salary: mkSalary({ annualized: 120000 }) }),
      mkJob({ title: 'Below', salary: mkSalary({ annualized: 50000 }) }),
      mkJob({ title: 'Unknown', salary: mkSalary({ annualized: null, raw: 'DOE' }) }),
    ];
    const md = formatFilteredMarkdown(jobs, 100000);
    expect(md).toContain('\u2265 $100,000/yr');
    expect(md).toContain('## Meeting threshold');
    expect(md).toContain('## Salary unknown');
    expect(md).toContain('TITLE: Meets');
    expect(md).toContain('TITLE: Unknown');
    expect(md).not.toContain('TITLE: Below');
  });
  test("omits sections when no jobs in that bucket", () => {
    const jobs = [mkJob({ title: 'OnlyMeets', salary: mkSalary({ annualized: 150000 }) })];
    const md = formatFilteredMarkdown(jobs, 100000);
    expect(md).toContain('## Meeting threshold');
    expect(md).not.toContain('## Salary unknown');
  });
});

describe("formatSummary", () => {
  test("groups by portal with counts", () => {
    const jobs = [
      mkJob({ portal: 'A', salary: mkSalary({ annualized: 120000 }) }),
      mkJob({ portal: 'A', salary: mkSalary({ annualized: 80000 }) }),
      mkJob({ portal: 'B', salary: mkSalary({ annualized: null }) }),
    ];
    const errors = [{ portal: 'B', platform: 'neogov', message: 'boom', url: '', stack: '' }];
    const summary = formatSummary(jobs, errors, 100000);
    expect(summary).toContain('| A | 2 | 2 | 1 | 0 |');
    expect(summary).toContain('| B | 1 | 0 | 0 | 1 |');
  });
  test("includes portals that only had errors", () => {
    const errors = [{ portal: 'OnlyErrors', platform: 'applitrack', message: 'boom', url: '', stack: '' }];
    const summary = formatSummary([], errors, 100000);
    expect(summary).toContain('| OnlyErrors | 0 | 0 | 0 | 1 |');
  });
});
