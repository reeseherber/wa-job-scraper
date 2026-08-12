# Job Scraper Cleanup & Parameterization — Design

**Date:** 2026-04-17
**Status:** approved for implementation

## Context

The project started as a one-off scrape for a specific $100k+ government-jobs search in Pierce County and South King County, WA (see `research/2026-04-08-pierce-sking-govt-jobs-100k/`). Four scraper scripts were written iteratively and the research succeeded. The code has:

- No version control
- Three files with duplicated AppliTrack logic (slightly different each time)
- Temporal naming (`scrape-applitrack-v3.js`)
- Missing ABOUTME headers on three of four files
- Salary captured as a raw string, so the `$100k+` filter ran in human eyes, not in code
- Hard-coded output path tied to one research session
- Unbounded parallelism against a single vendor (15 concurrent NeoGov scrapes)
- `waitForTimeout` instead of event-based waits
- Error states serialized as fake "listings" that pollute the output

Goal: clean up into a parameterized tool so the same machinery can drive the next search (different geography, different role, different salary threshold) without editing source.

## Scope

**In scope**
- Consolidate four scraper files into a per-platform adapter structure
- Implement `parseSalary(text) → SalaryRange` with tests
- CLI parameters for geography/role/salary/output
- Separate structured JSON output from human markdown
- Separate error stream from results
- README, package.json scripts, ABOUTME headers, git history
- Preserve `research/` directory as-is

**Out of scope**
- Adding new portals or platforms beyond what existing scripts cover
- Re-running the scrape (that comes after this cleanup)
- Changing any research output under `research/`

## Layout

```
jobsearch/
├── .gitignore .nvmrc README.md package.json bun.lock
├── docs/superpowers/specs/                 # design docs (this file)
├── src/
│   ├── index.js                            # CLI entry
│   ├── config.js                           # argv parsing
│   ├── portals.js                          # built-in portal definitions
│   ├── platforms/
│   │   ├── neogov.js                       # governmentjobs.com + schooljobs.com
│   │   ├── applitrack.js                   # descended from v3
│   │   ├── fasttrack.js                    # WRDC / frame-based
│   │   └── hrmplus.js
│   └── lib/
│       ├── browser.js                      # launch + context helpers
│       ├── salary.js                       # parseSalary + helpers
│       ├── output.js                       # json + markdown + filtered writers
│       └── types.js                        # JSDoc typedefs
├── test/
│   └── salary.test.js                      # parseSalary fixture table
└── research/                               # frozen, preserved
```

## Data shapes (JSDoc)

```js
/**
 * @typedef {Object} Portal
 * @property {string} name
 * @property {'neogov'|'applitrack'|'fasttrack'|'hrmplus'} platform
 * @property {string} url
 * @property {string} [altUrl]
 * @property {Object} [options]     // platform-specific knobs
 */

/**
 * @typedef {Object} SalaryRange
 * @property {number|null} min       // dollars (annual if period is year)
 * @property {number|null} max
 * @property {'hour'|'year'|'month'|'unknown'} period
 * @property {number|null} annualized  // min annualized to year for filtering
 * @property {string} raw            // original captured text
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
 * @property {'neogov'|'applitrack'|'fasttrack'|'hrmplus'} platform
 * @property {string} portal
 * @property {boolean} [partial]    // true if detail fetch failed; title/url still populated
 */

/**
 * @typedef {Object} ScrapeError
 * @property {string} portal
 * @property {string} platform
 * @property {string} message
 * @property {string} url
 * @property {string} stack
 */
```

## CLI surface

```
bun run scrape [flags]
  --out-dir <path>         default: research/<YYYY-MM-DD>-scrape/scraped
  --min-salary <n>         default: 100000 (used by filtered.md)
  --include <regex>        optional title filter (case-insensitive)
  --exclude <regex>        optional title filter (case-insensitive)
  --portals <file>         path to JSON portal list (default: built-in)
  --platforms <list>       comma-separated: neogov,applitrack,fasttrack,hrmplus
  --concurrency <n>        per-platform, default: 3
  --headful                launch browser with UI (debug)
  --timeout <ms>           per-navigation default: 30000
```

Examples:
```
bun run scrape                                              # full default
bun run scrape --min-salary 80000                           # lower threshold
bun run scrape --platforms neogov --include director        # narrow
bun run scrape --portals ./my-portals.json                  # custom list
```

## parseSalary contract

```js
parseSalary(text: string) → SalaryRange
```

Handles:
- `$100,000 - $150,000` / `$100,000–$150,000` / `$100,000 to $150,000`
- `$100K - $150K` (capital or lower K)
- `$50/hr`, `$50 per hour`, `$50 hourly`
- `$100,000 annually`, `$100,000/year`, `$100,000 per year`
- Single value: `$100,000` (min=max)
- Missing / unparseable: `Not listed`, `DOE`, `Negotiable` → `{min:null, max:null, period:'unknown', annualized:null, raw: text}`
- Hourly → annual via ×2080 (standard US FTE)
- Monthly → annual via ×12

