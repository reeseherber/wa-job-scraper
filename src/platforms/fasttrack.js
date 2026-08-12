// ABOUTME: FastTrack / WRDC frameset platform adapter.
// ABOUTME: Navigates the UserInfo frame to reveal listings, reads the Data frame.

import { withContext } from '../lib/browser.js';
import { parseSalary } from '../lib/salary.js';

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

/** @param {import('playwright').Browser} browser
 *  @param {import('../lib/types.js').Portal} portal
 *  @param {import('../lib/types.js').Config} config */
export async function scrape(browser, portal, config) {
  /** @type {import('../lib/types.js').Job[]} */
  const jobs = [];
  /** @type {import('../lib/types.js').ScrapeError[]} */
  const errors = [];

  await withContext(browser, async (context) => {
    const page = await context.newPage();
    try {
      await page.goto(portal.url, { waitUntil: 'load', timeout: config.timeout });
      await page.waitForFunction(
        () => document.querySelector('frame[name="UserInfo"]'),
        { timeout: 10000 }
      );

      const userFrame = page.frame('UserInfo');
      if (!userFrame) {
        errors.push({
          portal: portal.name,
          platform: portal.platform,
          message: `UserInfo frame not found; frames: ${page.frames().map(f => f.name()).join(',')}`,
          url: portal.url,
          stack: '',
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
          portal: portal.name,
          platform: portal.platform,
          message: 'Data frame not found after click',
          url: portal.url,
          stack: '',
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
