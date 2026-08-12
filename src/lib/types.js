// ABOUTME: JSDoc typedefs shared across the scraper.
// ABOUTME: Defines Portal, SalaryRange, Job, ScrapeError, Config.

/**
 * @typedef {'neogov'|'applitrack'|'fasttrack'|'hrmplus'|'workday'|'greenhouse'} Platform
 */

/**
 * @typedef {Object} Portal
 * @property {string} name              Human-readable portal name.
 * @property {Platform} platform        Which adapter handles this portal.
 * @property {string} url               Primary portal URL.
 * @property {string} [altUrl]          Optional fallback URL if primary fails.
 * @property {Object} [options]         Platform-specific knobs (e.g. categories).
 */

/**
 * @typedef {'hour'|'year'|'month'|'unknown'} SalaryPeriod
 */

/**
 * @typedef {Object} SalaryRange
 * @property {number|null} min          In dollars, at the stated period.
 * @property {number|null} max          In dollars, at the stated period.
 * @property {SalaryPeriod} period
 * @property {number|null} annualized   min converted to annual for filtering.
 * @property {string} raw               Original captured text.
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
 * @property {Platform} platform
 * @property {string} portal            Portal name (matches Portal.name).
 * @property {boolean} [partial]        true if detail fetch failed.
 */

/**
 * @typedef {Object} ScrapeError
 * @property {string} portal
 * @property {Platform} platform
 * @property {string} message
 * @property {string} url
 * @property {string} stack
 */

/**
 * @typedef {Object} Config
 * @property {string|null} outDir
 * @property {number} minSalary
 * @property {RegExp|null} include
 * @property {RegExp|null} exclude
 * @property {string|null} portals      Path to portal override JSON.
 * @property {string[]|null} platforms  Subset of platforms, null = all.
 * @property {number} concurrency
 * @property {boolean} headful
 * @property {number} timeout
 */

export {};
