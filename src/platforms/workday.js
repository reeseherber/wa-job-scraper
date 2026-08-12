// ABOUTME: Workday platform adapter — hits the public JSON API (no browser needed).
// ABOUTME: Parses tenant + site from the portal URL; filters listings to WA/remote locations.

import { parseSalary } from '../lib/salary.js';
import { matchesWaOrRemote, isLocationAggregator } from '../lib/location.js';

const PAGE_SIZE = 20;
const MAX_LISTING_PAGES = 50;
const MAX_DETAIL_FETCHES = 300;

function parseWorkdayUrl(url) {
  const m = url.match(/^https:\/\/([^.]+)\.([^.]+)\.myworkdayjobs\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?([^/?#]+)/);
  if (!m) throw new Error(`Not a Workday URL: ${url}`);
  return { tenant: m[1], region: m[2], site: m[3] };
}

async function fetchJson(url, body, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const opts = { method: body ? 'POST' : 'GET', headers: { Accept: 'application/json' }, signal: ctrl.signal };
    if (body) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(url, opts);
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function stripHtml(html) {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * @param {import('playwright').Browser} _browser unused; Workday is pure JSON.
 * @param {import('../lib/types.js').Portal} portal
 * @param {import('../lib/types.js').Config} config
 * @returns {Promise<{ jobs: import('../lib/types.js').Job[], errors: import('../lib/types.js').ScrapeError[] }>}
 */
export async function scrape(_browser, portal, config) {
  /** @type {import('../lib/types.js').Job[]} */
  const jobs = [];
  /** @type {import('../lib/types.js').ScrapeError[]} */
  const errors = [];
  const timeout = config.timeout || 30000;

  let tenant, region, site;
  try {
    ({ tenant, region, site } = parseWorkdayUrl(portal.url));
  } catch (e) {
    errors.push({ portal: portal.name, platform: portal.platform, message: e.message, url: portal.url, stack: '' });
    return { jobs, errors };
  }
  const apiBase = `https://${tenant}.${region}.myworkdayjobs.com/wday/cxs/${tenant}/${site}`;

  const candidates = [];
  try {
    for (let page = 0; page < MAX_LISTING_PAGES; page += 1) {
      const listing = await fetchJson(
        `${apiBase}/jobs`,
        { appliedFacets: {}, limit: PAGE_SIZE, offset: page * PAGE_SIZE, searchText: '' },
        timeout,
      );
      const postings = listing.jobPostings || [];
      for (const p of postings) {
        const locationsText = p.locationsText || '';
        if (isLocationAggregator(locationsText)) {
          candidates.push({ posting: p, aggregator: true });
        } else if (matchesWaOrRemote(locationsText)) {
          candidates.push({ posting: p, aggregator: false });
        }
      }
      if (postings.length < PAGE_SIZE) break;
      if (candidates.length >= MAX_DETAIL_FETCHES) break;
    }
  } catch (e) {
    errors.push({
      portal: portal.name,
      platform: portal.platform,
      message: `listings: ${e.message}`,
      url: portal.url,
      stack: e.stack || '',
    });
    return { jobs, errors };
  }

  for (const { posting: p, aggregator } of candidates.slice(0, MAX_DETAIL_FETCHES)) {
    const detailUrl = `${apiBase}${p.externalPath}`;
    try {
      const d = await fetchJson(detailUrl, null, timeout);
      const info = d.jobPostingInfo || {};
      if (aggregator) {
        const locations = [info.location, ...(info.additionalLocations || [])];
        if (!locations.some(matchesWaOrRemote)) continue;
      }
      const fullText = stripHtml(info.jobDescription || '');
      const salary = parseSalary(fullText);
      const description = fullText.substring(0, 10000);
      const publicUrl = info.externalUrl || `https://${tenant}.${region}.myworkdayjobs.com/${site}${p.externalPath}`;
      jobs.push({
        title: p.title || info.title || 'Untitled',
        employer: portal.name,
        url: publicUrl,
        salary,
        closingDate: info.endDate || null,
        location: info.location || p.locationsText || null,
        datePosted: info.startDate || null,
        description,
        platform: portal.platform,
        portal: portal.name,
      });
    } catch (e) {
      if (aggregator) continue; // location unconfirmed — skip rather than emit a partial job
      jobs.push({
        title: p.title,
        employer: portal.name,
        url: detailUrl,
        salary: parseSalary(''),
        closingDate: null,
        location: p.locationsText || null,
        datePosted: null,
        description: '',
        platform: portal.platform,
        portal: portal.name,
        partial: true,
      });
    }
  }

  return { jobs, errors };
}
