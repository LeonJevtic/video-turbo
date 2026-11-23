<div align="center">

<img src="icons/icon.svg" alt="Video Turbo icon: two arrows pointing right" width="96" height="96">

# Video Turbo

for AWS Academy

**Course videos play faster automatically, and the player shows how much longer the video really takes.**

[![CI](https://github.com/LeonJevtic/video-turbo/actions/workflows/ci.yml/badge.svg)](https://github.com/LeonJevtic/video-turbo/actions/workflows/ci.yml)
[![Version 1.2.1](https://img.shields.io/badge/version-1.2.1-4d7c0f)](CHANGELOG.md)
![Firefox 142+](https://img.shields.io/badge/Firefox-142%2B-e66000)
[![Data collection: none](https://img.shields.io/badge/data%20collection-none-2ea44f)](PRIVACY.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Installation](#installation) · [Usage](#usage) · [Privacy](#privacy-and-permissions) · [Development](#development) · [Contributing](CONTRIBUTING.md#english) · [Deutsch](README.md)

</div>

> **Unofficial, not affiliated with Amazon Web Services (or Vocareum).** Video Turbo is a private open-source project and is not endorsed by AWS, Instructure (Canvas) or Rustici Software.

## Screenshots

The extension's interface is in German; the screenshots are the ones submitted for the add-on listing.

<p align="center"><img src="docs/images/1-automatisch-2x.png" width="100%" alt="Video player with a “2×” badge on the toolbar icon; next to the player's remaining time “-5:28” a green “noch 2:44” shows the real remaining time at 2x"></p>

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/images/2-popup.png" alt="Popup with a large “2×”, eight steps from 1x to 4x, a fine slider and an on/off switch"><br><sub>Pick the speed in the popup</sub></td>
    <td width="50%" align="center"><img src="docs/images/3-player-menue.png" alt="The player's speed menu with 1.5x selected; the real remaining time reads “noch 3:39”"><br><sub>A choice in the player's menu stays for that video</sub></td>
  </tr>
</table>

## Features

- **2x automatically:** every course video starts at the configured speed right away, without a click. This includes the nested iframes that host the Video.js player of the course content, and `<audio>` elements.
- **Any speed you like:** eight steps from 1x to 4x and a fine slider from 0.25x to 4x in steps of 0.05. Changes apply at once, also to videos that are already playing.
- **Real remaining time in the player:** next to the player's remaining time (`-5:28`) a green label shows how long the video really takes at the current speed (`noch 2:44`, German for "2:44 left"). Its tooltip adds the video time. The label is hidden at 1x.
- **Your choice in the player counts:** pick a speed in the player's own speed menu and it stays for that video, even after a quality switch. The next video (a new course page) starts at the default speed again.
- **Keeps the speed:** when the player resets the speed on its own, the extension restores it. Against a page that keeps resetting, it gives up after 20 corrections within 5 seconds instead of fighting forever.
- **Toolbar badge:** shows the configured speed; empty means off.
- **One switch:** when off, the videos the extension sped up go back to 1x; all other videos keep their speed, and the remaining time is hidden.
- **Tells you when access is missing:** if Firefox has taken away the extension's access to the sites, the popup says so and offers to grant it again.
- **Lean:** only the `storage` permission, no network requests, no data collection, no dependencies.

## Installation

### From addons.mozilla.org

**[Video Turbo on addons.mozilla.org](https://addons.mozilla.org/firefox/addon/video-turbo/)**

Version 1.2.1 has been submitted and is waiting for Mozilla's review. The listing goes live once it has been approved; until then, use the temporary installation.

### Temporary (to try it out or to develop)

1. Clone the repository, or download it as a ZIP and unpack it.
2. Open `about:debugging#/runtime/this-firefox` in Firefox.
3. Click **Load Temporary Add-on…** and select the file `manifest.json`.

The add-on stays installed until Firefox restarts. Alternatively, `npm start` launches a separate Firefox profile with the extension.

### Signing your own build

Release versions of Firefox only permanently install extensions signed by Mozilla. To sign your own build (for example via **On your own** in the [Developer Hub](https://addons.mozilla.org/developers/) or with `web-ext sign`), you need **your own add-on ID**: change `browser_specific_settings.gecko.id` in `manifest.json` to an address of your own, such as `video-turbo@example.com`. The ID `video-turbo@jevtic.dev` belongs to the listing on addons.mozilla.org. Never commit signing credentials to the repository.

Firefox for Android has not been tested.

## Usage

- Open a video in AWS Academy and play it: it runs at 2x right away.
- Click the toolbar icon to open the popup: pick a speed or switch the extension off. If the icon is not in the toolbar, pin it from the puzzle-piece menu.
- The badge on the icon shows the configured speed; where space is short, without the "×" (`1,75`). Empty means off.
- In the player, the green label next to the normal remaining time shows the real remaining time, for example `noch 2:44` instead of `-5:28` at 2x.
- For a difficult part, pick 1x in the player's speed menu: that choice applies to the video until you change something in the popup or open a new course page.

## How it works

```mermaid
flowchart LR
  P["Popup<br>speed, on/off"] -- "storage.local.set" --> S[("browser.storage.local<br>enabled, rate")]
  S -- "storage.onChanged" --> C["content.js<br>in every frame of the course pages"]
  S -- "storage.onChanged" --> B["background.js<br>toolbar badge"]
  C -- "playbackRate and real remaining time" --> V["Video.js player"]
```

The videos play in a Video.js player (Rustici Content Controller), nested in iframes under `*.contentcontroller.com`. The content script runs from `document_start` in all of these frames. It listens to the media events of every `<video>` and `<audio>` element, sets `playbackRate` and `defaultPlaybackRate`, and restores the speed when the player resets it. A speed change shortly after a real click or key press counts as a choice in the player's menu and is kept. The only channel between popup, content script and badge is `browser.storage.local`; the parts never send each other messages.

Details, design decisions and the testing strategy are in [docs/ARCHITEKTUR.md](docs/ARCHITEKTUR.md) (German).

## Privacy and permissions

Video Turbo collects no data and sends nothing to the internet. The manifest declares `data_collection_permissions: none`, which Firefox shows during installation.

| Permission | Used for |
|---|---|
| `storage` | stores exactly two settings on this device: `enabled` (on or off) and `rate` (speed) in `browser.storage.local`, not synced |
| Access to `https://awsacademy.instructure.com/*` | content script on every page of this domain (the AWS Academy course pages): set the speed of videos |
| Access to `https://*.contentcontroller.com/*` | content script on every page of this domain (Rustici Content Controller, which serves the Video.js player of the course content): set the speed, show the real remaining time |

There are no other permissions: no access to tabs, history, cookies or other sites, and no network requests. On these two domains the content script runs in every frame, including empty `about:blank` frames. It only reads the state of media elements (speed, duration, position) and adds one element with the remaining time to the player's control bar. It does not read texts, course content or names.

The course platform's player may include the playback speed in its own learning records (xAPI); the extension has no influence on that.

See [PRIVACY.md](PRIVACY.md#english) for more.

## Troubleshooting

- **The popup shows "Zugriff erlauben" (grant access):** Firefox has taken away the extension's access to the sites. Click the button and confirm, or turn the access to both sites back on in the permissions tab of Video Turbo in `about:addons`.
- **The video does not get faster:** does the badge show a speed? Empty means off. Then open the console with F12 and start the video. If the extension is running, it logs `[Video Turbo] 2× aktiv in https://…` once in every frame that contains a video. If that message is missing for the frame with the video, the player is on another domain: please open an [issue](https://github.com/LeonJevtic/video-turbo/issues/new/choose) with that domain (just the domain, not the full address).
- **Adding a domain yourself (temporary installation):** add it to `content_scripts.matches` in `manifest.json`, then **remove and load** the temporary add-on again in `about:debugging`. "Reload" alone is not enough, otherwise Firefox does not grant access to the new domain.
- **The speed jumps back to the popup setting:** that happens when the player changes it on its own. A choice in the player's speed menu, on the other hand, stays for the video.
- **The video stays at 1x after it starts:** if the player resets the speed itself within one second of a click or key press (for example on Play), the extension may take that for your choice in the player's menu and then leaves the speed as it is. To fix it, pick the speed you want in the player's speed menu.
- **The page keeps resetting the speed:** the extension cannot win against such a page: after 20 corrections within 5 seconds it stops, so that the page does not hang. Please open an [issue](https://github.com/LeonJevtic/video-turbo/issues/new/choose) with the domain.
- **The real remaining time is missing:** it only appears in Video.js players with a control bar, once the video's duration is known, and not at 1x.

## Development

Requirements: [Node.js](https://nodejs.org/) 22 or newer, Firefox 142 or newer and, for the Firefox tests, Python 3.10+ with `pip install -r test/e2e/requirements.txt` (Selenium at a fixed version) and geckodriver 0.36 or newer (Selenium Manager fetches it if none is on PATH). There are no npm packages; `npx` fetches a fixed version of `web-ext` when needed.

```bash
npm test               # unit tests (node:test): settings, badge, content script, manifest
npm run test:e2e       # end-to-end tests in Firefox with a test player (headless)
npm run test:popup     # popup with a stubbed API, light and dark, screenshots in test/e2e/build/shots
npm run lint           # web-ext lint
npm run build          # package in web-ext-artifacts/video-turbo-<version>.zip
npm run check:package  # checks that the package holds only the extension and LICENSE
npm start              # launch Firefox with the extension (web-ext run)
```

To watch the end-to-end tests, run `npm run test:e2e -- --headed`. Where `python` is not Python 3, call the scripts directly, e.g. `python3 test/e2e/run_e2e.py`.

```text
video-turbo/
├── manifest.json        Manifest V3: storage permission, content script in all frames
├── common.js            settings: defaults, validation, loading, "1,75×" formatting
├── background.js        badge and title of the toolbar icon
├── content.js           set and keep the speed, real remaining time in the player
├── player.css           look of the real remaining time
├── popup/               popup: steps, fine slider, switch, notice when access is missing
├── icons/icon.svg       icon
├── test/
│   ├── unit.test.js     unit tests with a mocked browser API and a small fake DOM
│   ├── check_package.py check of the built package
│   └── e2e/             Firefox tests (Selenium), test player, popup check
├── docs/                architecture (German) and screenshots
└── web-ext-config.mjs   what goes into the package
```

CI runs the unit tests, `web-ext lint`, the build with the package check and the Firefox tests on every push to `main` and every pull request. See [CONTRIBUTING.md](CONTRIBUTING.md#english) for how to contribute and [CHANGELOG.md](CHANGELOG.md) (German) for changes. Code comments are in English, the documentation is in German first.

## License and trademarks

MIT, see [LICENSE](LICENSE). Developed by [LeonJevtic](https://github.com/LeonJevtic). For the Learner Lab there is the sister project [Lab-Alarm](https://github.com/LeonJevtic/lab-alarm).

AWS, AWS Academy and Vocareum are trademarks of their respective owners; AWS and AWS Academy are trademarks of Amazon.com, Inc. or its affiliates. Canvas is a trademark of Instructure, Inc. All names are used only to describe what the extension is for. Video Turbo is unofficial and uses none of these brands' logos.
