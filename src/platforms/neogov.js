// ABOUTME: NeoGov platform adapter (governmentjobs.com + schooljobs.com).
// ABOUTME: Scrapes listing + detail (newprint) pages; emits structured Job records.

import { withContext } from '../lib/browser.js';
import { parseSalary } from '../lib/salary.js';

const NEWPRINT_RE = /\/jobs\/(\d+)(?:\/[^?#]*)?/;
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

async function extractDetail(page) {
  return page.evaluate(({ closingPattern }) => {
    const body = document.body.innerText;
    const closingMatch = body.match(new RegExp(closingPattern, 'i'));
    return {
      body: body.substring(0, 8000).trim(),
      closingDate: closingMatch ? closingMatch[1] : null,
    };
  }, { closingPattern: CLOSING_RE.source });
}

/**
 * @param {import('playwright').Browser} browser
 * @param {import('../lib/types.js').Portal} portal
 * @param {import('../lib/types.js').Config} config
 * @returns {Promise<{ jobs: import('../lib/types.js').Job[], errors: import('../lib/types.js').ScrapeError[] }>}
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
        const printUrl = item.href.replace(NEWPRINT_RE, '/jobs/newprint/$1');
        try {
          await page.goto(printUrl, { waitUntil: 'networkidle', timeout: config.timeout });
          const detail = await extractDetail(page);
          jobs.push({
            title: item.title,
            employer: portal.name,
            url: item.href,
            salary: parseSalary(detail.body || item.rowText),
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
