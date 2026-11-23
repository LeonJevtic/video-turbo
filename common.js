/* Settings shared by the content script, the background page and the popup. */
var TURBO = (() => {
  'use strict';

  const DEFAULTS = Object.freeze({ enabled: true, rate: 2 });
  // Firefox mutes audio outside 0.25x–4x, so the extension stays inside that range.
  const MIN_RATE = 0.25;
  const MAX_RATE = 4;

  function sanitize(raw) {
    const enabled = typeof raw?.enabled === 'boolean' ? raw.enabled : DEFAULTS.enabled;
    let rate = Number(raw?.rate);
    if (!Number.isFinite(rate)) rate = DEFAULTS.rate;
    rate = Math.min(MAX_RATE, Math.max(MIN_RATE, Math.round(rate * 100) / 100));
    return { enabled, rate };
  }

  async function load() {
    return sanitize(await browser.storage.local.get(DEFAULTS));
  }

  // 2 -> "2×", 1.5 -> "1,5×", 1.75 -> "1,75×"
  function formatRate(rate) {
    return `${Number(rate.toFixed(2)).toLocaleString('de-DE')}×`;
  }

  return { DEFAULTS, MIN_RATE, MAX_RATE, sanitize, load, formatRate };
})();
