"""
End-to-end test of Video Turbo in a real Firefox (via Selenium/Marionette).

    python test/e2e/run_e2e.py                     all scenarios, headless
    python test/e2e/run_e2e.py --headed            watch it
    python test/e2e/run_e2e.py "--only=D player menu"

Needs Firefox 142+, `pip install -r test/e2e/requirements.txt` and geckodriver 0.36+ (Selenium
Manager finds or fetches geckodriver).

* The test copy of the extension (test/e2e/build/ext) differs from the shipped one in a
  single place: its content script also matches http://127.0.0.1/*, where the mock player
  is served.
* The mock player (test/e2e/mock) is a minimal stand-in for the Video.js player, with only
  the class names content.js relies on. It plays a silent WAV that this script generates;
  no media file is stored in the repository. Variants of its markup (no remaining-time
  element, no Video.js wrapper) are rewritten by the server before the page loads.
* The popup is the real one of the installed extension, opened in a tab. A click there goes
  through browser.storage to the content script, exactly as in daily use. WebDriver may not
  navigate to moz-extension:// pages, so the tab is opened from the browser chrome; that
  needs geckodriver 0.36+ with --allow-system-access (used by this test only).
* No check depends on sound output or on playback progressing: positions are set by seeking
  and play() has a time limit, so a CI runner without a sound device behaves like a desktop.

Every scenario gets a fresh Firefox profile, so no settings leak between scenarios.
"""
import http.server
import io
import json
import pathlib
import re
import shutil
import sys
import threading
import time
import urllib.parse
import wave

from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.firefox.options import Options
from selenium.webdriver.firefox.service import Service
from selenium.common.exceptions import WebDriverException
from urllib3.exceptions import ReadTimeoutError

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

HERE = pathlib.Path(__file__).resolve().parent
EXT_SRC = HERE.parent.parent  # the extension root
# Everything in the repository that is not part of the extension itself.
NOT_EXTENSION = shutil.ignore_patterns(
    "test", "docs", ".*", "*.md", "package.json", "package-lock.json", "web-ext-config.mjs",
    "web-ext-artifacts", "node_modules", "__pycache__", "venv", "*.log")
HEADLESS = "--headed" not in sys.argv
ONLY = [a.split("=", 1)[1] for a in sys.argv if a.startswith("--only=")]
ADDON_ID = "video-turbo@jevtic.dev"
ADDON_UUID = "6c1f2b0e-7d4a-4f3e-9b8a-2e5d0c4f1a77"  # fixed via extensions.webextensions.uuids
POPUP_URL = f"moz-extension://{ADDON_UUID}/popup/popup.html"
DURATION = 328  # seconds of silence: at 2x the label reads "noch 2:44", as in the screenshots

results = []


def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + (f"  [{detail}]" if detail else ""), flush=True)


def silent_wav(seconds, rate=8000):
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(1)  # 8-bit unsigned PCM: 0x80 is silence
        out.setframerate(rate)
        out.writeframes(b"\x80" * (seconds * rate))
    return buffer.getvalue()


MEDIA = silent_wav(DURATION)


def player_variant(query):
    """player.html with the markup changed before the page loads (not later by a script,
    which would race with the content script reading the page on start)."""
    html = (HERE / "mock" / "player.html").read_text(encoding="utf-8")
    params = urllib.parse.parse_qs(query)
    if params.get("anchor") == ["none"]:  # control bar without a remaining-time element
        html, count = re.subn(r'\n\s*<div [^>]*vjs-remaining-time[^>]*>[^<]*</div>', "", html)
        assert count == 1
    if params.get("plain") == ["1"]:  # the video sits in some other player, not in Video.js
        assert 'class="video-js"' in html
        html = html.replace('class="video-js"', 'class="other-player"')
    return html.encode("utf-8")