Tests via fixture table covering: each unit, unicode dashes, whitespace variants, `K` notation, bare number, empty string, absent dollar sign. Edge cases explicitly expressed in `test/salary.test.js`.

## Platform adapter interface

```js
/**
 * @param {import('playwright').Browser} browser
 * @param {Portal} portal
 * @param {Config} config
 * @returns {Promise<{ jobs: Job[], errors: ScrapeError[] }>}
 */
async function scrape(browser, portal, config) { /* ... */ }
```

Each adapter is self-contained: knows its own selectors, its own fallback strategies, its own dedup. Orchestrator never reaches into adapter internals.

## Output writers

Per run, write to `--out-dir`:
- `jobs.json` — full `Job[]` with structured salary
- `jobs.md` — human markdown in the current format
- `filtered.md` — jobs where `salary.annualized >= --min-salary` (plus those with `annualized === null`, flagged as "salary unknown — check manually")
- `errors.json` — `ScrapeError[]` separated from results
- `summary.md` — per-portal counts: scraped, with salary, meeting threshold, errors

## Orchestrator flow

1. Parse argv → `Config`
2. Load portal list (built-in or `--portals` file)
3. Filter portals by `--platforms`
4. Launch one shared `browser` instance
5. Group portals by platform → run each group with `--concurrency` limit, adapters in parallel within the group
6. Flatten results, split into `jobs` and `errors`
7. Apply `--include` / `--exclude` filters
8. Write all output files
9. Print summary to stdout
10. Exit 0 if any jobs found, 1 otherwise

## Error handling

- Per-portal failure: captured as `ScrapeError`, does not crash the run
- Per-job-detail failure: captured in portal-scoped errors, the listing-level data (title/url) still goes into `jobs.json` with `description` blank and a `partial: true` flag
- Browser launch failure: hard fail with exit code 2
- Unparseable argv: hard fail with exit code 2 and usage help

## Testing

- `test/salary.test.js`: exhaustive fixture table for `parseSalary`, run via `bun test`
- No unit tests for adapters. They're I/O over third-party HTML; E2E manually via `bun run scrape --platforms neogov --concurrency 1` with 1-portal override.
- CI not set up (not requested).

## Implementation rounds

Round 0 (already done): git init, .gitignore, baseline commit.

Round 1 — Foundation (1 isolated-implementer, worktree):
- `src/lib/types.js` (JSDoc only)
- `src/lib/salary.js` + `test/salary.test.js` (TDD)
- `src/lib/browser.js`
- `src/lib/output.js` + `test/output.test.js` (formatters are deterministic, cover `filtered.md` threshold logic and JSON shape)
- `src/config.js`
- `src/portals.js` (migrate portal defs from existing scripts)
- `package.json` scripts, type: module
- `README.md` stub

Round 2 — Platform adapters (4 isolated-implementers, parallel worktrees):
- `src/platforms/neogov.js` — port NeoGov + SchoolJobs logic from `scrape-all-portals.js`
- `src/platforms/applitrack.js` — port from `scrape-applitrack-v3.js` (the mature version)
- `src/platforms/fasttrack.js` — port from `scrape-fasttrack.js`
- `src/platforms/hrmplus.js` — port from `scrape-fasttrack.js`

Round 3 — Orchestrator & docs (1 implementer):
- `src/index.js` wires everything together
- README fleshed out
- Delete `scrape-all-portals.js`, `scrape-applitrack.js`, `scrape-applitrack-v3.js`, `scrape-fasttrack.js`

Round 4 — Review (1 reviewer):
- Validate against cleanup review findings
- Run `bun test`
- Spot-check one portal E2E

## Agent instructions (every round)

Every implementer agent prompt must include:

- **ABOUTME mandatory**: every new `.js` file starts with a 2-line `// ABOUTME: …` header describing what the file does. Existing codebase violates this rule in 3 of 4 files; the rebuild must not repeat the violation.
- **No temporal comments**: do NOT write comments that reference history (`// ported from v3`, `// migrated from scrape-applitrack.js`, `// recently refactored`). Code should read as if written fresh — no references to what used to be.
- **No "NewX / EnhancedX" names**: don't name anything with temporal or implementation-detail suffixes.
- **Match the platform adapter interface exactly**: `async function scrape(browser, portal, config) → { jobs, errors }`. No adapter-specific exports leak beyond this.
- **Use event-based waits, not `waitForTimeout`**: `page.waitForSelector`, `page.waitForLoadState('networkidle')`, or explicit state checks. `waitForTimeout` is forbidden except as a last-resort after a specific event (and must be commented with why).
- **Error handling**: per-portal failures go to `errors`, NOT into `jobs` as fake `title:"ERROR"` listings. That pattern was a review finding; do not re-introduce it.

## Non-goals / explicit YAGNI

- No retry-with-backoff framework. If a portal fails, it fails; re-run if needed.
- No portal health dashboard. Summary markdown is enough.
- No database. Flat files.
- No web UI.
- No scheduled runs.
- No TypeScript. JSDoc is sufficient.
