// Unit tests for the extension's logic: common.js (settings), background.js (toolbar badge)
// and content.js (playback rate and real remaining time) with a mocked browser API and a
// small fake DOM, plus consistency checks between manifest, popup, package.json and docs.
// Run with: npm test   (or: node --test test/unit.test.js)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const run = (ctx, file) => vm.runInContext(read(file), ctx, { filename: file });
const manifest = JSON.parse(read('manifest.json'));

// Lets promise chains inside the vm context (storage reads, badge updates) finish.
const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
};

// ---------- mocked browser.storage ----------

function makeStorage(initial = {}, { failing = false } = {}) {
  const store = structuredClone(initial);
  const listeners = [];
  const api = {
    local: {
      // Same contract as browser.storage.local.get(object): stored values, defaults for the rest.
      async get(defaults) {
        if (failing) throw new Error('storage unavailable');
        return Object.fromEntries(
          Object.entries(defaults).map(([key, value]) => [key, key in store ? structuredClone(store[key]) : value]),
        );
      },
      async set(items) {
        Object.assign(store, structuredClone(items));
      },
    },
    onChanged: { addListener: (fn) => listeners.push(fn) },
  };
  // Another part of the extension (the popup) writes to storage.
  const write = (items, area = 'local') => {
    if (area === 'local') Object.assign(store, structuredClone(items));
    const changes = Object.fromEntries(Object.entries(items).map(([key, value]) => [key, { newValue: value }]));
    for (const fn of listeners) fn(changes, area);
  };
  return { store, listeners, api, write };
}

function loadCommon(stored = {}) {
  const storage = makeStorage(stored);
  const ctx = vm.createContext({ browser: { storage: storage.api }, console });
  run(ctx, 'common.js');
  return { TURBO: ctx.TURBO, storage };
}

// ---------- common.js ----------

test('common: defaults and limits', () => {
  const { TURBO } = loadCommon();
  assert.deepEqual({ ...TURBO.DEFAULTS }, { enabled: true, rate: 2 });
  assert.ok(Object.isFrozen(TURBO.DEFAULTS));
  assert.equal(TURBO.MIN_RATE, 0.25);
  assert.equal(TURBO.MAX_RATE, 4);
});

test('common: sanitize keeps valid settings', () => {
  const { TURBO } = loadCommon();
  for (const [raw, expected] of [
    [{ enabled: true, rate: 2 }, { enabled: true, rate: 2 }],
    [{ enabled: false, rate: 1.5 }, { enabled: false, rate: 1.5 }],
    [{ enabled: true, rate: 0.25 }, { enabled: true, rate: 0.25 }],
    [{ enabled: true, rate: 4 }, { enabled: true, rate: 4 }],
    [{ enabled: false, rate: '1.75' }, { enabled: false, rate: 1.75 }],
  ]) {
    assert.deepEqual({ ...TURBO.sanitize(raw) }, expected, JSON.stringify(raw));
  }
});

test('common: sanitize falls back to the defaults for missing or broken values', () => {
  const { TURBO } = loadCommon();
  for (const raw of [undefined, null, {}, { enabled: 'yes', rate: 'fast' }, { enabled: 1, rate: NaN }, { rate: Infinity }]) {
    assert.deepEqual({ ...TURBO.sanitize(raw) }, { enabled: true, rate: 2 }, String(JSON.stringify(raw)));
  }
  assert.equal(TURBO.sanitize({ enabled: false }).enabled, false);
  assert.equal(TURBO.sanitize({ enabled: false, rate: 'x' }).rate, 2);
});

test('common: sanitize clamps to 0.25x-4x and rounds to hundredths', () => {
  const { TURBO } = loadCommon();
  for (const [rate, expected] of [
    [0, 0.25], [0.1, 0.25], [-3, 0.25], [4.01, 4], [16, 4],
    [1.234, 1.23], [1.236, 1.24], [2.05, 2.05], [3.999, 4], [0.249, 0.25],
  ]) {
    assert.equal(TURBO.sanitize({ rate }).rate, expected, `rate ${rate}`);
  }
});

test('common: load reads browser.storage.local with the defaults and sanitizes', async () => {
  assert.deepEqual({ ...(await loadCommon().TURBO.load()) }, { enabled: true, rate: 2 });
  assert.deepEqual({ ...(await loadCommon({ rate: 1.5 }).TURBO.load()) }, { enabled: true, rate: 1.5 });
  assert.deepEqual({ ...(await loadCommon({ enabled: false }).TURBO.load()) }, { enabled: false, rate: 2 });
  assert.deepEqual({ ...(await loadCommon({ enabled: 'no', rate: 99 }).TURBO.load()) }, { enabled: true, rate: 4 });
});