class Handler(http.server.SimpleHTTPRequestHandler):
    """Serves test/e2e/mock and the generated WAV (with byte ranges, so seeking works)."""

    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(HERE / "mock"), **k)

    def log_message(self, *a):
        pass

    def send_body(self, status, content_type, body, extra=()):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        for name, value in extra:
            self.send_header(name, value)
        self.end_headers()
        try:
            self.wfile.write(body)
        except OSError:  # Firefox often drops a media request once it has enough data
            pass

    def do_GET(self):
        path, _, query = self.path.partition("?")
        if path == "/player.html":
            return self.send_body(200, "text/html; charset=utf-8", player_variant(query))
        if path != "/media/tone.wav":
            return super().do_GET()
        match = re.fullmatch(r"bytes=(\d*)-(\d*)", self.headers.get("Range", ""))
        if not (match and (match.group(1) or match.group(2))):
            return self.send_body(200, "audio/wav", MEDIA, [("Accept-Ranges", "bytes")])
        end = len(MEDIA) - 1
        if match.group(1):
            start = int(match.group(1))
            end = min(int(match.group(2) or end), end)
        else:
            start = max(0, len(MEDIA) - int(match.group(2)))
        self.send_body(206, "audio/wav", MEDIA[start:end + 1],
                       [("Accept-Ranges", "bytes"), ("Content-Range", f"bytes {start}-{end}/{len(MEDIA)}")])


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
ORIGIN = f"http://127.0.0.1:{server.server_address[1]}"

# ---- test copy of the extension ----
ext = HERE / "build" / "ext"
if ext.exists():
    shutil.rmtree(ext)
