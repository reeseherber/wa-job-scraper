# Platform Adapters (Round 2 of 4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development.

**Goal:** Port the four legacy scrapers into clean per-platform adapter modules that conform to the adapter interface and use Round 1's shared helpers.

**Architecture:** One adapter per platform family in `src/platforms/`. Each exports `async function scrape(browser, portal, config) → { jobs, errors }`. Adapters are self-contained — they import only from `src/lib/` (browser, salary, types), not from each other. Jobs produced match the `Job` typedef with structured `SalaryRange`. Errors go to a separate array, not masqueraded as jobs.

**Tech Stack:** Bun, Playwright 1.59, ESM. Round 1 helpers already in place.

**Spec reference:** `docs/superpowers/specs/2026-04-17-scraper-cleanup-design.md`
**Round 1 plan (reference only):** `docs/superpowers/plans/2026-04-17-scraper-foundation.md`
**Round 1 API surface (what you import):** see "Available from `src/lib/`" below.

**Parallelism:** The four tasks in this plan are **independent** — different files, different tests, no shared state. They can run in parallel subagents and merge in any order.

---

## Agent rules (apply to every adapter)

- **ABOUTME header** on every new `.js` file (2 lines).
- **No temporal comments.** Don't reference what the file replaces, what was "ported from," or which legacy file the logic came from.
- **No temporal / implementation-detail names.** The file name is `<platform>.js`; the exported function is `scrape`. Helpers stay unexported and avoid `NewFoo`, `LegacyBar`, etc.
- **Event-based waits.** Prefer `page.waitForSelector`, `page.waitForLoadState('networkidle')`, or `page.waitForResponse` over `page.waitForTimeout`. If a `waitForTimeout` is genuinely needed (e.g., debouncing after an interaction), add a comment explaining why.
- **Errors as data, not fake listings.** Per-portal fatal failures → push to `errors: ScrapeError[]`. Per-job-detail failures → return the listing-level data as a `Job` with `partial: true` and a blank `description`. **Never** push `{ title: 'ERROR', ... }` into `jobs`.
- **Structured salary via `parseSalary`.** Pull the best salary-looking text from the page (title row, detail page body), feed it to `parseSalary`, store the full `SalaryRange`. Do NOT leave salary as a string.
- **Fresh context per portal** via `withContext` from `src/lib/browser.js`.
- **ESM only.** `import`, `export`. No `require`.

---

## Available from `src/lib/`

```js
// src/lib/browser.js
import { withContext } from '../lib/browser.js';
// withContext(browser, async (context) => { ... })  — guarantees cleanup

// src/lib/salary.js
import { parseSalary } from '../lib/salary.js';
// parseSalary(text) → { min, max, period, annualized, raw }

// Types (JSDoc only — no runtime import needed)
// Portal: { name, platform, url, altUrl?, options? }
// Job: { title, employer, url, jobId?, salary, closingDate, location, datePosted, description, platform, portal, partial? }
// ScrapeError: { portal, platform, message, url, stack }
```

## Adapter contract

```js
/**
 * @param {import('playwright').Browser} browser
 * @param {import('../lib/types.js').Portal} portal
 * @param {import('../lib/types.js').Config} config
 * @returns {Promise<{ jobs: import('../lib/types.js').Job[], errors: import('../lib/types.js').ScrapeError[] }>}
 */
export async function scrape(browser, portal, config) { /* ... */ }
```

`config.timeout` is the per-navigation timeout in ms. `config.headful` is already honored by `launchBrowser`, not the adapter.

## Standard Job-from-partial-data helper (inline per adapter; no shared lib)

When an adapter has title + url but fails to fetch description:
```js
function partialJob(portal, title, url, salaryRaw = '') {
  return {
    title,
    employer: portal.name,
    url,
    salary: parseSalary(salaryRaw),
    closingDate: null,
    location: null,
    datePosted: null,
    description: '',
    platform: portal.platform,
    portal: portal.name,
    partial: true,
  };
}
```
Copy this into each adapter that needs it; small-enough DRY violation is fine.

---

## File Structure

Created by this plan:
```
jobsearch/
└── src/
    └── platforms/
        ├── neogov.js         NEW — governmentjobs.com + schooljobs.com
        ├── applitrack.js     NEW — AppliTrack / Frontline Recruitment
        ├── fasttrack.js      NEW — WRDC frameset
        └── hrmplus.js        NEW — HRMplus portals
```