test('common: formatRate writes the rate the German way', () => {
  const { TURBO } = loadCommon();
  for (const [rate, expected] of [
    [2, '2×'], [1, '1×'], [4, '4×'], [1.5, '1,5×'], [1.75, '1,75×'], [1.25, '1,25×'],
    [0.25, '0,25×'], [2.5, '2,5×'], [3.05, '3,05×'], [1.1, '1,1×'],
  ]) {
    assert.equal(TURBO.formatRate(rate), expected);
  }
});

// ---------- background.js: toolbar badge ----------

function loadBackground(stored = {}) {
  const storage = makeStorage(stored);
  const calls = [];
  const startup = [];
  const browser = {
    storage: storage.api,
    runtime: { onStartup: { addListener: (fn) => startup.push(fn) } },
    action: {
      setBadgeText: async ({ text }) => calls.push(['text', text]),
      setBadgeBackgroundColor: async ({ color }) => calls.push(['background', color]),
      setBadgeTextColor: async ({ color }) => calls.push(['color', color]),
      setTitle: async ({ title }) => calls.push(['title', title]),
    },
  };
  const ctx = vm.createContext({ browser, console });
  run(ctx, 'common.js');
  run(ctx, 'background.js');
  const last = (kind) => calls.filter(([k]) => k === kind).at(-1)?.[1];
  return { storage, calls, startup, last };
}

test('background: badge shows the rate as soon as the background page starts', async () => {
  const bg = loadBackground();
  await settle();
  assert.equal(bg.last('text'), '2×');
  assert.equal(bg.last('title'), 'Video Turbo: 2×');
  assert.equal(bg.last('background'), '#c6f432');
  assert.equal(bg.last('color'), '#121412');
});

test('background: badge drops the × when the label is longer than four characters', async () => {
  for (const [rate, text, title] of [
    [1, '1×', 'Video Turbo: 1×'],
    [1.5, '1,5×', 'Video Turbo: 1,5×'],
    [2.5, '2,5×', 'Video Turbo: 2,5×'],
    [1.75, '1,75', 'Video Turbo: 1,75×'],
    [0.25, '0,25', 'Video Turbo: 0,25×'],
    [3.05, '3,05', 'Video Turbo: 3,05×'],
    [4, '4×', 'Video Turbo: 4×'],
  ]) {
    const bg = loadBackground({ rate });
    await settle();
    assert.equal(bg.last('text'), text, `rate ${rate}`);
    assert.equal(bg.last('title'), title, `rate ${rate}`);
  }
});

test('background: switched off -> empty badge and "aus" in the title', async () => {
  const bg = loadBackground({ enabled: false, rate: 3 });
  await settle();
  assert.equal(bg.last('text'), '');
  assert.equal(bg.last('title'), 'Video Turbo: aus');
});

test('background: follows changes in storage.local, ignores other areas', async () => {
  const bg = loadBackground();
  await settle();
  bg.storage.write({ rate: 3 }, 'sync');
  await settle();
  assert.equal(bg.last('text'), '2×');
  bg.storage.write({ rate: 3 });
  await settle();
  assert.equal(bg.last('text'), '3×');
  bg.storage.write({ enabled: false });
  await settle();
  assert.equal(bg.last('text'), '');
});

test('background: refreshes on browser start and copes with broken stored values', async () => {
  const bg = loadBackground({ enabled: 'maybe', rate: 'fast' });
  await settle();
  assert.equal(bg.startup.length, 1);
  assert.equal(bg.last('text'), '2×');
  const before = bg.calls.length;
  await bg.startup[0]();
  assert.ok(bg.calls.length > before, 'onStartup updates the badge again');
});

// ---------- content.js with a fake DOM ----------

class FakeEvent {
  constructor(type, { isTrusted = false } = {}) {
    this.type = type;
    this.isTrusted = isTrusted;
    this.target = null;
  }
}

class FakeElement {
  constructor(doc, localName) {
    this.ownerDocument = doc;
    this.localName = localName;
    this.className = '';
    this.parentNode = null;
    this.children = [];
    this.style = { display: '' };
    this.textContent = '';
    this.title = '';
    this.listeners = new Map();
  }

