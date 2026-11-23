/*
 * Test-only mock of the Video.js player. Like Video.js it
 *   - sets playbackRate when an item of its speed menu is clicked,
 *   - shows the rate in its menu button and only updates it on 'ratechange',
 *   - may reset the rate on its own (window.mock.reset) or switch the source (quality switch).
 * Query parameter late=1: the speed button starts listening 300 ms after the metadata
 * arrived, so it missed every earlier 'ratechange' (as when Video.js attaches late).
 * Query parameter resetafterplay=<ms>: the player sets playbackRate back to 1 that many
 * milliseconds after each 'play', as some players do shortly after they start.
 * The variants anchor=none and plain=1 change the markup; run_e2e.py serves them.
 * window.mock is the interface for run_e2e.py.
 */
'use strict';
(() => {
  const MEDIA = '/media/tone.wav';
  const query = new URLSearchParams(location.search);
  const $ = (id) => document.getElementById(id);
  const video = $('video');
  const audio = $('audio');
  const remaining = $('remaining');
  const rateValue = $('rate-value');
  const events = [];
  let sources = 0;

  const format = (seconds) => {
    const total = Math.max(0, Math.round(seconds));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  };
  const nextEvent = (media, type) => new Promise((resolve) => media.addEventListener(type, resolve, { once: true }));
  // play() with a time limit: a stuck media pipeline fails a check instead of hanging the run.
  const play = (media = video) => Promise.race([
    media.play().then(() => 'ok', (error) => String(error)),
    new Promise((resolve) => setTimeout(() => resolve('play() still pending after 5 s'), 5000)),
  ]);

  const showRate = () => { rateValue.textContent = `${video.playbackRate}x`; };
  if (query.get('late') === '1') {
    video.addEventListener('loadedmetadata', () => setTimeout(() => video.addEventListener('ratechange', showRate), 300), { once: true });
  } else {
    video.addEventListener('ratechange', showRate);
  }
  if (query.has('resetafterplay')) {
    const delay = Number(query.get('resetafterplay'));
    video.addEventListener('play', () => setTimeout(() => { video.playbackRate = 1; }, delay));
  }

  for (const type of ['loadstart', 'loadedmetadata', 'canplay', 'play', 'playing', 'pause', 'seeked', 'error']) {
    video.addEventListener(type, () => events.push(type));
  }
  video.addEventListener('timeupdate', () => {
    if (remaining) remaining.textContent = `-${format(video.duration - video.currentTime)}`;
  });

  for (const item of document.querySelectorAll('.vjs-menu-item')) {
    item.addEventListener('click', () => { video.playbackRate = Number(item.dataset.rate); });
  }
  $('play').addEventListener('click', () => (video.paused ? play() : video.pause()));

  window.mock = {
    events,
    ready: () => video.readyState >= 1,
    play,
    pause: () => video.pause(),
    rates: (id = 'video') => [$(id).playbackRate, $(id).defaultPlaybackRate],
    // What a player does on its own, without any user input.
    reset(rate = 1) { video.playbackRate = rate; },
    resetDefault(rate = 1) { video.defaultPlaybackRate = rate; },
    async seek(seconds) {
      const seeked = nextEvent(video, 'seeked');
      video.currentTime = seconds;
      await seeked;
    },
    // A quality switch: a new source resets playbackRate to defaultPlaybackRate.
    async switchSource() {
      const loaded = nextEvent(video, 'loadedmetadata');
      video.src = `${MEDIA}?source=${++sources}`;
      await loaded;
      return play();
    },
    // A second video that the player creates after the page has loaded.
    async addVideo() {
      const later = document.createElement('video');
      later.id = 'later';
      later.muted = true;
      later.preload = 'auto';
      document.body.append(later);
      const loaded = nextEvent(later, 'loadedmetadata');
      later.src = `${MEDIA}?later`;
      await loaded;
      return later.playbackRate;
    },
    // A page that keeps resetting the rate every `every` ms for `ms` ms. Counts how often the
    // extension had put it back by the next reset (the first tick sees the initial rate).
    fight(ms, every) {
      return new Promise((resolve) => {
        let ticks = 0;
        let corrected = 0;
        const timer = setInterval(() => {
          if (ticks++ > 0 && video.playbackRate !== 1) corrected += 1;
          video.playbackRate = 1;
        }, every);
        setTimeout(() => {
          clearInterval(timer);
          setTimeout(() => {
            if (video.playbackRate !== 1) corrected += 1;
            resolve({ corrected, ticks, rate: video.playbackRate });
          }, 300);
        }, ms);
      });
    },
  };

  audio.src = `${MEDIA}?audio`;
  video.src = MEDIA;
})();
