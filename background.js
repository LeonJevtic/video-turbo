/* Keeps the toolbar badge in sync with the settings ("2×" when on, empty when off). */
'use strict';

async function refreshBadge() {
  const { enabled, rate } = await TURBO.load();
  const label = TURBO.formatRate(rate);
  // The badge only fits about four characters: "1,75×" becomes "1,75".
  const badge = label.length <= 4 ? label : label.slice(0, -1);
  await Promise.all([
    browser.action.setBadgeText({ text: enabled ? badge : '' }),
    browser.action.setBadgeBackgroundColor({ color: '#c6f432' }),
    browser.action.setBadgeTextColor({ color: '#121412' }),
    browser.action.setTitle({
      title: enabled ? `Video Turbo: ${label}` : 'Video Turbo: aus',
    }),
  ]);
}

// onStartup wakes the event page when Firefox starts. The top-level call covers the
// cases without an event of their own, such as re-enabling the add-on in about:addons.
browser.runtime.onStartup.addListener(refreshBadge);
browser.storage.onChanged.addListener((_changes, area) => {
  if (area === 'local') refreshBadge();
});
refreshBadge().catch(console.error);