  // Supports the selectors content.js uses: "tag", ".class" and comma-separated lists.
  matches(selector) {
    return selector.split(',').some((part) => {
      const s = part.trim();
      return s.startsWith('.') ? this.className.split(/\s+/).includes(s.slice(1)) : this.localName === s;
    });
  }

  get isConnected() {
    let node = this;
    while (node.parentNode) node = node.parentNode;
    return node === this.ownerDocument.documentElement;
  }

  get nextElementSibling() {
    const siblings = this.parentNode?.children ?? [];
    return siblings[siblings.indexOf(this) + 1] ?? null;
  }

  get previousElementSibling() {
    const siblings = this.parentNode?.children ?? [];
    const i = siblings.indexOf(this);
    return i > 0 ? siblings[i - 1] : null;
  }

  append(...nodes) {
    for (const node of nodes) this.insertBefore(node, null);
  }

  insertBefore(node, ref) {
    if (ref && ref.parentNode !== this) throw new Error('NotFoundError: reference node is not a child');
    node.remove();
    node.parentNode = this;
    this.children.splice(ref ? this.children.indexOf(ref) : this.children.length, 0, node);
    return node;
  }

  after(node) {
    this.parentNode.insertBefore(node, this.nextElementSibling);
  }

  remove() {
    if (!this.parentNode) return;
    this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1);
    this.parentNode = null;
  }

  closest(selector) {
    for (let node = this; node && node !== this.ownerDocument.documentElement; node = node.parentNode) {
      if (node.matches(selector)) return node;
    }
    return null;
  }

  querySelectorAll(selector) {
    const found = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (child.matches(selector)) found.push(child);
        walk(child);
      }
    };
    walk(this);
    return found;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }

  dispatchEvent(event) {
    event.target = this;
    this.ownerDocument.dispatch(event);
    return true;
  }
}

// Like HTMLMediaElement: changing playbackRate or defaultPlaybackRate queues a 'ratechange'.
class FakeMedia extends FakeElement {
  constructor(doc, localName) {
    super(doc, localName);
    this.rate = 1;
    this.defaultRate = 1;
    this.duration = NaN;
    this.currentTime = 0;
  }

  get playbackRate() { return this.rate; }

  set playbackRate(value) {
    if (value === this.rate) return;
    this.rate = value;
    this.ownerDocument.queueEvent(this, 'ratechange');
  }

  get defaultPlaybackRate() { return this.defaultRate; }

  set defaultPlaybackRate(value) {
    if (value === this.defaultRate) return;
    this.defaultRate = value;
    this.ownerDocument.queueEvent(this, 'ratechange');
  }

  // An event from the browser itself (trusted, unlike the ones content.js dispatches).
  fire(type) {
    this.dispatchEvent(new FakeEvent(type, { isTrusted: true }));
  }

  // A new source (e.g. a quality switch): the browser sets playbackRate to defaultPlaybackRate.
  loadSource() {
    this.playbackRate = this.defaultPlaybackRate;
    this.fire('loadstart');
  }
}

class FakeDocument {
  constructor() {
    this.documentElement = new FakeElement(this, 'html');
    this.body = new FakeElement(this, 'body');
    this.documentElement.append(this.body);
    this.listeners = new Map(); // type -> [{ fn, capture }]
    this.tasks = [];
  }

  addEventListener(type, fn, capture) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push({ fn, capture: capture === true });
  }

  querySelectorAll(selector) {
    return this.documentElement.querySelectorAll(selector);
  }

  createElement(name) {
    return name === 'video' || name === 'audio' ? new FakeMedia(this, name) : new FakeElement(this, name);
  }

  // Capturing listeners on the document see the events of every connected node first
  // (media events do not bubble), then the listeners on the node itself run.
  dispatch(event) {
    if (event.target === this || event.target.isConnected) {
      for (const { fn } of this.listeners.get(event.type) ?? []) fn(event);
    }
    if (event.target !== this) {
      for (const fn of event.target.listeners.get(event.type) ?? []) fn(event);
    }
  }

  queueEvent(target, type) {
    this.tasks.push(() => target.dispatchEvent(new FakeEvent(type, { isTrusted: true })));
  }

  // Runs queued events until none are left; a fight that never ends fails the test.
  runTasks(limit = 1000) {
    let count = 0;
    while (this.tasks.length) {
      if (++count > limit) throw new Error('rate changes keep coming: endless loop');
      this.tasks.shift()();
    }
    return count;
  }

  userInput(type, { trusted = true } = {}) {
    const event = new FakeEvent(type, { isTrusted: trusted });
    event.target = this;
    this.dispatch(event);
  }
}

