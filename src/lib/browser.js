// ABOUTME: Playwright browser + context lifecycle helpers.
// ABOUTME: Centralizes launch args used by all platform adapters.

import { chromium } from 'playwright';

/**
 * @param {{ headful?: boolean }} [opts]
 */
export async function launchBrowser({ headful = false } = {}) {
  return chromium.launch({
    headless: !headful,
    args: headful ? [] : ['--headless=new', '--no-sandbox', '--disable-gpu'],
  });
}

/**
 * Runs `fn` with a fresh browser context, guaranteeing cleanup.
 * @template T
 * @param {import('playwright').Browser} browser
 * @param {(context: import('playwright').BrowserContext) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withContext(browser, fn) {
  const context = await browser.newContext();
  try {
    return await fn(context);
  } finally {
    await context.close();
  }
}
