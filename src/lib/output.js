// ABOUTME: Output writers — jobs.json, jobs.md, filtered.md, errors.json, summary.md.
// ABOUTME: Pure formatters + one writeResults side-effect function.

import { promises as fs } from 'fs';
import path from 'path';

/**
 * @param {import('./types.js').Job} job
 * @param {number} minSalary
 * @returns {boolean|null} true = meets, false = below, null = unknown
 */
export function meetsThreshold(job, minSalary) {
  if (job.salary == null) return null;
  if (job.salary.annualized === null) return null;
  return job.salary.annualized >= minSalary;
}

/**
 * @param {import('./types.js').Job[]} jobs
 * @param {number} minSalary
 */
export function filterJobs(jobs, minSalary) {
  const meeting = [];
  const unknown = [];
  for (const job of jobs) {
    const status = meetsThreshold(job, minSalary);
    if (status === true) meeting.push(job);
    else if (status === null) unknown.push(job);
  }
  return { meeting, unknown };
}

const PERIOD_SUFFIX = { hour: '/hr', month: '/mo', year: '/yr', unknown: '' };

/**
 * @param {import('./types.js').SalaryRange} salary
 */
function formatSalaryDisplay(salary) {
  if (salary.min === null) {
    const raw = (salary.raw || '').trim();
    if (!raw) return 'Not listed';
    if (raw.length > 100) return 'Not parsed';
    return raw;
  }
  const suffix = PERIOD_SUFFIX[salary.period] || '';
  const range = salary.min === salary.max
    ? `$${salary.min.toLocaleString()}${suffix}`
    : `$${salary.min.toLocaleString()} - $${salary.max.toLocaleString()}${suffix}`;
  if (salary.annualized !== null && salary.period !== 'year') {
    return `${range} (annualized: $${salary.annualized.toLocaleString()}/year)`;
  }
  return range;
}

/**
 * @param {import('./types.js').Job} job
 */
export function formatJobMarkdown(job) {
  const salaryLine = `SALARY: ${formatSalaryDisplay(job.salary)}`;

  const lines = [
    '---',
    `TITLE: ${job.title}`,
    `EMPLOYER: ${job.employer}`,
    `PLATFORM: ${job.platform}`,
    salaryLine,
    `CLOSING: ${job.closingDate || 'Not listed'}`,
    `LOCATION: ${job.location || 'N/A'}`,
    `POSTED: ${job.datePosted || 'N/A'}`,
    `URL: ${job.url}`,
  ];
  if (job.partial) lines.push('PARTIAL: detail fetch failed');
  lines.push('DESCRIPTION:', job.description, '');
  return lines.join('\n');
}

/**
 * @param {import('./types.js').Job[]} jobs
 */
export function formatJobsMarkdown(jobs) {
  return jobs.map(formatJobMarkdown).join('\n');
}

/**
 * @param {import('./types.js').Job[]} jobs
 * @param {number} minSalary
 */
export function formatFilteredMarkdown(jobs, minSalary) {
  const { meeting, unknown } = filterJobs(jobs, minSalary);
  const header = `# Jobs meeting salary threshold: \u2265 $${minSalary.toLocaleString()}/yr\n\n` +
    `${meeting.length} jobs meet the threshold. ${unknown.length} have no listed salary \u2014 check manually.\n`;
  const parts = [header];
  if (meeting.length > 0) {
    parts.push('## Meeting threshold\n');
    parts.push(formatJobsMarkdown(meeting));
  }
  if (unknown.length > 0) {
    parts.push('\n## Salary unknown \u2014 check manually\n');
    parts.push(formatJobsMarkdown(unknown));
  }
  return parts.join('\n');
}

/**
 * @param {import('./types.js').Job[]} jobs
 * @param {import('./types.js').ScrapeError[]} errors
 * @param {number} minSalary
 */
export function formatSummary(jobs, errors, minSalary) {
  const byPortal = new Map();
  for (const job of jobs) {
    const entry = byPortal.get(job.portal) || { count: 0, withSalary: 0, meetingThreshold: 0 };
    entry.count += 1;
    if (job.salary.annualized !== null) {
      entry.withSalary += 1;
      if (job.salary.annualized >= minSalary) entry.meetingThreshold += 1;
    }
    byPortal.set(job.portal, entry);
  }
  const errorsByPortal = new Map();
  for (const err of errors) {
    errorsByPortal.set(err.portal, (errorsByPortal.get(err.portal) || 0) + 1);
  }
  const portals = new Set([...byPortal.keys(), ...errorsByPortal.keys()]);
  const thresholdHeader = `\u2265 $${Math.floor(minSalary / 1000)}k`;

  const lines = [
    '# Scrape summary',
    '',
    `| Portal | Jobs | With salary | ${thresholdHeader} | Errors |`,
    '|---|---|---|---|---|',
  ];
  for (const p of [...portals].sort()) {
    const e = byPortal.get(p) || { count: 0, withSalary: 0, meetingThreshold: 0 };
    const errCount = errorsByPortal.get(p) || 0;
    lines.push(`| ${p} | ${e.count} | ${e.withSalary} | ${e.meetingThreshold} | ${errCount} |`);
  }
  return lines.join('\n');
}

/**
 * @param {string} outDir
 * @param {{ jobs: import('./types.js').Job[], errors: import('./types.js').ScrapeError[], minSalary: number }} payload
 */
export async function writeResults(outDir, { jobs, errors, minSalary }) {
  await fs.mkdir(outDir, { recursive: true });
  await Promise.all([
    fs.writeFile(path.join(outDir, 'jobs.json'), JSON.stringify(jobs, null, 2)),
    fs.writeFile(path.join(outDir, 'jobs.md'), formatJobsMarkdown(jobs)),
    fs.writeFile(path.join(outDir, 'filtered.md'), formatFilteredMarkdown(jobs, minSalary)),
    fs.writeFile(path.join(outDir, 'errors.json'), JSON.stringify(errors, null, 2)),
    fs.writeFile(path.join(outDir, 'summary.md'), formatSummary(jobs, errors, minSalary)),
  ]);
}
