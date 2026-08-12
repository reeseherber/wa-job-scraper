// ABOUTME: Greenhouse platform adapter — hits the public boards-api JSON API.
// ABOUTME: Parses board token from URL; filters listings to WA/remote locations.

import { parseSalary } from '../lib/salary.js';
import { matchesWaOrRemote } from '../lib/location.js';

const MAX_DESCRIPTION = 10000;

function parseBoardToken(url) {
  const m = url.match(/^https:\/\/(?:job-)?boards(?:-api)?\.greenhouse\.io\/(?:embed\/job_board\?for=)?([a-z0-9_-]+)/i);
  if (!m) throw new Error(`Not a Greenhouse URL: ${url}`);
  return m[1];
}

async function fetchJson(url, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: ctrl.signal });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function decodeEntities(s) {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&rsquo;/g, '\u2019')
    .replace(/&lsquo;/g, '\u2018')
    .replace(/&rdquo;/g, '\u201D')
    .replace(/&ldquo;/g, '\u201C')
    .replace(/&ndash;/g, '\u2013')
    .replace(/&mdash;/g, '\u2014')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

function stripHtml(html) {
  const decoded = decodeEntities(html);
  return decodeEntities(decoded)
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * @param {import('playwright').Browser} _browser unused; Greenhouse is pure JSON.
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

  let token;
  try {
    token = parseBoardToken(portal.url);
  } catch (e) {
    errors.push({ portal: portal.name, platform: portal.platform, message: e.message, url: portal.url, stack: '' });
    return { jobs, errors };
  }

  let payload;
  try {
    payload = await fetchJson(
      `https://boards-api.greenhouse.io/v1/boards/${token}/jobs?content=true`,
      timeout,
    );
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

  const all = payload.jobs || [];
  for (const j of all) {
    const locationName = j.location?.name || '';
    if (!matchesWaOrRemote(locationName)) continue;

    const fullText = stripHtml(j.content || '');
    const salary = parseSalary(fullText);
    const description = fullText.substring(0, MAX_DESCRIPTION);
    jobs.push({
      title: j.title || 'Untitled',
      employer: portal.name,
      url: j.absolute_url,
      salary,
      closingDate: null,
      location: locationName || null,
      datePosted: j.first_published || j.updated_at || null,
      description,
      platform: portal.platform,
      portal: portal.name,
    });
  }

  return { jobs, errors };
}
