# jobsearch

## Gotchas

- **Workday public API shape**: `https://{tenant}.{region}.myworkdayjobs.com/wday/cxs/{tenant}/{site}/jobs` — POST with `{"appliedFacets":{},"limit":20,"offset":0,"searchText":""}`. 200+`total` = valid; 422 = wrong tenant/site; 401 = auth-gated (skip). Region values vary wildly (wd1, wd5, wd12, wd108, wd501). The HTML page URL may return 500 while the JSON endpoint works — always probe the JSON endpoint directly, not the HTML page.

- **Workday detail URL has `/job` already in `externalPath`**: do `${apiBase}${p.externalPath}`, NOT `${apiBase}/job${p.externalPath}` — double-prefixing returns 404 on every detail fetch and makes every job land as `partial: true` with no salary.

- **Greenhouse content is HTML-entity-encoded**: `&lt;h2&gt;` etc. Decode entities BEFORE stripping tags. The adapter applies `decodeEntities` then `.replace(/<[^>]+>/g, ' ')`.

- **parseSalary P2 trap**: don't run `detectPeriod` on the whole job body for the P2 fallback. Real bug hit: T-Mobile's "$90,300 - $162,800 Base Pay" range had no nearby period keyword, but "monthly stipend for parking" appeared elsewhere in benefits text — made P2 label it "month" and annualize to $1,083,600. P2 should only use `min>=$10k → year` heuristic. P1 (labeled match) uses period keyword found near the amount via the `LABELED` regex (within 25 chars).

- **NeoGov detail scrape `body.textContent` grabs hidden cookie-consent HTML** (including `$100) U.S. DOLLARS` footer). Use `body.innerText` which respects visibility. Also: `/jobs/newprint/<id>/<slug>` returns an error stub — strip the slug to `/jobs/newprint/<id>` before fetching.

- **Location regex: bare "Washington" matches "Washington, DC"**. Use `WA` (2-letter state) + explicit WA city list (Seattle, Bellevue, Redmond, Tacoma, Kent, Tukwila, etc.). For `Remote`, reject the location if it also contains a non-WA US state name (e.g., "Remote - Illinois" should not match).

- **AppliTrack rate-limits ~3 concurrent requests**. First run works, second run gets timeout-storms. Run with `--concurrency 2 --timeout 60000` when re-scraping shortly after a prior run.

## Conventions

- **All files start with a 2-line `// ABOUTME:` comment** (enforced in reviews). First line = what the file does; second line = nuance / invariant.

- **Adapters export exactly one `scrape(browser, portal, config) → { jobs, errors }`**. Browser is Playwright-typed but unused for JSON-API adapters (Workday, Greenhouse). `errors` collects per-portal failures; per-job failures go into `jobs` with `partial: true`.

- **JSDoc typedefs over TypeScript** — types live in `src/lib/types.js`; no tsconfig / build step. IDE hints come from `@typedef`.

- **ESM throughout** — `"type": "module"` in package.json, all imports/exports use ES syntax.

- **`bun` everywhere, not `npm` / `node`** — `bun install`, `bun test`, `bun src/index.js`.

- **Pure functions in `src/lib/` and `src/score/`, testable via `bun:test`**. API-driven adapters (workday, greenhouse) have fetch-stubbed unit tests in `test/adapters.test.js` (global fetch stubbed at the network boundary; adapter logic runs for real). Browser adapters (neogov, applitrack, fasttrack, hrmplus) have no unit tests; they run against real Playwright only.

## Architecture

- **Platform adapter pattern**: six platform families (neogov, applitrack, fasttrack, hrmplus, workday, greenhouse) each implemented as an adapter with a uniform signature. New platforms drop into `src/platforms/<name>.js`, register in `src/index.js` ADAPTERS map + `src/lib/types.js` Platform union + optionally `src/portals.js` for defaults.

- **Browser-driven vs API-driven adapters**: neogov/applitrack/fasttrack/hrmplus use Playwright (public-sector gov portals don't expose APIs). Workday and Greenhouse hit JSON endpoints directly — no browser, much faster, more reliable.

- **Salary parsing is a single `parseSalary(text) → SalaryRange` pipeline** in `src/lib/salary.js`. Priority layering: P1 = labeled amount+period match (regex catches period keyword within 25 chars); P2 = global `$N` scan + `min>=$10k → year` heuristic. `annualized` is min converted to annual for numeric filtering; `raw` preserves the original text.

- **Scoring is a two-step CLI**: `prep` assembles profile + batch prompts → `aggregate` merges subagent responses. Orchestration happens in a Claude Code session via the `/score-jobs` slash command — haiku subagents run on the user's Claude subscription (not metered API), dispatched in parallel batches of 8.

- **Location filter lives in each API-driven adapter** (not the orchestrator). The adapter queries the full dataset and applies `matchesWaOrRemote(location)` client-side, because Workday/Greenhouse APIs don't support reliable WA-only server-side filtering.

## Debugging

- **When a scrape returns 0 jobs for a previously-working portal**: first check `errors.json` — transient 502/503 is common on Workday, re-run fixes it. If jobs all come back with `partial: true`, check the detail-URL construction (see Workday gotcha above).

- **When salary parsing produces impossible numbers** (e.g., $1M+ annualized on a known $90k job): grep the raw job description for period words near other dollar amounts. P2's global scan is the usual culprit — the fix is to remove `detectPeriod` from the P2 fallback, not to add more keywords.

- **When agent-returned tenant/URL lists are wrong**: always re-probe the JSON API directly before trusting an agent's claim. The Workday tenant-probe agent hallucinated `/careers` site names it had not verified. Pattern: agent returns candidates → orchestrator re-probes → only verified URLs get added to `portals.js`.

- **When adding a new Workday tenant**: use the probe snippet:

  ```bash
  curl -s -X POST -H "Accept: application/json" -H "Content-Type: application/json" \
    -d '{"appliedFacets":{},"limit":1,"offset":0,"searchText":""}' \
    "https://{tenant}.{region}.myworkdayjobs.com/wday/cxs/{tenant}/{site}/jobs"
  ```

  200 with `"total":N` = valid; anything else = try a different site name.