const div = (doc, className) => {
  const el = doc.createElement('div');
  el.className = className;
  return el;
};

// The structure of a Video.js player as far as content.js cares about it.
function buildPlayer(doc, { anchor = true, rateButton = true, wrapper = true, kind = 'video' } = {}) {
  const player = div(doc, 'video-js vjs-default-skin');
  const media = doc.createElement(kind);
  const bar = div(doc, 'vjs-control-bar');
  const play = div(doc, 'vjs-play-control vjs-control');
  const remaining = div(doc, 'vjs-remaining-time vjs-time-control vjs-control');
  const rate = div(doc, 'vjs-playback-rate vjs-menu-button vjs-control');
  const fullscreen = div(doc, 'vjs-fullscreen-control vjs-control');
  bar.append(play, ...(anchor ? [remaining] : []), ...(rateButton ? [rate] : []), fullscreen);
  player.append(media, bar);
  doc.body.append(wrapper ? player : media);
  return { player, media, bar, play, remaining, rate, fullscreen };
}

async function loadContent({ stored = {}, failing = false, waitForSettings = true } = {}) {
  const doc = new FakeDocument();
  const storage = makeStorage(stored, { failing });
  const clock = { now: 100_000 };
  const logs = [];
  const ctx = vm.createContext({
    browser: { storage: storage.api },
    document: doc,
    location: { origin: 'https://example.contentcontroller.com' },
    performance: { now: () => clock.now },
    console: { info: (message) => logs.push(message), log: console.log, error: console.error },
    Event: FakeEvent,
  });
  run(ctx, 'common.js');
  run(ctx, 'content.js');
  const env = {
    doc, storage, clock, logs,
    async settle() {
      await settle();
      doc.runTasks();
    },
    async write(items, area) {
      storage.write(items, area);
      await env.settle();
    },
    player: (options) => buildPlayer(doc, options),
    // A media element that has loaded: the browser fired loadstart, the extension applied the rate.
    loaded(options) {
      const parts = buildPlayer(doc, options);
      parts.media.fire('loadstart');
      doc.runTasks();
      return parts;
    },
    label: (bar) => bar.querySelector('.vturbo-remaining'),
  };
  if (waitForSettings) await env.settle();
  return env;
}

test('content: listens on the document in the capture phase', async () => {
  const env = await loadContent();
  const types = [...env.doc.listeners.keys()].sort();
  for (const type of ['loadstart', 'loadedmetadata', 'canplay', 'play', 'playing', 'ratechange', 'timeupdate',
    'durationchange', 'seeked', 'emptied', 'pointerdown', 'pointerup', 'click', 'keydown', 'keyup']) {
    assert.ok(types.includes(type), `listens for ${type}`);
  }
  for (const [type, entries] of env.doc.listeners) {
    assert.ok(entries.every((entry) => entry.capture), `${type} listener uses capture`);
  }
});

test('content: every apply event starts the media at the stored rate', async () => {
  const env = await loadContent({ stored: { rate: 1.5 } });
  for (const type of ['loadstart', 'loadedmetadata', 'canplay', 'play', 'playing']) {
    const { media } = env.player();
    assert.equal(media.playbackRate, 1);
    media.fire(type);
    assert.equal(media.playbackRate, 1.5, type);
    assert.equal(media.defaultPlaybackRate, 1.5, type);
    env.doc.runTasks();
  }
});

test('content: waits for the settings, then speeds up media already on the page', async () => {
  const env = await loadContent({ waitForSettings: false });
  const { media } = env.player();
  media.fire('play'); // settings not read yet: nothing happens
  assert.equal(media.playbackRate, 1);
  await env.settle();
  assert.equal(media.playbackRate, 2);
  assert.equal(media.defaultPlaybackRate, 2);
});

test('content: announces itself once per frame in the console', async () => {
  const env = await loadContent();
  env.loaded();
  env.loaded();
  assert.deepEqual([...env.logs], ['[Video Turbo] 2× aktiv in https://example.contentcontroller.com']);
});

