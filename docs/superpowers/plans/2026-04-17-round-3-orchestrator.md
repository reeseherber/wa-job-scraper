# Round 3: Orchestrator + README + Legacy Cleanup

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a working `bun run scrape` entry-point that glues config + portals + adapters + output together; write the user-facing README; delete the 4 legacy `scrape-*.js` files.

**Architecture:** `src/index.js` is the only executable. It parses argv, loads portals (built-in or JSON override), filters by `--platforms`, launches one shared browser via `launchBrowser`, groups portals by platform, runs adapters with per-platform concurrency limits, applies `--include`/`--exclude` title filters post-scrape, and calls `writeResults` at the end. Errors from any adapter are collected but never fatal — one bad portal must not crash the run.

**Tech Stack:** Bun + ESM + Playwright + ES2022 (top-level await ok).

---

## File Structure

- Create: `src/index.js` — orchestrator; starts with `#!/usr/bin/env bun` and `await main()` at file bottom so `bun run src/index.js` works.
- Create/overwrite: `README.md` — user-facing docs (install, quickstart, flags, output files, extending to new regions).
- Delete: `scrape-all-portals.js`, `scrape-applitrack.js`, `scrape-applitrack-v3.js`, `scrape-fasttrack.js` (legacy).

---

## Task 1: Orchestrator (`src/index.js`)

**Files:**
- Create: `src/index.js`

- [ ] **Step 1: Write the file**

```javascript
#!/usr/bin/env bun
// ABOUTME: Orchestrator — parses argv, runs platform adapters, writes results.
// ABOUTME: Single executable entry point; errors from adapters become data, not crashes.

import { promises as fs } from 'fs';
import path from 'path';
import { parseArgs, defaultOutDir, HELP_TEXT } from './config.js';
import { PORTALS as BUILTIN_PORTALS } from './portals.js';
import { launchBrowser } from './lib/browser.js';
import { writeResults } from './lib/output.js';
import * as neogov from './platforms/neogov.js';
import * as applitrack from './platforms/applitrack.js';
import * as fasttrack from './platforms/fasttrack.js';
import * as hrmplus from './platforms/hrmplus.js';

const ADAPTERS = {
  neogov: neogov.scrape,
  applitrack: applitrack.scrape,
  fasttrack: fasttrack.scrape,
  hrmplus: hrmplus.scrape,
};

/**
 * @param {string|null} portalsPath
 * @returns {Promise<import('./lib/types.js').Portal[]>}
 */
async function loadPortals(portalsPath) {
  if (!portalsPath) return BUILTIN_PORTALS;
  const raw = await fs.readFile(portalsPath, 'utf8');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error(`--portals file must contain a JSON array; got ${typeof parsed}`);
  }
  for (const p of parsed) {
    if (!p.name || !p.platform || !p.url) {
      throw new Error(`--portals entry missing name/platform/url: ${JSON.stringify(p)}`);
    }
    if (!ADAPTERS[p.platform]) {
      throw new Error(`--portals entry has unknown platform "${p.platform}" (valid: ${Object.keys(ADAPTERS).join(', ')})`);
    }
  }
  return parsed;
}

/**
 * Run items through worker with at most `limit` concurrent invocations.
 * @template T, R
 * @param {T[]} items
 * @param {number} limit
 * @param {(item: T) => Promise<R>} worker
 * @returns {Promise<R[]>}
 */
async function runPool(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function take() {
    while (next < items.length) {
      const i = next; next += 1;
      results[i] = await worker(items[i]);
    }
  }
  const workers = Array.from({ length: Math.min(limit, items.length) }, take);
  await Promise.all(workers);
  return results;
}

/**
 * @param {import('./lib/types.js').Job} job
 * @param {import('./lib/types.js').Config} cfg
 */
function matchesTitleFilters(job, cfg) {
  if (cfg.include && !cfg.include.test(job.title)) return false;
  if (cfg.exclude && cfg.exclude.test(job.title)) return false;
  return true;
}

async function main() {
  let cfg;
  try {
    cfg = parseArgs(process.argv);
  } catch (e) {
    process.stderr.write(`Error: ${e.message}\n\n${HELP_TEXT}`);
    process.exit(2);
  }
  if (cfg._help) {
    process.stdout.write(HELP_TEXT);
    return;
  }

  const outDir = cfg.outDir || defaultOutDir();
  const portals = await loadPortals(cfg.portals);
  const filtered = cfg.platforms
    ? portals.filter(p => cfg.platforms.includes(p.platform))
    : portals;

  if (filtered.length === 0) {
    process.stderr.write('No portals to scrape (check --platforms / --portals).\n');
    process.exit(1);
  }

  process.stdout.write(`Scraping ${filtered.length} portal(s) → ${outDir}\n`);
  const browser = await launchBrowser({ headful: cfg.headful });

  /** @type {import('./lib/types.js').Job[]} */
  const allJobs = [];
  /** @type {import('./lib/types.js').ScrapeError[]} */
  const allErrors = [];

  const byPlatform = new Map();
  for (const p of filtered) {
    if (!byPlatform.has(p.platform)) byPlatform.set(p.platform, []);
    byPlatform.get(p.platform).push(p);
  }

  try {
    for (const [platform, group] of byPlatform) {
      const adapter = ADAPTERS[platform];
      await runPool(group, cfg.concurrency, async (portal) => {
        const start = Date.now();
        process.stdout.write(`  [${platform}] ${portal.name} …\n`);
        try {
          const { jobs, errors } = await adapter(browser, portal, cfg);
          allJobs.push(...jobs);
          allErrors.push(...errors);
          process.stdout.write(`  [${platform}] ${portal.name}: ${jobs.length} jobs, ${errors.length} errors (${Date.now() - start}ms)\n`);
        } catch (e) {
          allErrors.push({
            portal: portal.name,
            platform,
            message: `uncaught adapter error: ${e.message}`,
            url: portal.url,
            stack: e.stack || '',
          });
          process.stdout.write(`  [${platform}] ${portal.name}: CRASHED — ${e.message}\n`);
        }
      });
    }
  } finally {
    await browser.close();
  }

  const keptJobs = allJobs.filter(j => matchesTitleFilters(j, cfg));
  const droppedByFilter = allJobs.length - keptJobs.length;

  await writeResults(outDir, { jobs: keptJobs, errors: allErrors, minSalary: cfg.minSalary });

  process.stdout.write(
    `\nDone. ${keptJobs.length} jobs written${droppedByFilter ? ` (${droppedByFilter} filtered out by --include/--exclude)` : ''}, ${allErrors.length} errors. See ${outDir}/\n`
  );
}

await main();
```

