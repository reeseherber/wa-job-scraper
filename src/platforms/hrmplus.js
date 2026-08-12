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