test('content: audio elements too, events of other elements are ignored', async () => {
  const env = await loadContent();
  const { media } = env.loaded({ kind: 'audio' });
  assert.equal(media.playbackRate, 2);
  const other = div(env.doc, 'not-media');
  env.doc.body.append(other);
  assert.doesNotThrow(() => other.dispatchEvent(new FakeEvent('play', { isTrusted: true })));
  assert.equal(other.playbackRate, undefined);
});

test('content: puts the rate back when the player resets it on its own', async () => {
  const env = await loadContent();
  const { media } = env.loaded();
  media.playbackRate = 1;
  env.doc.runTasks();
  assert.equal(media.playbackRate, 2);
  media.defaultPlaybackRate = 1;
  env.doc.runTasks();
  assert.equal(media.defaultPlaybackRate, 2);
  assert.equal(media.playbackRate, 2);
});

test('content: keeps a speed picked in the player within one second of a click or key press', async () => {
  for (const type of ['pointerdown', 'pointerup', 'click', 'keydown', 'keyup']) {
    const env = await loadContent();
    const { media } = env.loaded();
    env.doc.userInput(type);
    env.clock.now += 300;
    media.playbackRate = 1.5; // the player's speed menu
    env.doc.runTasks();
    assert.equal(media.playbackRate, 1.5, type);
    assert.equal(media.defaultPlaybackRate, 1.5, `${type}: default follows the choice`);
  }
});

test('content: the player choice survives a source switch and a later reset by the player', async () => {
  const env = await loadContent();
  const { media } = env.loaded();
  env.doc.userInput('click');
  media.playbackRate = 1.25;
  env.doc.runTasks();
  env.clock.now += 5000;
  media.loadSource(); // quality switch: playbackRate = defaultPlaybackRate
  env.doc.runTasks();
  assert.equal(media.playbackRate, 1.25);
  media.playbackRate = 1; // the player resets the rate without user input
  env.doc.runTasks();
  assert.equal(media.playbackRate, 1.25, 'restores the choice, not the stored 2x');
  const other = env.loaded().media;
  assert.equal(other.playbackRate, 2, 'other videos keep the stored rate');
});

test('content: untrusted events and input older than one second are no user choice', async () => {
  const env = await loadContent();
  const { media } = env.loaded();
  env.doc.userInput('click', { trusted: false });
  media.playbackRate = 1.5;
  env.doc.runTasks();
  assert.equal(media.playbackRate, 2, 'untrusted click');

  env.doc.userInput('click');
  env.clock.now += 1000;
  media.playbackRate = 1.5;
  env.doc.runTasks();
  assert.equal(media.playbackRate, 2, 'exactly 1000 ms later');

  env.doc.userInput('keydown');
  env.clock.now += 999;
  media.playbackRate = 1.5;
  env.doc.runTasks();
  assert.equal(media.playbackRate, 1.5, '999 ms later');
});

test('content: stops after 20 corrections within 5 s instead of fighting forever', async () => {
  const env = await loadContent();
  const { media } = env.loaded();
  const other = env.loaded().media;
  let corrected = 0;
  for (let i = 0; i < 25; i++) {
    env.clock.now += 10;
    media.playbackRate = 1;
    env.doc.runTasks();
    if (media.playbackRate === 2) corrected += 1;
  }
  assert.equal(corrected, 20);
  assert.equal(media.playbackRate, 1, 'gave up');

  other.playbackRate = 1;
  env.doc.runTasks();
  assert.equal(other.playbackRate, 2, 'the limit counts per media element');

  media.fire('play'); // the next play applies the rate again
  assert.equal(media.playbackRate, 2);
  media.playbackRate = 1;
  env.doc.runTasks();
  assert.equal(media.playbackRate, 1, 'still inside the 5 s window: no correction');

  env.clock.now += 5001;
  media.playbackRate = 1.25;
  env.doc.runTasks();
  assert.equal(media.playbackRate, 2, 'a new window corrects again');
});

test('content: repeats ratechange on loadedmetadata and play so the player menu catches up', async () => {
  const env = await loadContent();
  const { media } = env.loaded();
  let seen = 0;
  media.addEventListener('ratechange', (event) => {
    if (!event.isTrusted) seen += 1;
  });
  media.fire('loadedmetadata');
  assert.equal(seen, 1);
  media.fire('play');
  assert.equal(seen, 2);
  for (const type of ['loadstart', 'canplay', 'playing']) media.fire(type);
  assert.equal(seen, 2, 'only loadedmetadata and play');
  await env.write({ enabled: false });
  media.fire('play');
  assert.equal(seen, 2, 'not while switched off');
});