- [ ] **Step 2: Smoke test — help flag**

Run: `bun run src/index.js --help`
Expected: HELP_TEXT printed, exit 0.

- [ ] **Step 3: Smoke test — bad flag**

Run: `bun run src/index.js --bogus`
Expected: `Error: Unknown flag: --bogus` to stderr, exit 2.

- [ ] **Step 4: Smoke test — tests still pass**

Run: `bun test`
Expected: 33 pass, 0 fail.

- [ ] **Step 5: Commit**

```bash
git add src/index.js
git commit -m "orchestrator: argv → portals → adapters → output"
```

---

## Task 2: README

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Replace with user-facing doc**

Content:

```markdown
# jobsearch — public-sector job scraper (Pierce/S.King County, WA)

Scrapes job portals for NeoGov, AppliTrack, FastTrack, and HRMplus platforms.
Writes structured JSON + markdown output filtered by salary threshold.

## Install

```bash
bun install
bun playwright install chromium
```

## Quickstart

```bash
bun run scrape
```

Writes to `research/<YYYY-MM-DD>-scrape/scraped/`:
- `jobs.json` — every job, full shape
- `jobs.md` — human-readable all-jobs listing
- `filtered.md` — jobs ≥ `--min-salary` + jobs with unknown salary
- `errors.json` — per-portal errors
- `summary.md` — per-portal count table

## Flags

```
--out-dir <path>        default: research/<YYYY-MM-DD>-scrape/scraped
--min-salary <n>        default: 100000 (applied by filtered.md)
--include <regex>       case-insensitive title filter (keep matching)
--exclude <regex>       case-insensitive title filter (drop matching)
--portals <file>        path to JSON portal list (default: built-in)
--platforms <list>      comma-separated: neogov,applitrack,fasttrack,hrmplus
--concurrency <n>       per-platform concurrent scrapes, default: 3
--headful               launch browser with UI (debug)
--timeout <ms>          per-navigation default: 30000
-h, --help              show this help
```

## Examples

```bash
# Only admin/executive titles, higher threshold
bun run scrape --include "(administrat|coordinator|executive assistant|director)" --min-salary 120000

# Single platform while debugging
bun run scrape --platforms neogov --concurrency 1 --headful

# Custom region via JSON file
bun run scrape --portals ./my-region.json
```

## Extending to a new region

Create a JSON file like:

```json
[
  { "name": "City of Example",  "platform": "neogov",     "url": "https://www.governmentjobs.com/careers/example" },
  { "name": "Example SD",       "platform": "applitrack", "url": "https://www.applitrack.com/exampledistrict/onlineapp" }
]
```

Each entry needs `name`, `platform` (one of: neogov, applitrack, fasttrack, hrmplus), and `url`. Pass via `--portals path.json`.

## Architecture

- `src/config.js` — argv parser
- `src/portals.js` — built-in portal registry
- `src/lib/types.js` — JSDoc typedefs
- `src/lib/browser.js` — Playwright wrapper (`launchBrowser`, `withContext`)
- `src/lib/salary.js` — `parseSalary(text) → SalaryRange` with period detection + annualization
- `src/lib/output.js` — output formatters + `writeResults(outDir, ...)`
- `src/platforms/{neogov,applitrack,fasttrack,hrmplus}.js` — per-platform adapters; each exports `scrape(browser, portal, config) → { jobs, errors }`
- `src/index.js` — orchestrator

## Testing

```bash
bun test                 # pure-function unit tests (salary + output)
```

Adapters have no unit tests — they run against real Playwright instances only.
```

- [ ] **Step 2: Commit**

```bash
git add README.md
git commit -m "docs: user-facing README for the scraper"
```

---

## Task 3: Delete legacy files

**Files:**
- Delete: `scrape-all-portals.js`, `scrape-applitrack.js`, `scrape-applitrack-v3.js`, `scrape-fasttrack.js`

- [ ] **Step 1: Verify none of the remaining files import them**

Run: `grep -rn "scrape-" src/ test/ 2>/dev/null | grep -v ABOUTME`
Expected: no matches.

- [ ] **Step 2: Delete them**

```bash
git rm scrape-all-portals.js scrape-applitrack.js scrape-applitrack-v3.js scrape-fasttrack.js
```

- [ ] **Step 3: Tests still pass**

Run: `bun test`
Expected: 33 pass, 0 fail.

- [ ] **Step 4: Commit**

```bash
git commit -m "cleanup: remove legacy per-platform scripts (superseded by src/)"
```
