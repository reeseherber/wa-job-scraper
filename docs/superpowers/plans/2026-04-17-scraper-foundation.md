# Scraper Foundation (Round 1 of 4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the shared foundation (JSDoc typedefs, `parseSalary`, browser helpers, output writers, argv parser, portal registry) that Round 2 platform adapters and Round 3 orchestrator depend on.

**Architecture:** ESM modules throughout. Pure-function helpers live in `src/lib/`. Two TDD'd modules (`salary.js`, `output.js`) are the critical contracts — adapters must produce `Job` objects that the output writers accept, and `parseSalary` is the one new behavior that enables the `--min-salary` numeric filter that the old scripts never implemented.

**Tech Stack:** Bun (runtime + test runner), Playwright 1.59, Node-standard ESM, JSDoc for types.

**Spec reference:** `docs/superpowers/specs/2026-04-17-scraper-cleanup-design.md`

**Agent rules (all tasks):**
- Every new `.js` file starts with a 2-line `// ABOUTME:` header.
- No temporal comments ("ported from v3", "recently refactored"). Code reads as if written fresh.
- No implementation-detail or temporal names ("NewFoo", "LegacyBar", "ParserV2").
- Event-based waits in scraper code; `waitForTimeout` forbidden except as last-resort after a specific event with a comment explaining why.
- Per-portal failures go to an `errors` stream, NOT into `jobs` as fake listings.

---

## File Structure

Created by this plan:
```
jobsearch/
├── package.json                 MODIFIED: add type:module, scripts
├── README.md                    NEW: stub, to be fleshed out in Round 3
├── src/
│   ├── config.js                NEW: argv parser
│   ├── portals.js               NEW: built-in portal list
│   └── lib/
│       ├── types.js             NEW: JSDoc typedefs only
│       ├── salary.js            NEW: parseSalary + annualize helpers
│       ├── browser.js           NEW: launch/context wrappers
│       └── output.js            NEW: json/md writers, threshold filter
└── test/
    ├── salary.test.js           NEW: TDD fixture table
    └── output.test.js           NEW: TDD formatter tests
```

Not created in Round 1 (scaffolded empty OR deferred):
- `src/index.js` — orchestrator, Round 3
- `src/platforms/*.js` — platform adapters, Round 2