test('content: a popup change applies at once and replaces choices made in the player', async () => {
  const env = await loadContent();
  const a = env.loaded().media;
  const b = env.loaded().media;
  env.doc.userInput('click');
  a.playbackRate = 1.5;
  env.doc.runTasks();
  for (let i = 0; i < 21; i++) {
    b.playbackRate = 1;
    env.doc.runTasks();
  }
  assert.equal(b.playbackRate, 1, 'b gave up');

  env.clock.now += 2000;
  await env.write({ rate: 3 });
  assert.equal(a.playbackRate, 3, 'player choice replaced');
  assert.equal(b.playbackRate, 3);
  b.playbackRate = 1;
  env.doc.runTasks();
  assert.equal(b.playbackRate, 3, 'correction count starts again');
});

test('content: switching off resets to 1x and leaves the page alone, switching on applies again', async () => {
  const env = await loadContent();
  const { media } = env.loaded();
  await env.write({ enabled: false });
  assert.equal(media.playbackRate, 1);
  assert.equal(media.defaultPlaybackRate, 1);
  media.playbackRate = 1.5; // the page sets its own speed
  env.doc.runTasks();
  media.fire('play');
  assert.equal(media.playbackRate, 1.5);
  const later = env.loaded().media;
  assert.equal(later.playbackRate, 1, 'new media stay at 1x');
  await env.write({ enabled: true });
  assert.equal(media.playbackRate, 2);
  assert.equal(later.playbackRate, 2);
});

test('content: when off from the start, the page keeps its own speed', async () => {
  const env = await loadContent({ stored: { enabled: false } });
  const { media } = env.player();
  media.playbackRate = 1.25;
  media.fire('play');
  env.doc.runTasks();
  assert.equal(media.playbackRate, 1.25);
  await env.write({ enabled: true });
  assert.equal(media.playbackRate, 2);
  await env.write({ enabled: false });
  assert.equal(media.playbackRate, 1, 'touched media go back to 1x');
});

test('content: falls back to 2x when storage cannot be read', async () => {
  const env = await loadContent({ failing: true });
  assert.equal(env.loaded().media.playbackRate, 2);
});

test('content: only changes in storage.local count', async () => {
  const env = await loadContent();
  const { media } = env.loaded();
  await env.write({ rate: 3 }, 'sync');
  assert.equal(media.playbackRate, 2);
  await env.write({ rate: 3 });
  assert.equal(media.playbackRate, 3);
});

// ---------- content.js: real remaining time in the control bar ----------

test('content: shows the real remaining time right after the player remaining time', async () => {
  const env = await loadContent();
  const { media, bar, remaining, rate } = env.loaded();
  media.duration = 328;
  media.fire('durationchange');
  const label = env.label(bar);
  assert.ok(label, 'label inserted');
  assert.equal(label.className, 'vjs-control vjs-time-control vturbo-remaining');
  assert.equal(label.localName, 'div');
  assert.equal(label.previousElementSibling, remaining);
  assert.equal(label.nextElementSibling, rate);
  assert.equal(label.textContent, 'noch 2:44');
  assert.equal(label.title, 'Echte Restzeit bei 2× (Videozeit: 5:28)');
  assert.equal(label.style.display, '');
});

test('content: remaining time follows position and speed', async () => {
  const env = await loadContent();
  const { media, bar } = env.loaded();
  media.duration = 328;
  media.currentTime = 100;
  media.fire('timeupdate');
  assert.equal(env.label(bar).textContent, 'noch 1:54');
  media.currentTime = 0;
  media.fire('seeked');
  env.doc.userInput('click');
  media.playbackRate = 1.5; // the ratechange event updates the label
  env.doc.runTasks();
  assert.equal(env.label(bar).textContent, 'noch 3:39');
  assert.equal(env.label(bar).title, 'Echte Restzeit bei 1,5× (Videozeit: 5:28)');
});

