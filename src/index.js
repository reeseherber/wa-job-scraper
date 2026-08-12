#!/usr/bin/env bun
// ABOUTME: Orchestrator — parses argv, runs platform adapters, writes results.
// ABOUTME: Single executable entry point; errors from adapters become data, not crashes.

import { promises as fs } from 'fs';
import { parseArgs, defaultOutDir, HELP_TEXT } from './config.js';
import { PORTALS as BUILTIN_PORTALS } from './portals.js';
import { launchBrowser } from './lib/browser.js';
import { writeResults } from './lib/output.js';
import * as neogov from './platforms/neogov.js';
import * as applitrack from './platforms/applitrack.js';
import * as fasttrack from './platforms/fasttrack.js';
import * as hrmplus from './platforms/hrmplus.js';
import * as workday from './platforms/workday.js';
import * as greenhouse from './platforms/greenhouse.js';

const ADAPTERS = {
  neogov: neogov.scrape,
  applitrack: applitrack.scrape,
  fasttrack: fasttrack.scrape,
  hrmplus: hrmplus.scrape,
  workday: workday.scrape,
  greenhouse: greenhouse.scrape,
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
  let portals;
  try {
    portals = await loadPortals(cfg.portals);
  } catch (e) {
    process.stderr.write(`Error loading portals: ${e.message}\n`);
    process.exit(2);
  }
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
