(async () => {
  'use strict';

  const $enabled = document.getElementById('enabled');
  const $rate = document.getElementById('rate');
  const $current = document.getElementById('current');
  const $status = document.getElementById('status');
  const $presets = [...document.querySelectorAll('[data-rate]')];
  const $permission = document.getElementById('permission');
  const $grant = document.getElementById('grant');

  // The sites the content script runs on. In Firefox the user can revoke this access,
  // and the extension then silently does nothing, so the popup says so.
  const origins = [...new Set(browser.runtime.getManifest().content_scripts.flatMap((c) => c.matches))];

  async function checkPermission() {
    $permission.hidden = await browser.permissions.contains({ origins });
  }

  // permissions.request() only works directly inside the click handler, before any await.
  $grant.addEventListener('click', () => {
    browser.permissions.request({ origins }).then(checkPermission, checkPermission);
  });
  browser.permissions.onAdded.addListener(checkPermission);
  browser.permissions.onRemoved.addListener(checkPermission);
  checkPermission();

  let state = await TURBO.load();

  function render() {
    const { enabled, rate } = state;
    document.body.classList.toggle('off', !enabled);
    $enabled.checked = enabled;
    $current.textContent = TURBO.formatRate(rate);
    $status.textContent = enabled
      ? 'Videos starten automatisch mit dieser Geschwindigkeit.'
      : 'Aus: Videos laufen in normaler Geschwindigkeit.';
    if (document.activeElement !== $rate) $rate.value = String(rate);
    for (const button of $presets) {
      const pressed = Math.abs(Number(button.dataset.rate) - rate) < 0.001;
      button.setAttribute('aria-pressed', String(pressed));
    }
  }

  function commit(patch) {
    state = TURBO.sanitize({ ...state, ...patch });
    render();
    browser.storage.local.set(state);
  }

  $enabled.addEventListener('change', () => commit({ enabled: $enabled.checked }));
  $rate.addEventListener('input', () => commit({ rate: Number($rate.value), enabled: true }));
  for (const button of $presets) {
    button.addEventListener('click', () => commit({ rate: Number(button.dataset.rate), enabled: true }));
  }

  render();
})();