test('content: remaining time rounds to seconds and shows hours', async () => {
  for (const [rate, duration, currentTime, text, videoTime] of [
    [2, 7450, 0, 'noch 1:02:05', '2:04:10'],
    [2, 7201, 0, 'noch 1:00:01', '2:00:01'],
    [1.25, 61, 0, 'noch 0:49', '1:01'],
    [0.5, 599, 0, 'noch 19:58', '9:59'],
    [4, 10, 9.5, 'noch 0:00', '0:01'],
    [3, 3600, 3599, 'noch 0:00', '0:01'],
  ]) {
    const env = await loadContent({ stored: { rate } });
    const { media, bar } = env.loaded();
    media.duration = duration;
    media.currentTime = currentTime;
    media.fire('timeupdate');
    const label = env.label(bar);
    assert.equal(label.textContent, text, `${duration} s at ${rate}x`);
    assert.ok(label.title.endsWith(`(Videozeit: ${videoTime})`), label.title);
  }
});

test('content: hides the remaining time at 1x, without a known duration and when off', async () => {
  const env = await loadContent({ stored: { rate: 1 } });
  const one = env.loaded();
  one.media.duration = 100;
  one.media.fire('timeupdate');
  assert.equal(env.label(one.bar).style.display, 'none', '1x');

  await env.write({ rate: 2 });
  assert.equal(env.label(one.bar).style.display, '', 'shown again at 2x');

  const unknown = env.loaded();
  unknown.media.fire('timeupdate'); // duration NaN before the metadata
  assert.equal(env.label(unknown.bar).style.display, 'none', 'NaN');
  unknown.media.duration = Infinity; // live stream
  unknown.media.fire('durationchange');
  assert.equal(env.label(unknown.bar).style.display, 'none', 'Infinity');

  await env.write({ enabled: false });
  assert.equal(env.label(one.bar).style.display, 'none', 'switched off');
});

test('content: label goes before the speed button, or at the end of the bar', async () => {
  const env = await loadContent();
  const noAnchor = env.loaded({ anchor: false });
  noAnchor.media.duration = 60;
  noAnchor.media.fire('timeupdate');
  assert.equal(env.label(noAnchor.bar).nextElementSibling, noAnchor.rate);

  const bare = env.loaded({ anchor: false, rateButton: false });
  bare.media.duration = 60;
  bare.media.fire('timeupdate');
  assert.equal(bare.bar.children.at(-1), env.label(bare.bar));
});

test('content: no label for media outside a Video.js player', async () => {
  const env = await loadContent();
  const { media } = env.loaded({ wrapper: false });
  media.duration = 60;
  assert.doesNotThrow(() => media.fire('timeupdate'));
  assert.equal(env.doc.querySelectorAll('.vturbo-remaining').length, 0);
  assert.equal(media.playbackRate, 2, 'the rate still applies');
});

test('content: one label per video, rebuilt when the player replaces its control bar', async () => {
  const env = await loadContent();
  const { media, player, bar } = env.loaded();
  media.duration = 120;
  for (let i = 0; i < 5; i++) media.fire('timeupdate');
  assert.equal(bar.querySelectorAll('.vturbo-remaining').length, 1);
  bar.remove();
  const newBar = div(env.doc, 'vjs-control-bar');
  newBar.append(div(env.doc, 'vjs-remaining-time vjs-control'));
  player.append(newBar);
  media.fire('timeupdate');
  assert.equal(newBar.querySelectorAll('.vturbo-remaining').length, 1);
  assert.equal(env.label(newBar).textContent, 'noch 1:00');
});

// ---------- consistency between manifest, popup, package.json and docs ----------

test('manifest: only the storage permission, content scripts on the AWS Academy hosts', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ['storage']);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.optional_permissions, undefined);
  assert.deepEqual(manifest.background.scripts, ['common.js', 'background.js']);
  assert.equal(manifest.content_scripts.length, 1);
  const [cs] = manifest.content_scripts;
  assert.deepEqual(cs.matches, ['https://awsacademy.instructure.com/*', 'https://*.contentcontroller.com/*']);
  assert.deepEqual(cs.js, ['common.js', 'content.js']);
  assert.deepEqual(cs.css, ['player.css']);
  assert.equal(cs.run_at, 'document_start');
  assert.equal(cs.all_frames, true);
  assert.equal(cs.match_about_blank, true);
  const { gecko } = manifest.browser_specific_settings;
  assert.equal(gecko.id, 'video-turbo@jevtic.dev');
  assert.equal(gecko.strict_min_version, '142.0');
  assert.deepEqual(gecko.data_collection_permissions, { required: ['none'] });
});

test('manifest: every referenced file exists', () => {
  const files = [
    ...Object.values(manifest.icons),
    ...manifest.background.scripts,
    ...manifest.content_scripts.flatMap((cs) => [...cs.js, ...cs.css]),
    manifest.action.default_popup,
    manifest.action.default_icon,
  ];
  for (const file of files) assert.ok(fs.existsSync(path.join(ROOT, file)), file);
});

