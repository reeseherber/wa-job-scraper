// ABOUTME: parseSalary turns human salary strings into structured ranges.
// ABOUTME: Normalizes to annual for numeric filtering while preserving raw text.

const HOURS_PER_YEAR = 2080;
const MONTHS_PER_YEAR = 12;
const UNPARSEABLE = /^(?:not listed|doe|negotiable|n\/a|unknown|tbd|see (?:description|posting))\.?\s*$/i;

const AMOUNT = String.raw`\$\s*([\d,]+(?:\.\d+)?[kK]?)`;
const DASH = String.raw`(?:-|\u2013|\u2014|to)`;
const PERIOD_WORD = String.raw`\/hr|\/hour|per\s+hour|hourly|\/year|\/yr|per\s+year|per\s+annum|yearly|annually|\bannual\b|\/mo(?:nth)?|per\s+month|monthly`;
const LABELED = new RegExp(
  `${AMOUNT}(?:\\s*${DASH}\\s*${AMOUNT})?[^\\n$]{0,25}?(${PERIOD_WORD})`,
  'i',
);

function parseNumber(str) {
  const cleaned = str.replace(/[,\s$]/g, '');
  const kMatch = cleaned.match(/^(\d+(?:\.\d+)?)[kK]$/);
  if (kMatch) return parseFloat(kMatch[1]) * 1000;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

function periodFromKeyword(kw) {
  if (/hour|hr|hourly/i.test(kw)) return 'hour';
  if (/month|mo|monthly/i.test(kw)) return 'month';
  if (/year|yr|annual|annually|yearly|annum/i.test(kw)) return 'year';
  return 'unknown';
}

function detectPeriod(text) {
  if (/(?:\/hr|\/hour|per\s+hour|hourly)\b/i.test(text)) return 'hour';
  if (/(?:\/mo(?:nth)?|per\s+month|monthly)\b/i.test(text)) return 'month';
  if (/(?:\/year|\/yr|per\s+year|per\s+annum|yearly|annually|\bannual)\b/i.test(text)) return 'year';
  return 'unknown';
}

function annualize(amount, period) {
  if (amount === null) return null;
  if (period === 'hour') return amount * HOURS_PER_YEAR;
  if (period === 'month') return amount * MONTHS_PER_YEAR;
  if (period === 'year') return amount;
  return null;
}

/**
 * @param {string|null|undefined} text
 * @returns {import('./types.js').SalaryRange}
 */
export function parseSalary(text) {
  const raw = text == null ? '' : String(text);
  const empty = { min: null, max: null, period: 'unknown', annualized: null, raw };

  const trimmed = raw.trim();
  if (!trimmed) return empty;
  if (UNPARSEABLE.test(trimmed)) return empty;

  const labeled = raw.match(LABELED);
  if (labeled) {
    const minAmt = parseNumber(labeled[1]);
    const maxAmt = labeled[2] ? parseNumber(labeled[2]) : minAmt;
    if (minAmt !== null && minAmt > 0) {
      const period = periodFromKeyword(labeled[3]);
      return {
        min: minAmt,
        max: maxAmt !== null && maxAmt > 0 ? maxAmt : minAmt,
        period,
        annualized: annualize(minAmt, period),
        raw,
      };
    }
  }

  const amountRegex = /\$\s*([\d,]+(?:\.\d+)?[kK]?)/g;
  const matches = [...raw.matchAll(amountRegex)];
  if (matches.length === 0) return empty;

  const amounts = matches.map(m => parseNumber(m[1])).filter(n => n !== null && n > 0);
  if (amounts.length === 0) return empty;

  const min = Math.min(...amounts);
  const max = Math.max(...amounts);
  const period = min >= 10000 ? 'year' : 'unknown';

  return {
    min,
    max,
    period,
    annualized: annualize(min, period),
    raw,
  };
}
