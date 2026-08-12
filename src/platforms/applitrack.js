// ABOUTME: AppliTrack / Frontline Recruitment platform adapter.
// ABOUTME: Tries ?all=1 strategy; falls back to per-category navigation on failure.

import { withContext } from '../lib/browser.js';
import { parseSalary } from '../lib/salary.js';

function partialJob(portal, title, jobId, url, salaryRaw = '') {
  return {
    title,
    employer: portal.name,
    url,
    jobId,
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

async function extractJobsFromPage(page) {
  return page.evaluate(() => {
    const listings = [];
    const allText = document.body.innerHTML;
    const jobIdMatches = allText.match(/JobID:\s*(\d+)/g) || [];
    const jobIds = [...new Set(jobIdMatches.map(m => m.match(/(\d+)/)[1]))];

    for (const id of jobIds) {
      const descEl = document.getElementById(`DescriptionText${id}_`);
      let title = '';
      let metadata = {};

      const cells = document.querySelectorAll('td');
      for (const cell of cells) {
        if (cell.textContent.includes(`JobID: ${id}`) || cell.textContent.includes(`JobID:${id}`)) {
          const row = cell.closest('tr');
          if (row) {
            const titleCell = row.querySelector('td:first-child');
            if (titleCell) title = titleCell.textContent.trim();
          }
          const parentList = cell.closest('table')?.parentElement;
          if (parentList) {
            const items = parentList.querySelectorAll('li');
            items.forEach(li => {
              const text = li.textContent.trim();
              if (text.startsWith('Position Type:')) metadata.positionType = text.replace('Position Type:', '').trim();
              if (text.startsWith('Date Posted:')) metadata.datePosted = text.replace('Date Posted:', '').trim();
              if (text.startsWith('Location:')) metadata.location = text.replace('Location:', '').trim();
              if (text.startsWith('Closing Date:')) metadata.closingDate = text.replace('Closing Date:', '').trim();
              if (text.startsWith('Date Available:')) metadata.dateAvailable = text.replace('Date Available:', '').trim();
            });
          }
          break;
        }
      }

      let inlineDesc = '';
      if (descEl) inlineDesc = descEl.textContent.trim();

      listings.push({
        jobId: id,
        title: title || `Unknown (JobID ${id})`,
        ...metadata,
        inlineDesc,
      });
    }
    return listings;
  });
}

async function extractCategories(page) {
  return page.evaluate(() => {
    const cats = [];
    const links = document.querySelectorAll('a[href*="Category="]');
    links.forEach(a => {
      const text = a.textContent.trim();
      const href = a.href;
      const match = text.match(/^(.+?)\s*\((\d+)\)$/);
      if (match) {
        cats.push({ name: match[1].trim(), count: parseInt(match[2]), href });
      }
    });
    return cats;
  });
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
      // Strategy 1: ?all=1
      const allJobsUrl = `${portal.url}/default.aspx?all=1`;
      await page.goto(allJobsUrl, { waitUntil: 'networkidle', timeout: config.timeout });
      await page.waitForSelector('body, [class*="JobList"]', { timeout: 10000 }).catch(() => {});

      const pageText = await page.evaluate(() => document.body.textContent);
      const isServerError = /Server Error|Runtime Error/.test(pageText);

      let rawJobs = isServerError ? [] : await extractJobsFromPage(page);

      // Strategy 2: per-category fallback
      if (rawJobs.length === 0) {
        const homeUrl = `${portal.url}/default.aspx`;
        await page.goto(homeUrl, { waitUntil: 'networkidle', timeout: config.timeout });
        const categories = await extractCategories(page);

        for (const cat of categories) {
          try {
            await page.goto(cat.href, { waitUntil: 'networkidle', timeout: config.timeout });
            // AppliTrack re-renders job rows into the same DOM after navigation completes;
            // networkidle alone isn't always enough for the JS to finish populating the list.
            await page.waitForTimeout(1500);
            const catJobs = await extractJobsFromPage(page);
            catJobs.forEach(j => { if (!j.positionType) j.positionType = cat.name; });
            rawJobs.push(...catJobs);
          } catch (e) {
            errors.push({
              portal: portal.name,
              platform: portal.platform,
              message: `category '${cat.name}': ${e.message}`,
              url: cat.href,
              stack: e.stack || '',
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
              return main.innerText.substring(0, 10000).trim();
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