test('popup: presets, slider and initial text match common.js', () => {
  const { TURBO } = loadCommon();
  const html = read('popup/popup.html');
  const presets = [...html.matchAll(/<button type="button" data-rate="([\d.]+)" aria-pressed="(true|false)">([^<]+)<\/button>/g)];
  assert.equal(presets.length, 8);
  for (const [, rate, pressed, text] of presets) {
    const value = Number(rate);
    assert.equal(text, TURBO.formatRate(value), `label of ${rate}`);
    assert.ok(value >= TURBO.MIN_RATE && value <= TURBO.MAX_RATE, `${rate} in range`);
    assert.equal(pressed === 'true', value === TURBO.DEFAULTS.rate, `aria-pressed of ${rate}`);
  }
  const slider = html.match(/<input type="range" id="rate" min="([\d.]+)" max="([\d.]+)" step="([\d.]+)" value="([\d.]+)">/);
  assert.ok(slider, 'slider present');
  assert.equal(Number(slider[1]), TURBO.MIN_RATE);
  assert.equal(Number(slider[2]), TURBO.MAX_RATE);
  assert.equal(Number(slider[3]), 0.05);
  assert.equal(Number(slider[4]), TURBO.DEFAULTS.rate);
  assert.match(html, new RegExp(`<output id="current" for="rate">${TURBO.formatRate(TURBO.DEFAULTS.rate)}</output>`));
});

test('repository: package.json, CHANGELOG and the READMEs match the manifest version', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.version, manifest.version);
  assert.equal(pkg.license, 'MIT');
  // lint, build and start run the same, exactly pinned web-ext.
  const webExt = ['lint', 'build', 'start'].map((name) => pkg.scripts[name].match(/^npx --yes web-ext@(\d+\.\d+\.\d+) \w+$/)?.[1]);
  assert.ok(webExt[0], 'web-ext pinned to an exact version');
  assert.deepEqual(webExt, [webExt[0], webExt[0], webExt[0]], 'same web-ext version in lint, build and start');
  assert.match(read('CHANGELOG.md'), new RegExp(`^## ${manifest.version.replaceAll('.', '\\.')} – \\d{4}-\\d{2}-\\d{2}$`, 'm'));
  for (const [file, badge] of [['README.md', 'Version'], ['README.en.md', 'version']]) {
    const text = read(file);
    assert.ok(text.includes(`img.shields.io/badge/${badge}-${manifest.version}-`), `${file}: version badge`);
    // Every "Version 1.2.3" / "version-1.2.3" in the README is the current one.
    const mentioned = [...text.matchAll(/\b[Vv]ersion[ -](\d+\.\d+\.\d+)\b/g)].map((m) => m[1]);
    assert.ok(mentioned.length > 0, `${file} names the version`);
    assert.deepEqual([...new Set(mentioned)], [manifest.version], `${file}: version mentions`);
  }
});

// The rows of every permissions table ("| Berechtigung | Wofür |" / "| Permission | Used for |"):
// the backticked value in the first column of each row.
function permissionTables(text) {
  const tables = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (!/^\| (Berechtigung|Permission) \|/.test(lines[i])) continue;
    const rows = [];
    for (let j = i + 2; j < lines.length && lines[j].startsWith('|'); j++) {
      const first = lines[j].split('|')[1];
      const value = first.match(/`([^`]+)`/);
      rows.push(value ? value[1] : first.trim());
    }
    tables.push(rows);
  }
  return tables;
}

test('docs: the permission tables in README, README.en and PRIVACY list exactly the permissions of the manifest', () => {
  const [cs] = manifest.content_scripts;
  const expected = [...manifest.permissions, ...cs.matches].sort();
  for (const [file, count] of [['README.md', 1], ['README.en.md', 1], ['PRIVACY.md', 2]]) {
    const text = read(file);
    const tables = permissionTables(text);
    assert.equal(tables.length, count, `${file}: number of permission tables`);
    for (const rows of tables) assert.deepEqual([...rows].sort(), expected, `${file}: rows of the permission table`);
    for (const notUsed of ['tabs', 'notifications', 'webRequest', 'cookies', 'history', '<all_urls>']) {
      assert.ok(!text.includes(`\`${notUsed}\``), `${file} does not claim ${notUsed}`);
    }
  }
});
