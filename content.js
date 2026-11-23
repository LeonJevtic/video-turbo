/*
 * Runs in every frame of AWS Academy pages, including the Rustici Content Controller
 * iframes that host the Video.js player. Starts every <video>/<audio> element at the
 * configured playback rate and puts it back when the player resets it on its own.
 * A speed the user picks in the player's own speed menu is kept for that video.
 * Also shows in the player's control bar how long the rest of the video really takes.
 */
(() => {
  'use strict';

  const MEDIA_SELECTOR = 'video, audio';
  // A new source resets playbackRate to defaultPlaybackRate, and players like to reset
  // the rate when they start, so the rate is (re)applied after each of these events.
  const APPLY_EVENTS = ['loadstart', 'loadedmetadata', 'canplay', 'play', 'playing'];
  // Video.js keeps its own copy of the rate and only updates it on 'ratechange'. When the
  // rate was set before the player attached its listeners, its speed menu (and the rate it
  // hands back after a quality switch) stays at 1x, so the event is repeated on these.
  const RESYNC_EVENTS = new Set(['loadedmetadata', 'play']);
  // A rate change this soon after a real click or key press in this frame is the user's
  // own choice (e.g. the player's speed menu) and is kept instead of being undone.
  const USER_INPUT_EVENTS = ['pointerdown', 'pointerup', 'click', 'keydown', 'keyup'];
  const USER_INPUT_WINDOW_MS = 1000;
  // If a page keeps resetting the rate, stop fighting it after this many corrections
  // in one window instead of looping forever. The next play/loadstart tries again.
  const MAX_CORRECTIONS = 20;
  const CORRECTION_WINDOW_MS = 5000;
  // Events after which the real remaining time shown in the player may have changed.
  const TIME_EVENTS = ['timeupdate', 'durationchange', 'ratechange', 'loadedmetadata', 'seeked', 'emptied'];

  let settings = null; // null until storage has been read
  let announced = false;
  let lastUserInput = -Infinity;
  let userRates = new WeakMap(); // media -> rate the user picked in the player
  const touched = new WeakSet();
  const corrections = new WeakMap();
  const remainingLabels = new WeakMap(); // media -> label element in its Video.js control bar

  const isMedia = (node) => node?.localName === 'video' || node?.localName === 'audio';
  const sameRate = (a, b) => Math.abs(a - b) < 0.001;
  const targetRate = (media) => userRates.get(media) ?? settings.rate;

  function apply(media) {
    if (!settings?.enabled) return;
    const rate = targetRate(media);
    touched.add(media);
    if (!sameRate(media.defaultPlaybackRate, rate)) media.defaultPlaybackRate = rate;
    if (!sameRate(media.playbackRate, rate)) media.playbackRate = rate;
    if (!announced) {
      announced = true;
      console.info(`[Video Turbo] ${TURBO.formatRate(settings.rate)} aktiv in ${location.origin}`);
    }
  }

  function onRateChange(media) {
    if (!settings?.enabled) return;
    const rate = targetRate(media);
    if (sameRate(media.playbackRate, rate) && sameRate(media.defaultPlaybackRate, rate)) return;

    if (!sameRate(media.playbackRate, rate) && performance.now() - lastUserInput < USER_INPUT_WINDOW_MS) {
      // The user picked a speed in the player: keep it for this video, also across
      // a quality/source switch (which resets playbackRate to defaultPlaybackRate).
      userRates.set(media, media.playbackRate);
      media.defaultPlaybackRate = media.playbackRate;
      return;
    }

    const now = performance.now();
    let entry = corrections.get(media);
    if (!entry || now - entry.since > CORRECTION_WINDOW_MS) {
      entry = { since: now, count: 0 };
      corrections.set(media, entry);
    }
    entry.count += 1;
    if (entry.count <= MAX_CORRECTIONS) apply(media);
  }

  // 125.4 -> "2:05", 3725 -> "1:02:05"
  function formatTime(seconds) {
    const total = Math.max(0, Math.round(seconds));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = String(total % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
  }

  // The Video.js control bar shows the remaining time of the video ("-5:28"), not how long
  // it really takes at the current speed. This adds that real time right next to it.
  function remainingLabel(media) {
    const existing = remainingLabels.get(media);
    if (existing?.isConnected) return existing;
    const bar = media.closest('.video-js')?.querySelector('.vjs-control-bar');
    if (!bar) return null;
    const label = document.createElement('div');
    label.className = 'vjs-control vjs-time-control vturbo-remaining';
    const anchor = bar.querySelector('.vjs-remaining-time');
    if (anchor) anchor.after(label);
    else bar.insertBefore(label, bar.querySelector('.vjs-playback-rate'));
    remainingLabels.set(media, label);
    return label;
  }

  function updateRemaining(media) {
    const label = remainingLabel(media);
    if (!label) return;
    const rate = media.playbackRate;
    const left = media.duration - media.currentTime;
    const show = Boolean(settings?.enabled) && Number.isFinite(left) && rate > 0 && !sameRate(rate, 1);
    label.style.display = show ? '' : 'none';
    if (!show) return;
    const text = `noch ${formatTime(left / rate)}`;
    if (label.textContent !== text) label.textContent = text;
    label.title = `Echte Restzeit bei ${TURBO.formatRate(rate)} (Videozeit: ${formatTime(left)})`;
  }

  function applyToAll() {
    for (const media of document.querySelectorAll(MEDIA_SELECTOR)) {
      corrections.delete(media);
      apply(media);
    }
  }

  function resetAll() {
    for (const media of document.querySelectorAll(MEDIA_SELECTOR)) {
      if (!touched.has(media)) continue;
      touched.delete(media);
      media.defaultPlaybackRate = 1;
      media.playbackRate = 1;
    }
  }

  function update(next) {
    const wasEnabled = settings?.enabled;
    settings = next;
    userRates = new WeakMap(); // a change in the popup overrides choices made in the player
    if (next.enabled) applyToAll();
    else if (wasEnabled) resetAll();
    for (const media of document.querySelectorAll(MEDIA_SELECTOR)) updateRemaining(media);
  }

  for (const type of USER_INPUT_EVENTS) {
    document.addEventListener(type, (event) => {
      if (event.isTrusted) lastUserInput = performance.now();
    }, true);
  }

  // Media events don't bubble, but a capturing listener on the document sees them all,
  // including for elements the player creates later.
  for (const type of APPLY_EVENTS) {
    document.addEventListener(type, (event) => {
      const media = event.target;
      if (!isMedia(media)) return;
      apply(media);
      if (RESYNC_EVENTS.has(type) && settings?.enabled && touched.has(media)) {
        media.dispatchEvent(new Event('ratechange'));
      }
    }, true);
  }
  document.addEventListener('ratechange', (event) => {
    if (isMedia(event.target)) onRateChange(event.target);
  }, true);
  for (const type of TIME_EVENTS) {
    document.addEventListener(type, (event) => {
      if (isMedia(event.target)) updateRemaining(event.target);
    }, true);
  }

  const reload = () => TURBO.load().then(update, () => update({ ...TURBO.DEFAULTS }));
  browser.storage.onChanged.addListener((_changes, area) => {
    if (area === 'local') reload();
  });
  reload();
})();
