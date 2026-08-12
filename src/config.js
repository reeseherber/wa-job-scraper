// ABOUTME: Parse process.argv into a Config object for the scraper.
// ABOUTME: Unknown flags throw; --help returns sentinel object with HELP_TEXT.

export const HELP_TEXT = `Usage: bun run scrape [flags]

  --out-dir <path>        default: research/<YYYY-MM-DD>-scrape/scraped
  --min-salary <n>        default: 100000 (applied by filtered.md)
  --include <regex>       optional case-insensitive title filter
  --exclude <regex>       optional case-insensitive title filter
  --portals <file>        path to JSON portal list (default: built-in)
  --platforms <list>      comma-separated: neogov,applitrack,fasttrack,hrmplus,workday,greenhouse
  --concurrency <n>       per-platform concurrent scrapes, default: 3
  --headful               launch browser with UI (debug)
  --timeout <ms>          per-navigation default: 30000
  -h, --help              show this help
`;

/**
 * @param {string[]} argv full process.argv
 * @returns {import('./lib/types.js').Config & { _help?: boolean }}
 */
export function parseArgs(argv) {
  const out = {
    outDir: null,
    minSalary: 100000,
    include: null,
    exclude: null,
    portals: null,
    platforms: null,
    concurrency: 3,
    headful: false,
    timeout: 30000,
  };

  const tokens = argv.slice(2);
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    const next = tokens[i + 1];
    switch (t) {
      case '--out-dir':
        if (next == null) throw new Error('--out-dir requires a value');
        out.outDir = next; i += 1; break;
      case '--min-salary':
        if (next == null) throw new Error('--min-salary requires a value');
        out.minSalary = parseInt(next, 10); i += 1; break;
      case '--include':
        if (next == null) throw new Error('--include requires a value');
        try { out.include = new RegExp(next, 'i'); }
        catch (e) { throw new Error(`--include: invalid regex "${next}" \u2014 ${e.message}`); }
        i += 1; break;
      case '--exclude':
        if (next == null) throw new Error('--exclude requires a value');
        try { out.exclude = new RegExp(next, 'i'); }
        catch (e) { throw new Error(`--exclude: invalid regex "${next}" \u2014 ${e.message}`); }
        i += 1; break;
      case '--portals':
        if (next == null) throw new Error('--portals requires a value');
        out.portals = next; i += 1; break;
      case '--platforms':
        if (next == null) throw new Error('--platforms requires a value');
        out.platforms = next.split(',').map(s => s.trim()); i += 1; break;
      case '--concurrency':
        if (next == null) throw new Error('--concurrency requires a value');
        out.concurrency = parseInt(next, 10); i += 1; break;
      case '--headful': out.headful = true; break;
      case '--timeout':
        if (next == null) throw new Error('--timeout requires a value');
        out.timeout = parseInt(next, 10); i += 1; break;
      case '-h':
      case '--help': return { ...out, _help: true };
      default: throw new Error(`Unknown flag: ${t}`);
    }
  }

  if (!Number.isInteger(out.minSalary) || out.minSalary < 0) {
    throw new Error('--min-salary must be a non-negative integer');
  }
  if (!Number.isInteger(out.concurrency) || out.concurrency < 1) {
    throw new Error('--concurrency must be a positive integer');
  }
  if (!Number.isInteger(out.timeout) || out.timeout < 1000) {
    throw new Error('--timeout must be \u2265 1000 ms');
  }

  return out;
}

/**
 * @param {Date} [today]
 * @returns {string}
 */
export function defaultOutDir(today = new Date()) {
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const d = String(today.getDate()).padStart(2, '0');
  return `research/${y}-${m}-${d}-scrape/scraped`;
}