Not modified by this plan:
- Anything in `src/lib/*` (Round 1 output — stable)
- `src/index.js` (Round 3)
- Legacy `scrape-*.js` files at repo root (Round 3 deletes them)
- `research/**`

---

### Task 1: NeoGov adapter

**Files:**
- Create: `src/platforms/neogov.js`

**Source to port from (read these for logic, don't copy verbatim):**
- `scrape-all-portals.js:43-172` — `scrapeNeoGov` function (governmentjobs.com)
- `scrape-all-portals.js:174-272` — `scrapeSchoolJobs` function (schooljobs.com, very similar)

**Notes:** Both governmentjobs.com and schooljobs.com run on the NeoGov platform with near-identical markup. Treat them as one adapter — the URL determines which host is used, the DOM logic is the same.

**Known issues in the legacy version — fix these:**
- Errors were pushed into `results` as fake listings with title `'ERROR'` or `'NO LISTINGS FOUND'`. Don't do that. Split into `jobs` / `errors`.
- `job.href.replace('/jobs/', '/jobs/newprint/')` — `.replace` with a string replaces only the first match, which is fine here (NeoGov URLs only have one `/jobs/`) but use a regex `/\/jobs\//` for clarity.
- The selector `a[href*="/jobs/"]` is overbroad and picks up sidebar / pagination links. Keep it (no better selector found in the research), but rely on the downstream title-length/blocklist filter.
- Had `waitForTimeout(3000)` after `networkidle`. Replace with `page.waitForSelector('a[href*="/jobs/"], body', { timeout: 10000 }).catch(() => {})` — if the listing hasn't rendered in 10s the page truly has no jobs.

**Salary extraction strategy:**
- Listing page: inspect the row around each link for any `$`-prefixed tokens.
- Detail (newprint) page: the whole body is text. Run `parseSalary` over the chunk matching `/\$[^$\n]*(?:hour|year|annually|monthly|\d+)/i` — first decent-looking match wins. Fall back to `parseSalary(listingRowText)`.

- [ ] **Step 1.1: Write the adapter**

Write `src/platforms/neogov.js`. Skeleton below; fill in the details by reading `scrape-all-portals.js:43-272`:

```js
// ABOUTME: NeoGov platform adapter (governmentjobs.com + schooljobs.com).
// ABOUTME: Scrapes listing + detail (newprint) pages; emits structured Job records.

import { withContext } from '../lib/browser.js';
import { parseSalary } from '../lib/salary.js';

const NEWPRINT_RE = /\/jobs\//;
const CLOSING_RE = /(?:Closing|Close|Deadline|Closes?).*?(\d{1,2}\/\d{1,2}\/\d{2,4})/i;

function partialJob(portal, title, url, salaryRaw = '') {
  return {
    title, employer: portal.name, url,
    salary: parseSalary(salaryRaw),
    closingDate: null, location: null, datePosted: null,
    description: '', platform: portal.platform, portal: portal.name, partial: true,
  };
}

async function extractListings(page) {
  return page.evaluate(() => {
    const links = document.querySelectorAll('a[href*="/jobs/"]');
    const out = [];
    for (const a of links) {
      const title = a.textContent.trim();
      const href = a.href;
      if (!title || title.length < 4) continue;
      if (/^(?:Sort|Filter|Apply|Home|Back|Next|Previous|Page|\d+)$/i.test(title)) continue;
      const row = a.closest('tr') || a.closest('.list-item') || a.parentElement;
      const rowText = row ? row.textContent.trim() : '';
      out.push({ title, href, rowText });
    }
    // Dedup by href
    const seen = new Set();
    return out.filter(item => seen.has(item.href) ? false : (seen.add(item.href), true));
  });
}

async function extractDetail(page, timeout) {
  return page.evaluate(({ closingPattern }) => {
    const body = document.body.textContent;
    const salaryCandidates = body.match(/\$[^\n$]{0,200}/g) || [];
    const bestSalary = salaryCandidates.find(s => /(?:hour|year|annually|monthly|\d{2,})/i.test(s)) || '';
    const closingMatch = body.match(new RegExp(closingPattern, 'i'));
    return {
      body: body.substring(0, 8000).trim(),
      salaryRaw: bestSalary.trim(),
      closingDate: closingMatch ? closingMatch[1] : null,
    };
  }, { closingPattern: CLOSING_RE.source });
}

/**
 * @param {import('playwright').Browser} browser
 * @param {import('../lib/types.js').Portal} portal
 * @param {import('../lib/types.js').Config} config
 */
export async function scrape(browser, portal, config) {
  /** @type {import('../lib/types.js').Job[]} */
  const jobs = [];
  /** @type {import('../lib/types.js').ScrapeError[]} */
  const errors = [];

  await withContext(browser, async (context) => {
    const page = await context.newPage();
    try {
      await page.goto(portal.url, { waitUntil: 'networkidle', timeout: config.timeout });
      await page.waitForSelector('a[href*="/jobs/"], body', { timeout: 10000 }).catch(() => {});
      const listings = await extractListings(page);

      for (const item of listings) {
        const printUrl = item.href.replace(NEWPRINT_RE, '/jobs/newprint/');
        try {
          await page.goto(printUrl, { waitUntil: 'networkidle', timeout: config.timeout });
          const detail = await extractDetail(page, config.timeout);
          const salaryText = detail.salaryRaw || item.rowText;
          jobs.push({
            title: item.title,
            employer: portal.name,
            url: item.href,
            salary: parseSalary(salaryText),
            closingDate: detail.closingDate,
            location: null,
            datePosted: null,
            description: detail.body,
            platform: portal.platform,
            portal: portal.name,
          });
        } catch (e) {
          jobs.push(partialJob(portal, item.title, item.href, item.rowText));
        }
      }
    } catch (e) {
      errors.push({
        portal: portal.name,
        platform: portal.platform,
        message: e.message,
        url: portal.url,
        stack: e.stack || '',
      });
    }
  });

  return { jobs, errors };
}
```

- [ ] **Step 1.2: Smoke-import test**

```bash
bun --eval "import('./src/platforms/neogov.js').then(m => console.log(typeof m.scrape))"
```
Expected: `function`

- [ ] **Step 1.3: Full test suite (ensure Round 1 still green)**

```bash
bun test
```
Expected: 33/0 (same as before — this task adds no tests, only an adapter).

- [ ] **Step 1.4: Commit**

```bash
git add src/platforms/neogov.js
git commit -m "platform: neogov adapter with structured salary + error split"
```

---

### Task 2: AppliTrack adapter

**Files:**
- Create: `src/platforms/applitrack.js`

**Source to port from:**
- `scrape-applitrack-v3.js:33-227` — the entire mature implementation, including `extractJobsFromPage`, `extractCategories`, `scrapePortal`

**Notes:** This is the most complex adapter. The legacy v3 implementation has a two-strategy approach:
1. Try `?all=1` first (works for most portals)
2. If that hits a Server Error (IIS) or 0 results, fall back to navigating categories individually

Preserve both strategies. The v3 version also dedups by `jobId` and extracts rich metadata from `<li>` items (Position Type, Date Posted, Location, Closing Date, Date Available). Keep that logic.

**Known issues — fix these:**
- Fatal portal failure produced a pseudo-Job with `title: 'NO JOBS FOUND'` or `'PORTAL ERROR'`. Split into `errors`.
- `waitForTimeout(2000)` after `networkidle` and after category clicks. Replace first one with `page.waitForSelector('body, [class*="JobList"]', { timeout: 10000 }).catch(() => {})`. Keep a comment-justified `waitForTimeout(1500)` only inside the category-click loop if category rendering is truly async and no selector is available to wait for (look at the legacy code to decide).
- Salary was regex-captured as a string (`salaryMatch[0]`). Run `parseSalary` on the whole description so we get structured output.
- URL construction: `${portal.base}/default.aspx?AppliTrackJobId=${job.jobId}&AppliTrackLayoutMode=detail&AppliTrackViewPosting=1` — keep that format for the detail URL.

**Portal.url convention:** In the new `src/portals.js`, AppliTrack portals use the **base** (without `/default.aspx`). E.g. `https://www.applitrack.com/kentsd/onlineapp`. The adapter appends `/default.aspx?all=1`, `/default.aspx`, or the detail-URL format as needed.

- [ ] **Step 2.1: Write the adapter**

Write `src/platforms/applitrack.js`. Use `scrape-applitrack-v3.js` as the reference; restructure to the adapter contract. The adapter should be roughly this shape:

```js
// ABOUTME: AppliTrack / Frontline Recruitment platform adapter.
// ABOUTME: Tries ?all=1 strategy; falls back to per-category navigation on failure.

import { withContext } from '../lib/browser.js';
import { parseSalary } from '../lib/salary.js';

function partialJob(portal, title, jobId, url, salaryRaw = '') {
  return {
    title, employer: portal.name, url, jobId,
    salary: parseSalary(salaryRaw),
    closingDate: null, location: null, datePosted: null,
    description: '', platform: portal.platform, portal: portal.name, partial: true,
  };
}

async function extractJobsFromPage(page) {
  // Port scrape-applitrack-v3.js:33-81 verbatim — the jobId + metadata extraction
  // is already well-factored. Return shape: [{ jobId, title, positionType?, datePosted?,
  // location?, closingDate?, dateAvailable?, inlineDesc }]
  return page.evaluate(() => {
    /* ... */
  });
}

async function extractCategories(page) {
  // Port scrape-applitrack-v3.js:84-98
  return page.evaluate(() => { /* ... */ });
}

/** @param {import('playwright').Browser} browser
 *  @param {import('../lib/types.js').Portal} portal
 *  @param {import('../lib/types.js').Config} config */
export async function scrape(browser, portal, config) {
  const jobs = [];
  const errors = [];

  await withContext(browser, async (context) => {
    const page = await context.newPage();
    try {
      // Strategy 1: ?all=1
      const allJobsUrl = `${portal.url}/default.aspx?all=1`;
      await page.goto(allJobsUrl, { waitUntil: 'networkidle', timeout: config.timeout });
      await page.waitForSelector('body', { timeout: 10000 }).catch(() => {});

      const pageText = await page.evaluate(() => document.body.textContent);
      const isServerError = /Server Error|Runtime Error/.test(pageText);

      let rawJobs = isServerError ? [] : await extractJobsFromPage(page);

      // Strategy 2: per-category
      if (rawJobs.length === 0) {
        const homeUrl = `${portal.url}/default.aspx`;
        await page.goto(homeUrl, { waitUntil: 'networkidle', timeout: config.timeout });
        const categories = await extractCategories(page);
        for (const cat of categories) {
          try {
            await page.goto(cat.href, { waitUntil: 'networkidle', timeout: config.timeout });
            const catJobs = await extractJobsFromPage(page);
            catJobs.forEach(j => { if (!j.positionType) j.positionType = cat.name; });
            rawJobs.push(...catJobs);
          } catch (e) {
            errors.push({
              portal: portal.name, platform: portal.platform,
              message: `category '${cat.name}': ${e.message}`,
              url: cat.href, stack: e.stack || '',
            });
          }
        }
        // Dedup by jobId
        const seen = new Set();
        rawJobs = rawJobs.filter(j => seen.has(j.jobId) ? false : (seen.add(j.jobId), true));
      }

      // Fetch full descriptions and build Job records
      for (const raw of rawJobs) {
        const detailUrl = `${portal.url}/default.aspx?AppliTrackJobId=${raw.jobId}&AppliTrackLayoutMode=detail&AppliTrackViewPosting=1`;
        let description = raw.inlineDesc;
        if (!description || description.length < 50) {
          try {
            await page.goto(detailUrl, { waitUntil: 'networkidle', timeout: config.timeout });
            description = await page.evaluate(() => {
              const main = document.querySelector('main') || document.querySelector('[id*="content"]') || document.body;
              return main.textContent.substring(0, 10000).trim();
            });
          } catch (e) {
            jobs.push(partialJob(portal, raw.title, raw.jobId, detailUrl, raw.inlineDesc || ''));
            continue;
          }
        }

        jobs.push({
          title: raw.title || `Unknown (JobID ${raw.jobId})`,
          employer: portal.name,
          url: detailUrl,
          jobId: raw.jobId,
          salary: parseSalary(description),
          closingDate: raw.closingDate || null,
          location: raw.location || null,
          datePosted: raw.datePosted || null,
          description: description.substring(0, 10000),
          platform: portal.platform,
          portal: portal.name,
        });
      }
    } catch (e) {
      errors.push({
        portal: portal.name, platform: portal.platform,
        message: e.message, url: portal.url, stack: e.stack || '',
      });
    }
  });

  return { jobs, errors };
}
```

The `extractJobsFromPage` and `extractCategories` internals need to be filled in — port them from `scrape-applitrack-v3.js` verbatim, dropping only temporal comments.

- [ ] **Step 2.2: Smoke-import test**

```bash
bun --eval "import('./src/platforms/applitrack.js').then(m => console.log(typeof m.scrape))"
```
Expected: `function`

- [ ] **Step 2.3: Full test suite**

```bash
bun test
```
Expected: 33/0.

- [ ] **Step 2.4: Commit**

```bash
git add src/platforms/applitrack.js
git commit -m "platform: applitrack adapter with ?all=1 + category fallback"
```

---

### Task 3: FastTrack adapter

**Files:**
- Create: `src/platforms/fasttrack.js`

**Source to port from:**
- `scrape-fasttrack.js:39-118` — `scrapeFastTrack` function

**Notes:** FastTrack/WRDC uses a frameset. The legacy logic:
1. Load the frameset URL
2. Find the `UserInfo` frame, click the first link (enters the job search)
3. Read job rows from the `Data` frame
4. For each row, navigate to its href inside the `Data` frame, extract detail text

**Known issues — fix these:**
- `NO DATA FRAME` / `ERROR` / `RAW PAGE TEXT` pushed as fake listings. Split into `errors`.
- `waitForTimeout(2000)` and `(3000)` after frame load and click. Replace with frame ready checks:
  - After `goto`: `await page.waitForLoadState('load')` + `page.waitForFunction(() => document.querySelector('frame[name="UserInfo"]'), { timeout: 10000 })`.
  - After clicking the search link: wait for the `Data` frame to contain a `<tr>`: `dataFrame.waitForSelector('tr', { timeout: 10000 })`.
- Dead code in legacy `scrapeFastTrack`: `const content = await dataFrame.evaluate(() => document.body.innerHTML);` — unused. Remove.
- Salary was never extracted from the description. Feed the extracted text through `parseSalary`.

- [ ] **Step 3.1: Write the adapter**

Write `src/platforms/fasttrack.js`:

```js
// ABOUTME: FastTrack / WRDC frameset platform adapter.
// ABOUTME: Navigates the UserInfo frame to reveal listings, reads the Data frame.

import { withContext } from '../lib/browser.js';
import { parseSalary } from '../lib/salary.js';

function partialJob(portal, title, url, salaryRaw = '') {
  return {
    title, employer: portal.name, url,
    salary: parseSalary(salaryRaw),
    closingDate: null, location: null, datePosted: null,
    description: '', platform: portal.platform, portal: portal.name, partial: true,
  };
}

/** @param {import('playwright').Browser} browser
 *  @param {import('../lib/types.js').Portal} portal
 *  @param {import('../lib/types.js').Config} config */
export async function scrape(browser, portal, config) {
  const jobs = [];
  const errors = [];

  await withContext(browser, async (context) => {
    const page = await context.newPage();
    try {
      await page.goto(portal.url, { waitUntil: 'load', timeout: config.timeout });

      const userFrame = page.frame('UserInfo');
      if (!userFrame) {
        errors.push({
          portal: portal.name, platform: portal.platform,
          message: `UserInfo frame not found; frames: ${page.frames().map(f => f.name()).join(',')}`,
          url: portal.url, stack: '',
        });
        return;
      }

      const searchLink = await userFrame.$('a');
      if (searchLink) {
        await searchLink.click();
      }

      const dataFrame = page.frame('Data');
      if (!dataFrame) {
        errors.push({
          portal: portal.name, platform: portal.platform,
          message: 'Data frame not found after click',
          url: portal.url, stack: '',
        });
        return;
      }

      await dataFrame.waitForSelector('tr', { timeout: 10000 }).catch(() => {});

      const rows = await dataFrame.evaluate(() => {
        const out = [];
        for (const tr of document.querySelectorAll('tr')) {
          const cells = tr.querySelectorAll('td');
          if (cells.length < 2) continue;
          const link = tr.querySelector('a');
          out.push({ text: tr.innerText.trim(), href: link ? link.href : null });
        }
        return out;
      });

      for (const row of rows) {
        if (!row.href) continue;
        try {
          await dataFrame.goto(row.href, { waitUntil: 'load', timeout: config.timeout });
          const detail = await dataFrame.evaluate(() => document.body.innerText);
          const title = row.text.split('\n')[0].trim() || row.text;
          jobs.push({
            title,
            employer: portal.name,
            url: row.href,
            salary: parseSalary(detail),
            closingDate: null,
            location: null,
            datePosted: null,
            description: detail.substring(0, 8000),
            platform: portal.platform,
            portal: portal.name,
          });
        } catch (e) {
          const title = row.text.split('\n')[0].trim() || row.text;
          jobs.push(partialJob(portal, title, row.href));
        }
      }
    } catch (e) {
      errors.push({
        portal: portal.name, platform: portal.platform,
        message: e.message, url: portal.url, stack: e.stack || '',
      });
    }
  });

  return { jobs, errors };
}
```

- [ ] **Step 3.2: Smoke-import test**

```bash
bun --eval "import('./src/platforms/fasttrack.js').then(m => console.log(typeof m.scrape))"
```
Expected: `function`

- [ ] **Step 3.3: Full test suite**

```bash
bun test
```
Expected: 33/0.

- [ ] **Step 3.4: Commit**

```bash
git add src/platforms/fasttrack.js
git commit -m "platform: fasttrack adapter with frame navigation"
```

---

### Task 4: HRMplus adapter

**Files:**
- Create: `src/platforms/hrmplus.js`

**Source to port from:**
- `scrape-fasttrack.js:228-267` — `scrapeHRMplus` function (despite the filename, it's generic HRMplus logic)

**Notes:** HRMplus portals are simple single-page job lists with links containing `JobID` or `ViewJob` in the href. Load the page, extract links, visit each for detail text.

**Known issues — fix these:**
- `ERROR` / `PAGE TEXT` fake listings. Split into `errors`.
- `waitForTimeout(2000)` after load; replace with `page.waitForSelector('a', { timeout: 10000 }).catch(() => {})`.
- Salary never extracted from detail. Feed through `parseSalary`.

- [ ] **Step 4.1: Write the adapter**

Write `src/platforms/hrmplus.js`:

```js
// ABOUTME: HRMplus platform adapter.
// ABOUTME: Flat job-list page; visits each link for detail text.

import { withContext } from '../lib/browser.js';
import { parseSalary } from '../lib/salary.js';

function partialJob(portal, title, url) {
  return {
    title, employer: portal.name, url,
    salary: parseSalary(''),
    closingDate: null, location: null, datePosted: null,
    description: '', platform: portal.platform, portal: portal.name, partial: true,
  };
}

/** @param {import('playwright').Browser} browser
 *  @param {import('../lib/types.js').Portal} portal
 *  @param {import('../lib/types.js').Config} config */
export async function scrape(browser, portal, config) {
  const jobs = [];
  const errors = [];

  await withContext(browser, async (context) => {
    const page = await context.newPage();
    try {
      await page.goto(portal.url, { waitUntil: 'networkidle', timeout: config.timeout });
      await page.waitForSelector('a', { timeout: 10000 }).catch(() => {});

      const links = await page.evaluate(() => {
        return [...document.querySelectorAll('a')]
          .map(a => ({ text: a.textContent.trim(), href: a.href }))
          .filter(l => l.href && /JobID|jobid|ViewJob/i.test(l.href) && l.text.length > 3);
      });

      for (const link of links) {
        try {
          await page.goto(link.href, { waitUntil: 'networkidle', timeout: config.timeout });
          const detail = await page.evaluate(() => document.body.innerText);
          jobs.push({
            title: link.text,
            employer: portal.name,
            url: link.href,
            salary: parseSalary(detail),
            closingDate: null,
            location: null,
            datePosted: null,
            description: detail.substring(0, 8000),
            platform: portal.platform,
            portal: portal.name,
          });
        } catch (e) {
          jobs.push(partialJob(portal, link.text, link.href));
        }
      }
    } catch (e) {
      errors.push({
        portal: portal.name, platform: portal.platform,
        message: e.message, url: portal.url, stack: e.stack || '',
      });
    }
  });

  return { jobs, errors };
}
```

- [ ] **Step 4.2: Smoke-import test**

```bash
bun --eval "import('./src/platforms/hrmplus.js').then(m => console.log(typeof m.scrape))"
```
Expected: `function`

- [ ] **Step 4.3: Full test suite**

```bash
bun test
```
Expected: 33/0.

- [ ] **Step 4.4: Commit**

```bash
git add src/platforms/hrmplus.js
git commit -m "platform: hrmplus adapter"
```

---

## Self-Review checks (apply to every adapter)

When done, each adapter should satisfy:

- [ ] 2-line `// ABOUTME:` header.
- [ ] Exports exactly one public function `scrape(browser, portal, config)`.
- [ ] Imports only from `../lib/browser.js` and `../lib/salary.js` (plus native modules if truly needed).
- [ ] All `page.waitForTimeout` calls (if any) have a comment explaining why an event wait wouldn't work.
- [ ] No `{ title: 'ERROR', ... }` or similar fake-listing pattern.
- [ ] `parseSalary` runs on real text for every job (not left as a raw string).
- [ ] Returns `{ jobs, errors }` — both arrays, never nullable.
- [ ] No temporal / history comments. No file-name references in comments.
- [ ] No dead code copy-pasted from the legacy scripts.

Round 2 is complete when all four adapters pass the above and `bun test` still reports 33/0 (no regressions from Round 1).