shutil.copytree(EXT_SRC, ext, ignore=NOT_EXTENSION)
manifest = json.loads((ext / "manifest.json").read_text(encoding="utf-8"))
manifest["content_scripts"][0]["matches"].append("http://127.0.0.1/*")
(ext / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")


def wait_for(predicate, timeout, step=0.1):
    end = time.time() + timeout
    while time.time() < end:
        value = predicate()
        if value:
            return value
        time.sleep(step)
    return predicate()


def new_driver():
    opts = Options()
    if HEADLESS:
        opts.add_argument("-headless")
    opts.set_preference("extensions.webextensions.uuids", json.dumps({ADDON_ID: ADDON_UUID}))
    opts.set_preference("media.autoplay.default", 0)  # allow play() without a user gesture
    opts.set_preference("media.autoplay.blocking_policy", 0)
    driver = webdriver.Firefox(options=opts, service=Service(service_args=["--allow-system-access"]))
    driver.set_window_size(1100, 800)
    driver.install_web_extension(str(ext), permanent=False)  # temporary, like about:debugging
    return driver


# A browser that hangs or crashes (a WebDriver error, a driver call that times out) gets one
# more try with a fresh profile, so a slow CI runner does not fail the run. Failed checks are
# never retried, and the checks of the aborted attempt are discarded.
BROWSER_ERRORS = (WebDriverException, ReadTimeoutError)


def scenario(name):
    def wrap(fn):
        if ONLY and name not in ONLY:
            return fn
        for attempt in (1, 2):
            retry = " (second try after a browser error)" if attempt == 2 else ""
            print(f"\n--- {name}{retry}", flush=True)
            first_check = len(results)
            driver = None
            try:
                driver = new_driver()
                fn(driver)
                break
            except BROWSER_ERRORS as error:
                if attempt == 1:
                    print(f"browser error, trying once more: {repr(error)[:200]}", flush=True)
                    del results[first_check:]
                    continue
                check(f"{name}: ran without error", False, repr(error)[:300])
            except Exception as error:  # a crash in a scenario is a failed check, not an aborted run
                check(f"{name}: ran without error", False, repr(error)[:300])
                break
            finally:
                if driver:
                    try:
                        driver.quit()
                    except Exception:  # the browser may already be gone after a crash
                        pass
        return fn
    return wrap


# ---- helpers for the mock player ----
def js(driver, code, *args):
    return driver.execute_script(code, *args)


def open_player(driver, query=""):
    driver.get(f"{ORIGIN}/player.html{query}")
    if not wait_for(lambda: js(driver, "return window.mock && mock.ready()"), 10):
        raise RuntimeError("mock player did not load its media")


def play(driver):
    return js(driver, "return mock.play()")


def rates(driver, media="video"):
    return js(driver, "return mock.rates(arguments[0])", media)


def rate_is(driver, expected, media="video", timeout=3):
    """Waits until playbackRate and defaultPlaybackRate both equal `expected`."""
    ok = wait_for(lambda: all(abs(r - expected) < 0.001 for r in rates(driver, media)), timeout)
    return bool(ok), rates(driver, media)


LABEL_JS = """
const label = document.querySelector('.vturbo-remaining');
if (!label) return null;
const style = getComputedStyle(label);
return {
  text: label.textContent, title: label.title, display: style.display, color: style.color,
  prev: label.previousElementSibling ? label.previousElementSibling.className : null,
  next: label.nextElementSibling ? label.nextElementSibling.className : null,
};
"""


def label(driver):
    return js(driver, LABEL_JS)


def label_text_is(driver, text, timeout=3):
    found = wait_for(lambda: (label(driver) or {}).get("text") == text, timeout)
    return bool(found), label(driver)


def click_menu(driver, rate):
    driver.find_element(By.CSS_SELECTOR, f'.vjs-menu-item[data-rate="{rate}"]').click()


# ---- helpers for the real popup ----
def open_popup(driver):
    before = set(driver.window_handles)
    with driver.context(driver.CONTEXT_CHROME):
        driver.execute_script(
            "gBrowser.selectedTab = gBrowser.addTab(arguments[0], "
            "{ triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });", POPUP_URL)
    handle = wait_for(lambda: next(iter(set(driver.window_handles) - before), None), 5)
    if not handle:
        raise RuntimeError("popup tab did not open")
    driver.switch_to.window(handle)
    if not wait_for(lambda: driver.find_element(By.ID, "current").text.endswith("×"), 5):
        raise RuntimeError("popup did not render")
    return handle


def popup_click(driver, selector):
    driver.find_element(By.CSS_SELECTOR, selector).click()
    time.sleep(0.3)  # storage write + onChanged in the other tab


def badge(driver):
    """Badge text and title of the toolbar button, read from the popup tab."""
    return js(driver, "return Promise.all([browser.action.getBadgeText({}), browser.action.getTitle({})])")


def badge_is(driver, text, title, timeout=3):
    ok = wait_for(lambda: badge(driver) == [text, title], timeout)
    return bool(ok), badge(driver)


# ---------------------------------------------------------------------------
@scenario("A rate applied on load and play")
def _(driver):
    open_player(driver)
    ok, got = rate_is(driver, 2)
    check("A: 2x as soon as the video has loaded, before play", ok, str(got))
    result = play(driver)
    check("A: video plays", result == "ok", result)
    check("A: play event seen", "play" in js(driver, "return mock.events"), str(js(driver, "return mock.events")))
    ok, got = rate_is(driver, 2)
    check("A: playbackRate and defaultPlaybackRate are 2 while playing", ok, str(got))
    shown = js(driver, "return document.getElementById('rate-value').textContent")
    check("A: the player's own speed button shows 2x", shown == "2x", shown)
    ok, got = rate_is(driver, 2, "audio")
    check("A: <audio> elements are sped up too", ok, str(got))
    later = js(driver, "return mock.addVideo()")
    ok, got = rate_is(driver, 2, "later")
    check("A: a video the player adds later gets 2x", ok, f"at loadedmetadata {later}, now {got}")


@scenario("B speed button catches up after a late start")
def _(driver):
    open_player(driver, "?late=1")
    time.sleep(0.6)  # the button starts listening 300 ms after the metadata
    before = js(driver, "return document.getElementById('rate-value').textContent")
    check("B: button missed the early ratechange (still 1x)", before == "1x", before)
    play(driver)
    shown = wait_for(lambda: js(driver, "return document.getElementById('rate-value').textContent") == "2x", 3)
    check("B: repeated ratechange on play brings the button to 2x", shown,
          js(driver, "return document.getElementById('rate-value').textContent"))


@scenario("C real remaining time")
def _(driver):
    open_player(driver)
    js(driver, "return mock.seek(0)")
    ok, info = label_text_is(driver, "noch 2:44")
    check("C: 'noch 2:44' for 5:28 at 2x", ok, str(info))
    if info:
        check("C: title explains it", info["title"] == "Echte Restzeit bei 2× (Videozeit: 5:28)", info["title"])
        check("C: right after the player's remaining time", "vjs-remaining-time" in (info["prev"] or ""), str(info["prev"]))
        check("C: before the speed button", "vjs-playback-rate" in (info["next"] or ""), str(info["next"]))
        check("C: styled by player.css (green)", info["color"] == "rgb(198, 244, 50)", info["color"])
        check("C: visible", info["display"] != "none", info["display"])
    js(driver, "return mock.seek(100)")
    ok, info = label_text_is(driver, "noch 1:54")
    check("C: follows the position (228 s left at 2x)", ok, str(info))
    click_menu(driver, "1.5")
    ok, info = label_text_is(driver, "noch 2:32")
    check("C: follows the speed (1.5x from the player menu)", ok, str(info))
    click_menu(driver, "1")
    hidden = wait_for(lambda: (label(driver) or {}).get("display") == "none", 3)
    check("C: hidden at 1x", hidden, str(label(driver)))

    open_player(driver, "?anchor=none")
    js(driver, "return mock.seek(0)")
    ok, info = label_text_is(driver, "noch 2:44")
    check("C: without a remaining-time element it sits before the speed button",
          ok and "vjs-play-control" in (info["prev"] or "") and "vjs-playback-rate" in (info["next"] or ""), str(info))

    open_player(driver, "?plain=1")
    js(driver, "return mock.seek(0)")
    time.sleep(0.5)
    ok, got = rate_is(driver, 2)
    check("C: outside a Video.js player: 2x but no label", ok and label(driver) is None, f"{got} {label(driver)}")


@scenario("D player menu choice respected")
def _(driver):
    open_player(driver)
    play(driver)
    click_menu(driver, "1.5")
    time.sleep(1.5)
    ok, got = rate_is(driver, 1.5, timeout=0)
    check("D: 1.5x picked in the player menu is kept", ok, str(got))
    result = js(driver, "return mock.switchSource()")
    time.sleep(0.5)
    ok, got = rate_is(driver, 1.5, timeout=0)
    check("D: kept across a quality switch (new source)", ok and result == "ok", f"{got} {result}")
    time.sleep(1.2)  # well past the one-second window after the click
    js(driver, "mock.reset(1)")
    ok, got = rate_is(driver, 1.5)
    check("D: a reset by the player goes back to 1.5x, not 2x", ok, str(got))
    driver.refresh()
    wait_for(lambda: js(driver, "return window.mock && mock.ready()"), 10)
    play(driver)
    ok, got = rate_is(driver, 2)
    check("D: the next video (a reloaded page) starts at 2x again", ok, str(got))


@scenario("E player-initiated reset restored")
def _(driver):
    open_player(driver)
    play(driver)
    time.sleep(0.5)
    js(driver, "mock.reset(1)")
    ok, got = rate_is(driver, 2)
    check("E: playbackRate reset by the page is put back to 2x", ok, str(got))
    js(driver, "mock.resetDefault(1)")
    ok, got = rate_is(driver, 2)
    check("E: defaultPlaybackRate reset by the page is put back to 2x", ok, str(got))

    open_player(driver)
    play(driver)
    time.sleep(0.5)
    fight = js(driver, "return mock.fight(3000, 25)")
    check("E: a page that keeps resetting gets exactly 20 corrections, then is left alone",
          fight["corrected"] == 20 and fight["rate"] == 1, str(fight))
    js(driver, "mock.pause()")
    time.sleep(0.3)
    driver.find_element(By.ID, "play").click()  # a real (trusted) click, as a user resumes
    ok, got = rate_is(driver, 2)
    check("E: after the fight, a click on Play sets 2x again while the page stays quiet", ok, str(got))


@scenario("F popup change applied live")
def _(driver):
    open_player(driver)
    play(driver)
    player = driver.current_window_handle
    popup = open_popup(driver)
    check("F: popup shows 2x", driver.find_element(By.ID, "current").text == "2×", driver.find_element(By.ID, "current").text)
    ok, got = badge_is(driver, "2×", "Video Turbo: 2×")
    check("F: badge 2x", ok, str(got))

    popup_click(driver, '[data-rate="1.5"]')
    ok, got = badge_is(driver, "1,5×", "Video Turbo: 1,5×")
    check("F: badge follows the popup (1,5x)", ok, str(got))
    driver.switch_to.window(player)
    ok, got = rate_is(driver, 1.5)
    check("F: the playing video switches to 1.5x at once", ok, str(got))
    js(driver, "return mock.seek(0)")
    ok, info = label_text_is(driver, "noch 3:39")
    check("F: remaining time recalculated (5:28 at 1.5x)", ok, str(info))

    driver.switch_to.window(popup)
    popup_click(driver, '[data-rate="1.75"]')
    ok, got = badge_is(driver, "1,75", "Video Turbo: 1,75×")
    check("F: badge without × when it would not fit (1,75)", ok, str(got))
    driver.switch_to.window(player)
    ok, got = rate_is(driver, 1.75)
    check("F: video at 1.75x", ok, str(got))

    click_menu(driver, "1")
    time.sleep(1.2)
    ok, got = rate_is(driver, 1, timeout=0)
    check("F: 1x picked in the player menu is kept", ok, str(got))
    driver.switch_to.window(popup)
    popup_click(driver, '[data-rate="3"]')
    driver.switch_to.window(player)
    ok, got = rate_is(driver, 3)
    check("F: a popup change replaces the player choice (3x)", ok, str(got))


@scenario("G disabled mode")
def _(driver):
    open_player(driver)
    play(driver)
    js(driver, "return mock.seek(0)")
    player = driver.current_window_handle
    popup = open_popup(driver)
    popup_click(driver, ".switch")
    status = driver.find_element(By.ID, "status").text
    check("G: popup says it is off", status == "Aus: Videos laufen in normaler Geschwindigkeit.", status)
    ok, got = badge_is(driver, "", "Video Turbo: aus")
    check("G: badge empty, title 'aus'", ok, str(got))
    driver.switch_to.window(player)
    ok, got = rate_is(driver, 1)
    check("G: the playing video goes back to 1x", ok, str(got))
    hidden = wait_for(lambda: (label(driver) or {}).get("display") == "none", 3)
    check("G: remaining time hidden", hidden, str(label(driver)))
    js(driver, "mock.reset(1.25)")
    time.sleep(0.5)
    got = rates(driver)
    check("G: the page's own speed is left alone", got[0] == 1.25, str(got))
    driver.refresh()
    wait_for(lambda: js(driver, "return window.mock && mock.ready()"), 10)
    play(driver)
    time.sleep(0.5)
    ok, got = rate_is(driver, 1, timeout=0)
    check("G: a new video stays at 1x", ok, str(got))

    driver.switch_to.window(popup)
    popup_click(driver, ".switch")
    ok, got = badge_is(driver, "2×", "Video Turbo: 2×")
    check("G: switched on again: badge 2x", ok, str(got))
    driver.switch_to.window(player)
    ok, got = rate_is(driver, 2)
    check("G: switched on again: video at 2x at once", ok, str(got))


@scenario("H nested and about:blank frames")
def _(driver):
    driver.get(f"{ORIGIN}/frames.html")
    driver.switch_to.frame("outer")
    driver.switch_to.frame("inner")
    wait_for(lambda: js(driver, "return window.mock && mock.ready()"), 10)
    play(driver)
    ok, got = rate_is(driver, 2)
    check("H: video two iframes deep at 2x (all_frames)", ok, str(got))
    driver.switch_to.default_content()
    driver.switch_to.frame("blank")
    blank = "const v = document.getElementById('blank-video'); return [v.playbackRate, v.defaultPlaybackRate];"
    ok = wait_for(lambda: js(driver, blank) == [2, 2], 5)
    check("H: video in an about:blank frame at 2x (match_about_blank)", ok, str(js(driver, blank)))


@scenario("I player that resets the rate shortly after it starts")
def _(driver):
    # Documents the behaviour of version 1.2.1 (docs/ARCHITEKTUR.md, "Bekannte Grenzen"):
    # a rate change within one second of any real input in the frame counts as the user's
    # choice, including a reset the player makes 100 ms after a click on Play.
    # (A reset inside the player's own 'play' handler is undone by 'playing' first.)
    open_player(driver, "?resetafterplay=100")
    result = play(driver)
    time.sleep(0.5)
    ok, got = rate_is(driver, 2)
    check("I: a script-started play: the player's reset is corrected to 2x", ok and result == "ok", f"{got} {result}")
    js(driver, "mock.pause()")
    time.sleep(1.2)  # no input so far; keep clear of the one-second window anyway
    driver.find_element(By.ID, "play").click()
    time.sleep(1.5)
    ok, got = rate_is(driver, 1, timeout=0)
    check("I: known limitation: a reset 100 ms after a click on Play stays at 1x", ok, str(got))
    js(driver, "mock.reset(1.25)")  # more than a second after the click: an ordinary reset
    ok, got = rate_is(driver, 1)
    check("I: known limitation: 1x is now held like a choice in the player menu", ok, str(got))
    click_menu(driver, "2")
    time.sleep(1.2)
    ok, got = rate_is(driver, 2, timeout=0)
    check("I: picking 2x in the player menu fixes it", ok, str(got))


server.shutdown()

failed = [r for r in results if not r[1]]
print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
for name, _, detail in failed:
    print("  FAILED:", name, detail)
sys.exit(1 if failed else 0)
