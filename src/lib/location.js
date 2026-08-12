// ABOUTME: Shared WA/remote location matcher used by API-driven adapters (Workday, Greenhouse).
// ABOUTME: Full-state-name "Washington" is checked first (excluding DC/County) before the Remote/other-state fallback.

const WA_CITY_RE = /\b(?:WA|Seattle|Tacoma|Bellevue|Redmond|Kirkland|Everett|Olympia|Renton|Puyallup|Auburn|Federal Way|Kent|Tukwila|Issaquah|Bothell)\b/i;
const REMOTE_RE = /\bRemote\b/i;
const OTHER_STATE_RE = /\b(?:Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|D\.?C\.?|District of Columbia|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|West Virginia|Wisconsin|Wyoming)\b/i;
const WASHINGTON_STATE_RE = /\bWashington\b(?!\s*,?\s*(?:D\.?C\.?|District of Columbia)\b|\s+County\b)/i;
const AGGREGATOR_RE = /^\d+\s+Locations$/i;

/**
 * @param {string|null|undefined} location
 * @returns {boolean}
 */
export function matchesWaOrRemote(location) {
  if (!location) return false;
  if (WASHINGTON_STATE_RE.test(location)) return true;
  if (WA_CITY_RE.test(location)) return true;
  if (!REMOTE_RE.test(location)) return false;
  return !OTHER_STATE_RE.test(location);
}

/**
 * @param {string|null|undefined} text
 * @returns {boolean}
 */
export function isLocationAggregator(text) {
  if (!text) return false;
  return AGGREGATOR_RE.test(text);
}