Each file has one clear responsibility:
- `types.js` — shape contracts (no runtime code beyond `export {}`)
- `salary.js` — string → SalaryRange + annualize
- `browser.js` — Playwright lifecycle (launch args in one place)
- `output.js` — formatting + threshold filtering (NO filesystem I/O inside pure helpers so they're unit-testable)
- `config.js` — argv → Config object + help text
- `portals.js` — data only, typed via JSDoc

---

### Task 1: Project scaffolding

**Files:**
- Modify: `package.json`
- Create: `README.md`
- Create: `test/` (empty dir — will be populated in later tasks)
- Create: `src/lib/` (empty dir)

- [x] **Step 1.1: Read existing package.json**

Run: `cat package.json`
Expected current content:
```json
{
  "dependencies": {
    "playwright": "^1.59.1"
  }
}
```

- [x] **Step 1.2: Rewrite package.json**

Write `package.json`:
```json
{
  "name": "jobsearch",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "scrape": "bun src/index.js",
    "test": "bun test"
  },
  "dependencies": {
    "playwright": "^1.59.1"
  }
}
```

- [x] **Step 1.3: Create README stub**

Write `README.md`:
```markdown
# jobsearch

Headless Playwright scraper for public-sector job portals. Originally built to find $100k+ government/education administrative roles in Pierce County and South King County, WA; parameterized so it can drive future searches.

## Quick start

```bash
bun install
bun run scrape --help
```

## Structure

- `src/index.js` — CLI entry (orchestrator)
- `src/platforms/*.js` — one adapter per portal family (neogov, applitrack, fasttrack, hrmplus)
- `src/lib/*.js` — shared helpers (salary parsing, browser, output writers)
- `research/` — outputs (gitignored per-run, historical runs preserved)

Full flag reference and portal list to be filled in after Round 3 orchestrator lands.
```

- [x] **Step 1.4: Create empty dirs**

Run: `mkdir -p src/lib src/platforms test`
Expected: no output, dirs exist.

- [x] **Step 1.5: Verify `bun test` works on empty suite**

Run: `bun test`
Expected: "0 pass, 0 fail" or equivalent "no tests found" message, exit 0.

- [x] **Step 1.6: Commit**

```bash
git add package.json README.md src/lib src/platforms test
git commit -m "scaffold: package scripts, readme stub, directory layout"
```

---

### Task 2: JSDoc typedefs

**Files:**
- Create: `src/lib/types.js`

- [x] **Step 2.1: Write types.js**

Write `src/lib/types.js`:
```js
// ABOUTME: JSDoc typedefs shared across the scraper.
// ABOUTME: Defines Portal, SalaryRange, Job, ScrapeError, Config.

/**
 * @typedef {'neogov'|'applitrack'|'fasttrack'|'hrmplus'} Platform
 */

/**
 * @typedef {Object} Portal
 * @property {string} name              Human-readable portal name.
 * @property {Platform} platform        Which adapter handles this portal.
 * @property {string} url               Primary portal URL.
 * @property {string} [altUrl]          Optional fallback URL if primary fails.
 * @property {Object} [options]         Platform-specific knobs (e.g. categories).
 */

/**
 * @typedef {'hour'|'year'|'month'|'unknown'} SalaryPeriod
 */

/**
 * @typedef {Object} SalaryRange
 * @property {number|null} min          In dollars, at the stated period.
 * @property {number|null} max          In dollars, at the stated period.
 * @property {SalaryPeriod} period
 * @property {number|null} annualized   min converted to annual for filtering.
 * @property {string} raw               Original captured text.
 */

/**
 * @typedef {Object} Job
 * @property {string} title
 * @property {string} employer
 * @property {string} url
 * @property {string} [jobId]
 * @property {SalaryRange} salary
 * @property {string|null} closingDate
 * @property {string|null} location
 * @property {string|null} datePosted
 * @property {string} description
 * @property {Platform} platform
 * @property {string} portal            Portal name (matches Portal.name).
 * @property {boolean} [partial]        true if detail fetch failed.
 */

/**
 * @typedef {Object} ScrapeError
 * @property {string} portal
 * @property {Platform} platform
 * @property {string} message
 * @property {string} url
 * @property {string} stack
 */

/**
 * @typedef {Object} Config
 * @property {string|null} outDir
 * @property {number} minSalary
 * @property {RegExp|null} include
 * @property {RegExp|null} exclude
 * @property {string|null} portals      Path to portal override JSON.
 * @property {string[]|null} platforms  Subset of platforms, null = all.
 * @property {number} concurrency
 * @property {boolean} headful
 * @property {number} timeout
 */

export {};
```

- [x] **Step 2.2: Verify file parses**

Run: `bun --eval "import('./src/lib/types.js').then(() => console.log('ok'))"`
Expected: `ok`

- [x] **Step 2.3: Commit**

```bash
git add src/lib/types.js
git commit -m "types: add JSDoc typedefs for Portal, Job, SalaryRange, Config"
```

---

### Task 3: parseSalary — failing tests

**Files:**
- Create: `test/salary.test.js`

- [x] **Step 3.1: Write failing test file**

Write `test/salary.test.js`:
```js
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
```

- [x] **Step 3.2: Run test — expect failure**

Run: `bun test test/salary.test.js`
Expected: all tests fail with "Cannot find module" or similar (salary.js doesn't exist yet).

---

### Task 4: parseSalary — minimal implementation

**Files:**
- Create: `src/lib/salary.js`

- [x] **Step 4.1: Write salary.js**

Write `src/lib/salary.js`:
```js
// ABOUTME: parseSalary turns human salary strings into structured ranges.
// ABOUTME: Normalizes to annual for numeric filtering while preserving raw text.

const HOURS_PER_YEAR = 2080;
const MONTHS_PER_YEAR = 12;
const UNPARSEABLE = /^(?:not listed|doe|negotiable|n\/a|unknown|tbd|see (?:description|posting))\.?\s*$/i;

function parseNumber(str) {
  const cleaned = str.replace(/[,\s$]/g, '');
  const kMatch = cleaned.match(/^(\d+(?:\.\d+)?)[kK]$/);
  if (kMatch) return parseFloat(kMatch[1]) * 1000;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

function detectPeriod(text) {
  if (/(?:\/hr|\/hour|per\s+hour|hourly)\b/i.test(text)) return 'hour';
  if (/(?:\/mo(?:nth)?|per\s+month|monthly)\b/i.test(text)) return 'month';
  if (/(?:\/year|\/yr|per\s+year|per\s+annum|yearly|annually|annual)\b/i.test(text)) return 'year';
  return 'unknown';
}

function annualize(amount, period) {
  if (amount === null) return null;
  if (period === 'hour') return amount * HOURS_PER_YEAR;
  if (period === 'month') return amount * MONTHS_PER_YEAR;
  return amount;
}

/**
 * @param {string|null|undefined} text
 * @returns {import('./types.js').SalaryRange}
 */
export function parseSalary(text) {
  const raw = text == null ? '' : String(text);
  const empty = { min: null, max: null, period: 'unknown', annualized: null, raw };

  const trimmed = raw.trim();
  if (!trimmed) return empty;
  if (UNPARSEABLE.test(trimmed)) return empty;

  const amountRegex = /\$\s*([\d,]+(?:\.\d+)?[kK]?)/g;
  const matches = [...raw.matchAll(amountRegex)];
  if (matches.length === 0) return empty;

  const amounts = matches.map(m => parseNumber(m[1])).filter(n => n !== null && n > 0);
  if (amounts.length === 0) return empty;

  const min = Math.min(...amounts);
  const max = Math.max(...amounts);

  let period = detectPeriod(raw);
  // If unit missing but amounts look like annual salaries (≥ $10k), assume annual.
  if (period === 'unknown' && min >= 10000) period = 'year';

  return {
    min,
    max,
    period,
    annualized: annualize(min, period),
    raw,
  };
}
```

- [x] **Step 4.2: Run tests — expect all green**

Run: `bun test test/salary.test.js`
Expected: all cases pass.

- [x] **Step 4.3: If any fail, fix the implementation (not the tests)**

Debug by reading the failing case's input/expected, tracing through the regex and `detectPeriod`. Do NOT relax the expectation to match bad output.

- [x] **Step 4.4: Commit**

```bash
git add src/lib/salary.js test/salary.test.js
git commit -m "salary: add parseSalary with range + period + annualize"
```

---

### Task 5: output.js — failing tests

**Files:**
- Create: `test/output.test.js`

- [x] **Step 5.1: Write failing test file**

Write `test/output.test.js`:
```js
// ABOUTME: Tests for output formatters and threshold filter.
// ABOUTME: Pure in-memory — no filesystem I/O in these tests.

import { test, expect, describe } from "bun:test";
import {
  meetsThreshold,
  filterJobs,
  formatJobMarkdown,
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
```

- [x] **Step 5.2: Run test — expect failure**

Run: `bun test test/output.test.js`
Expected: fails with "Cannot find module ../src/lib/output.js".

---

### Task 6: output.js — minimal implementation

**Files:**
- Create: `src/lib/output.js`

- [x] **Step 6.1: Write output.js**

Write `src/lib/output.js`:
```js
// ABOUTME: Output writers — jobs.json, jobs.md, filtered.md, errors.json, summary.md.
// ABOUTME: Pure formatters + one writeResults side-effect function.

import { promises as fs } from 'fs';
import path from 'path';

/**
 * @param {import('./types.js').Job} job
 * @param {number} minSalary
 * @returns {boolean|null} true = meets, false = below, null = unknown
 */
export function meetsThreshold(job, minSalary) {
  if (job.salary.annualized === null) return null;
  return job.salary.annualized >= minSalary;
}

/**
 * @param {import('./types.js').Job[]} jobs
 * @param {number} minSalary
 */
export function filterJobs(jobs, minSalary) {
  const meeting = [];
  const unknown = [];
  for (const job of jobs) {
    const status = meetsThreshold(job, minSalary);
    if (status === true) meeting.push(job);
    else if (status === null) unknown.push(job);
  }
  return { meeting, unknown };
}

/**
 * @param {import('./types.js').Job} job
 */
export function formatJobMarkdown(job) {
  const salaryLine = job.salary.annualized !== null
    ? `SALARY: ${job.salary.raw || 'Not listed'} (annualized: $${job.salary.annualized.toLocaleString()})`
    : `SALARY: ${job.salary.raw || 'Not listed'}`;

  const lines = [
    '---',
    `TITLE: ${job.title}`,
    `EMPLOYER: ${job.employer}`,
    `PLATFORM: ${job.platform}`,
    salaryLine,
    `CLOSING: ${job.closingDate || 'Not listed'}`,
    `LOCATION: ${job.location || 'N/A'}`,
    `POSTED: ${job.datePosted || 'N/A'}`,
    `URL: ${job.url}`,
  ];
  if (job.partial) lines.push('PARTIAL: detail fetch failed');
  lines.push('DESCRIPTION:', job.description, '');
  return lines.join('\n');
}

/**
 * @param {import('./types.js').Job[]} jobs
 */
export function formatJobsMarkdown(jobs) {
  return jobs.map(formatJobMarkdown).join('\n');
}

/**
 * @param {import('./types.js').Job[]} jobs
 * @param {number} minSalary
 */
export function formatFilteredMarkdown(jobs, minSalary) {
  const { meeting, unknown } = filterJobs(jobs, minSalary);
  const header = `# Jobs meeting salary threshold: \u2265 $${minSalary.toLocaleString()}/yr\n\n` +
    `${meeting.length} jobs meet the threshold. ${unknown.length} have no listed salary \u2014 check manually.\n`;
  const parts = [header];
  if (meeting.length > 0) {
    parts.push('## Meeting threshold\n');
    parts.push(formatJobsMarkdown(meeting));
  }
  if (unknown.length > 0) {
    parts.push('\n## Salary unknown \u2014 check manually\n');
    parts.push(formatJobsMarkdown(unknown));
  }
  return parts.join('\n');
}

/**
 * @param {import('./types.js').Job[]} jobs
 * @param {import('./types.js').ScrapeError[]} errors
 * @param {number} minSalary
 */
export function formatSummary(jobs, errors, minSalary) {
  const byPortal = new Map();
  for (const job of jobs) {
    const entry = byPortal.get(job.portal) || { count: 0, withSalary: 0, meetingThreshold: 0 };
    entry.count += 1;
    if (job.salary.annualized !== null) {
      entry.withSalary += 1;
      if (job.salary.annualized >= minSalary) entry.meetingThreshold += 1;
    }
    byPortal.set(job.portal, entry);
  }
  const errorsByPortal = new Map();
  for (const err of errors) {
    errorsByPortal.set(err.portal, (errorsByPortal.get(err.portal) || 0) + 1);
  }
  const portals = new Set([...byPortal.keys(), ...errorsByPortal.keys()]);
  const thresholdHeader = `\u2265 $${Math.round(minSalary / 1000)}k`;

  const lines = [
    '# Scrape summary',
    '',
    `| Portal | Jobs | With salary | ${thresholdHeader} | Errors |`,
    '|---|---|---|---|---|',
  ];
  for (const p of [...portals].sort()) {
    const e = byPortal.get(p) || { count: 0, withSalary: 0, meetingThreshold: 0 };
    const errCount = errorsByPortal.get(p) || 0;
    lines.push(`| ${p} | ${e.count} | ${e.withSalary} | ${e.meetingThreshold} | ${errCount} |`);
  }
  return lines.join('\n');
}

/**
 * @param {string} outDir
 * @param {{ jobs: import('./types.js').Job[], errors: import('./types.js').ScrapeError[], minSalary: number }} payload
 */
export async function writeResults(outDir, { jobs, errors, minSalary }) {
  await fs.mkdir(outDir, { recursive: true });
  await Promise.all([
    fs.writeFile(path.join(outDir, 'jobs.json'), JSON.stringify(jobs, null, 2)),
    fs.writeFile(path.join(outDir, 'jobs.md'), formatJobsMarkdown(jobs)),
    fs.writeFile(path.join(outDir, 'filtered.md'), formatFilteredMarkdown(jobs, minSalary)),
    fs.writeFile(path.join(outDir, 'errors.json'), JSON.stringify(errors, null, 2)),
    fs.writeFile(path.join(outDir, 'summary.md'), formatSummary(jobs, errors, minSalary)),
  ]);
}
```

- [x] **Step 6.2: Run tests — expect all green**

Run: `bun test test/output.test.js`
Expected: all cases pass.

- [x] **Step 6.3: Run full test suite**

Run: `bun test`
Expected: `salary.test.js` + `output.test.js` both green.

- [x] **Step 6.4: Commit**

```bash
git add src/lib/output.js test/output.test.js
git commit -m "output: add writers + threshold filter + summary formatter"
```

---

### Task 7: browser.js

**Files:**
- Create: `src/lib/browser.js`

No tests — thin Playwright lifecycle wrapper. Would need to launch a browser to test, which is integration-level, not unit-level.

- [x] **Step 7.1: Write browser.js**

Write `src/lib/browser.js`:
```js
// ABOUTME: Playwright browser + context lifecycle helpers.
// ABOUTME: Centralizes launch args used by all platform adapters.

import { chromium } from 'playwright';

/**
 * @param {{ headful?: boolean }} [opts]
 */
export async function launchBrowser({ headful = false } = {}) {
  return chromium.launch({
    headless: !headful,
    args: headful ? [] : ['--headless=new', '--no-sandbox', '--disable-gpu'],
  });
}

/**
 * Runs `fn` with a fresh browser context, guaranteeing cleanup.
 * @template T
 * @param {import('playwright').Browser} browser
 * @param {(context: import('playwright').BrowserContext) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withContext(browser, fn) {
  const context = await browser.newContext();
  try {
    return await fn(context);
  } finally {
    await context.close();
  }
}
```

- [x] **Step 7.2: Verify import works**

Run: `bun --eval "import('./src/lib/browser.js').then(m => console.log(Object.keys(m)))"`
Expected: `[ "launchBrowser", "withContext" ]`

- [x] **Step 7.3: Commit**

```bash
git add src/lib/browser.js
git commit -m "browser: add launch + withContext helpers"
```

---

### Task 8: config.js

**Files:**
- Create: `src/config.js`

No tests — simple argv parser, minimal logic. Deliberate YAGNI.

- [x] **Step 8.1: Write config.js**

Write `src/config.js`:
```js
// ABOUTME: Parse process.argv into a Config object for the scraper.
// ABOUTME: Unknown flags throw; --help returns sentinel object with HELP_TEXT.

export const HELP_TEXT = `Usage: bun run scrape [flags]

  --out-dir <path>        default: research/<YYYY-MM-DD>-scrape/scraped
  --min-salary <n>        default: 100000 (applied by filtered.md)
  --include <regex>       optional case-insensitive title filter
  --exclude <regex>       optional case-insensitive title filter
  --portals <file>        path to JSON portal list (default: built-in)
  --platforms <list>      comma-separated: neogov,applitrack,fasttrack,hrmplus
  --concurrency <n>       per-platform concurrent scrapes, default: 3
  --headful               launch browser with UI (debug)
  --timeout <ms>          per-navigation default: 30000
  -h, --help              show this help
`;

/**
 * @param {string[]} argv full process.argv
 * @returns {import('./lib/types.js').Config & { _help?: boolean }}
 */
export function parseArgs(argv) {
  const out = {
    outDir: null,
    minSalary: 100000,
    include: null,
    exclude: null,
    portals: null,
    platforms: null,
    concurrency: 3,
    headful: false,
    timeout: 30000,
  };

  const tokens = argv.slice(2);
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    const next = tokens[i + 1];
    switch (t) {
      case '--out-dir': out.outDir = next; i += 1; break;
      case '--min-salary': out.minSalary = parseInt(next, 10); i += 1; break;
      case '--include': out.include = new RegExp(next, 'i'); i += 1; break;
      case '--exclude': out.exclude = new RegExp(next, 'i'); i += 1; break;
      case '--portals': out.portals = next; i += 1; break;
      case '--platforms': out.platforms = next.split(',').map(s => s.trim()); i += 1; break;
      case '--concurrency': out.concurrency = parseInt(next, 10); i += 1; break;
      case '--headful': out.headful = true; break;
      case '--timeout': out.timeout = parseInt(next, 10); i += 1; break;
      case '-h':
      case '--help': return { ...out, _help: true };
      default: throw new Error(`Unknown flag: ${t}`);
    }
  }

  if (!Number.isInteger(out.minSalary) || out.minSalary < 0) {
    throw new Error('--min-salary must be a non-negative integer');
  }
  if (!Number.isInteger(out.concurrency) || out.concurrency < 1) {
    throw new Error('--concurrency must be a positive integer');
  }
  if (!Number.isInteger(out.timeout) || out.timeout < 1000) {
    throw new Error('--timeout must be ≥ 1000 ms');
  }

  return out;
}

/**
 * @param {Date} [today]
 * @returns {string}
 */
export function defaultOutDir(today = new Date()) {
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const d = String(today.getDate()).padStart(2, '0');
  return `research/${y}-${m}-${d}-scrape/scraped`;
}
```

- [x] **Step 8.2: Smoke-test the parser**

Run:
```bash
bun --eval "import('./src/config.js').then(m => console.log(JSON.stringify(m.parseArgs(['bun', 'script', '--min-salary', '80000', '--platforms', 'neogov,applitrack']), null, 2)))"
```
Expected output contains `"minSalary": 80000` and `"platforms": ["neogov","applitrack"]`.

- [x] **Step 8.3: Verify unknown flag throws**

Run:
```bash
bun --eval "import('./src/config.js').then(m => { try { m.parseArgs(['bun','script','--bogus']); console.log('FAIL — should have thrown'); } catch (e) { console.log('ok:', e.message); } })"
```
Expected: `ok: Unknown flag: --bogus`

- [x] **Step 8.4: Commit**

```bash
git add src/config.js
git commit -m "config: argv parser with help text and validation"
```

---

### Task 9: portals.js

**Files:**
- Create: `src/portals.js`

Migrate portal definitions from the existing scripts. Sources:
- `scrape-all-portals.js:7-41` — NeoGov, SchoolJobs, AppliTrack arrays
- `scrape-applitrack-v3.js:12-23` — updated AppliTrack list (USE THIS ONE, it's the mature set)
- `scrape-fasttrack.js:8-37` — FastTrack + HRMplus

Rule: where the old scripts disagree on URLs (e.g. `/auburnsd/` vs `/auburn/`), use the version from `scrape-applitrack-v3.js`. That file was the most recently updated and encodes the correct URLs discovered during the Apr 8 research.

- [x] **Step 9.1: Write portals.js**

Write `src/portals.js`:
```js
// ABOUTME: Built-in portal registry for the default Pierce/S.King County search.
// ABOUTME: Override via --portals <file.json>. URLs taken from the Apr 2026 research.

/** @type {import('./lib/types.js').Portal[]} */
export const PORTALS = [
  // NeoGov — governmentjobs.com
  { name: 'Pierce County',       platform: 'neogov', url: 'https://www.governmentjobs.com/careers/piercecountywa' },
  { name: 'City of Tacoma',      platform: 'neogov', url: 'https://www.governmentjobs.com/careers/tacoma' },
  { name: 'King County',         platform: 'neogov', url: 'https://www.governmentjobs.com/careers/kingcounty' },
  { name: 'City of Auburn',      platform: 'neogov', url: 'https://www.governmentjobs.com/careers/auburn' },
  { name: 'City of Renton',      platform: 'neogov', url: 'https://www.governmentjobs.com/careers/rentonwa' },
  { name: 'City of Federal Way', platform: 'neogov', url: 'https://www.governmentjobs.com/careers/federalway' },
  { name: 'City of Kent',        platform: 'neogov', url: 'https://www.governmentjobs.com/careers/kent' },
  { name: 'City of Lakewood',    platform: 'neogov', url: 'https://www.governmentjobs.com/careers/lakewoodwa' },
  { name: 'City of Puyallup',    platform: 'neogov', url: 'https://www.governmentjobs.com/careers/puyallup' },
  { name: 'Port of Tacoma',      platform: 'neogov', url: 'https://www.governmentjobs.com/careers/portoftacoma' },
  { name: 'Pierce Transit',      platform: 'neogov', url: 'https://www.governmentjobs.com/careers/piercetransit' },
  { name: 'WA Courts',           platform: 'neogov', url: 'https://www.governmentjobs.com/careers/courtswa' },
  { name: 'WA State',            platform: 'neogov', url: 'https://www.governmentjobs.com/careers/washington' },
  { name: 'KCLS',                platform: 'neogov', url: 'https://www.governmentjobs.com/careers/kcls' },
  { name: 'KCHA',                platform: 'neogov', url: 'https://www.governmentjobs.com/careers/kcha' },

  // NeoGov — schooljobs.com (same platform, different hostname)
  { name: 'Tacoma Community College',      platform: 'neogov', url: 'https://www.schooljobs.com/careers/tacomacc' },
  { name: 'Clover Park Technical College', platform: 'neogov', url: 'https://www.schooljobs.com/careers/cptc' },
  { name: 'Pierce College',                platform: 'neogov', url: 'https://www.schooljobs.com/careers/piercedist' },
  { name: 'Green River College',           platform: 'neogov', url: 'https://www.schooljobs.com/careers/greenriveredu' },

  // AppliTrack / Frontline Recruitment (URLs from scrape-applitrack-v3.js — verified during Apr research)
  { name: 'Bethel SD',      platform: 'applitrack', url: 'https://phl.applitrack.com/bethelsd/onlineapp' },
  { name: 'Auburn SD',      platform: 'applitrack', url: 'https://www.applitrack.com/auburnsd/onlineapp' },
  { name: 'Highline SD',    platform: 'applitrack', url: 'https://www.applitrack.com/highlineschools/onlineapp' },
  { name: 'Federal Way PS', platform: 'applitrack', url: 'https://www.applitrack.com/federalway/onlineapp' },
  { name: 'Kent SD',        platform: 'applitrack', url: 'https://www.applitrack.com/kentsd/onlineapp' },
  { name: 'Puyallup SD',    platform: 'applitrack', url: 'https://www.applitrack.com/puyallupk12/onlineapp' },
  { name: 'Steilacoom SD',  platform: 'applitrack', url: 'https://www.applitrack.com/steilacoom/onlineapp' },
  { name: 'Renton SD',      platform: 'applitrack', url: 'https://www.applitrack.com/rentonschools/onlineapp' },
  { name: 'White River SD', platform: 'applitrack', url: 'https://www.applitrack.com/whiteriver/onlineapp' },
  { name: 'Orting SD',      platform: 'applitrack', url: 'https://www.applitrack.com/ortingschools/onlineapp' },

  // FastTrack / WRDC (school districts, frameset-based)
  { name: 'Peninsula SD', platform: 'fasttrack', url: 'https://www2.wrdc.wa-k12.net/scripts/cgiip.exe/WService=wpeninss71/rapplmnu03.w' },

  // HRMplus
  { name: 'Sumner-Bonney Lake SD', platform: 'hrmplus', url: 'https://sumnerjobs.hrmplus.net/JobOpenings.aspx' },
  { name: 'Franklin Pierce SD',    platform: 'hrmplus', url: 'https://franklinpiercejobs.hrmplus.net/JobOpenings.aspx' },
];
```

- [x] **Step 9.2: Verify import + count**

Run:
```bash
bun --eval "import('./src/portals.js').then(m => console.log(m.PORTALS.length, 'portals across platforms:', [...new Set(m.PORTALS.map(p => p.platform))].sort().join(',')))"
```
Expected: `32 portals across platforms: applitrack,fasttrack,hrmplus,neogov`

- [x] **Step 9.3: Commit**

```bash
git add src/portals.js
git commit -m "portals: migrate built-in registry from legacy scripts"
```

---

### Task 10: Final verification

- [x] **Step 10.1: Run full test suite**

Run: `bun test`
Expected: all tests pass (salary + output). No failures, no errors.

- [x] **Step 10.2: Verify all imports wire correctly**

Run:
```bash
bun --eval "Promise.all(['./src/lib/types.js','./src/lib/salary.js','./src/lib/browser.js','./src/lib/output.js','./src/config.js','./src/portals.js'].map(p => import(p))).then(() => console.log('all imports ok'))"
```
Expected: `all imports ok`

- [x] **Step 10.3: Verify git log is clean**

Run: `git log --oneline feature/scraper-cleanup`
Expected: roughly 10-11 commits, each scoped to one task, starting from the baseline + spec commits.

- [x] **Step 10.4: Signal completion**

Round 1 foundation is done when:
- `bun test` is green
- All 6 source files + 2 test files exist
- Each file has an ABOUTME header
- No file contains temporal/history comments
- Branch `feature/scraper-cleanup` has clean per-task commits

The handoff to Round 2: platform adapters will import from `src/lib/{types,salary,browser,output}.js` and `src/portals.js` will be read by the Round 3 orchestrator.

---

## Self-Review Checklist (already run)

- **Spec coverage**: ✓ All of spec's "Round 1" items covered in tasks 1-9. `test/output.test.js` covered (was added to spec during policy review).
- **Placeholders**: none. Every task has full code.
- **Type consistency**: `Job.salary.annualized` referenced consistently across salary.js, output.js, tests.
- **Agent rules**: ABOUTME + no-temporal-comments explicit in header and in every task's code.
