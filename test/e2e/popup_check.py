"""
Renders the real popup (HTML, CSS, JS) with a stubbed browser API in Firefox, light and dark,
checks texts, states and interactions, and saves screenshots to test/e2e/build/shots.

    python test/e2e/popup_check.py
    python test/e2e/popup_check.py --headed

Needs Firefox and `pip install -r test/e2e/requirements.txt`. The stub replaces browser.storage.local,
browser.permissions and browser.runtime.getManifest (which returns the real manifest.json),
so states that are hard to reach in a real profile (revoked site access, broken stored
values) can be checked too. The end-to-end test (run_e2e.py) covers the real popup.
"""
import http.server
import json
import pathlib
import shutil
import sys
import threading
import time
import urllib.parse

from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.firefox.options import Options

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

HERE = pathlib.Path(__file__).resolve().parent
EXT_SRC = HERE.parent.parent  # the extension root
NOT_EXTENSION = shutil.ignore_patterns(
    "test", "docs", ".*", "*.md", "package.json", "package-lock.json", "web-ext-config.mjs",
    "web-ext-artifacts", "node_modules", "__pycache__", "venv", "*.log")
HEADLESS = "--headed" not in sys.argv
OUT = HERE / "build" / "shots"
root = HERE / "build" / "popup-site"
if root.exists():
    shutil.rmtree(root)
shutil.copytree(EXT_SRC, root, ignore=NOT_EXTENSION)
OUT.mkdir(parents=True, exist_ok=True)

MANIFEST = json.loads((EXT_SRC / "manifest.json").read_text(encoding="utf-8"))
ORIGINS = list(dict.fromkeys(m for cs in MANIFEST["content_scripts"] for m in cs["matches"]))

STUB = """
(() => {
  const manifest = MANIFEST;
  const query = new URLSearchParams(location.search);
  const local = JSON.parse(query.get('stored') || '{}');
  let granted = query.get('perm') !== '0';
  const added = [];
  const removed = [];
  window.__test = {
    saved: [], contains: [], requested: [],
    listeners: () => [added.length, removed.length],
    // Firefox takes the site access away while the popup is open.
    revoke() { granted = false; for (const fn of removed) fn({ origins: [] }); },
  };
  window.browser = {
    runtime: { getManifest: () => structuredClone(manifest) },
    storage: {
      local: {
        get: async (defaults) => ({ ...defaults, ...local }),
        set: async (items) => { Object.assign(local, items); window.__test.saved.push({ ...items }); },
      },
    },
    permissions: {
      contains: async (permissions) => { window.__test.contains.push(permissions); return granted; },
      request: async (permissions) => {
        window.__test.requested.push(permissions);
        granted = query.get('grant') !== '0';
        return granted;
      },
      onAdded: { addListener: (fn) => added.push(fn) },
      onRemoved: { addListener: (fn) => removed.push(fn) },
    },
  };
})();
""".replace("MANIFEST", json.dumps(MANIFEST, ensure_ascii=False))
(root / "popup" / "stub.js").write_text(STUB, encoding="utf-8")
html = (root / "popup" / "popup.html").read_text(encoding="utf-8")
html = html.replace('<script src="../common.js"></script>',
                    '<script src="stub.js"></script>\n  <script src="../common.js"></script>')
assert "stub.js" in html
(root / "popup" / "harness.html").write_text(html, encoding="utf-8")

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(root), **k)

    def log_message(self, *a):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{server.server_address[1]}/popup/harness.html"

failures = []
checks = 0


def check(name, ok, detail=""):
    global checks
    checks += 1
    print(("PASS " if ok else "FAIL ") + name + (f"  [{detail}]" if detail else ""), flush=True)
    if not ok:
        failures.append(f"{name} [{detail}]")


def wait_for(predicate, timeout=3, step=0.05):
    end = time.time() + timeout
    while time.time() < end:
        value = predicate()
        if value:
            return value
        time.sleep(step)
    return predicate()


STATE_JS = """
return {
  current: document.getElementById('current').textContent,
  status: document.getElementById('status').textContent,
  enabled: document.getElementById('enabled').checked,
  off: document.body.classList.contains('off'),
  slider: document.getElementById('rate').value,
  pressed: [...document.querySelectorAll('[data-rate][aria-pressed="true"]')].map((b) => b.dataset.rate),
  banner: !document.getElementById('permission').hidden,
  saved: window.__test.saved,
};
"""
ON = "Videos starten automatisch mit dieser Geschwindigkeit."
OFF = "Aus: Videos laufen in normaler Geschwindigkeit."


def open_popup(driver, stored=None, **params):
    query = {"stored": json.dumps(stored or {}), **params}
    driver.get(f"{BASE}?{urllib.parse.urlencode(query)}")
    wait_for(lambda: driver.execute_script("return document.getElementById('current').textContent.endsWith('×')"))
    time.sleep(0.2)
    return driver.execute_script(STATE_JS)


def state(driver):
    return driver.execute_script(STATE_JS)


for theme in ("light", "dark"):
    opts = Options()
    if HEADLESS:
        opts.add_argument("-headless")
    # 0 = dark, 1 = light for prefers-color-scheme in web content
    opts.set_preference("layout.css.prefers-color-scheme.content-override", 0 if theme == "dark" else 1)
    opts.set_preference("ui.prefersReducedMotion", 1)  # no transitions in the screenshots
    driver = webdriver.Firefox(options=opts)
    driver.set_window_size(420, 760)
    try:
        print(f"\n--- {theme}")
        shots = [
            ("on-2x", {}, {}),
            ("on-1-75x", {"rate": 1.75}, {}),
            ("off", {"enabled": False, "rate": 1.5}, {}),
            ("no-access", {}, {"perm": "0"}),
        ]
        for name, stored, params in shots:
            s = open_popup(driver, stored, **params)
            overflow = driver.execute_script(
                "const right = document.body.getBoundingClientRect().right;"
                "return [...document.querySelectorAll('body *')].some((el) => el.getBoundingClientRect().right > right + 0.5)")
            check(f"{theme} {name}: nothing sticks out sideways", not overflow)
            driver.find_element(By.TAG_NAME, "body").screenshot(str(OUT / f"{theme}-{name}.png"))

        open_popup(driver)
        color = driver.execute_script("return getComputedStyle(document.getElementById('current')).color")
        expected = "rgb(198, 244, 50)" if theme == "dark" else "rgb(77, 124, 15)"
        check(f"{theme}: accent colour of the big number", color == expected, color)
        if theme == "dark":
            continue  # the behaviour does not depend on the theme

        # ---- texts and states (light run only) ----
        s = open_popup(driver)
        check("default: 2× and the 'on' text", s["current"] == "2×" and s["status"] == ON, f"{s['current']} | {s['status']}")
        check("default: switch on, slider at 2, only the 2× preset pressed",
              s["enabled"] and not s["off"] and s["slider"] == "2" and s["pressed"] == ["2"], str(s))
        check("default: no access banner", not s["banner"])
        contains = driver.execute_script("return window.__test.contains")
        check("asks Firefox for exactly the content-script sites",
              bool(contains) and contains[0] == {"origins": ORIGINS}, str(contains))
        check("listens for granted and revoked access",
              driver.execute_script("return window.__test.listeners()") == [1, 1])
        disclaimer = driver.find_element(By.CSS_SELECTOR, ".disclaimer").text
        check("shows the unofficial notice", disclaimer == "Inoffiziell, nicht mit Amazon Web Services verbunden.", disclaimer)

        s = open_popup(driver, {"rate": 1.75})
        check("stored 1.75: '1,75×', preset and slider follow",
              s["current"] == "1,75×" and s["pressed"] == ["1.75"] and s["slider"] == "1.75", str(s))
        s = open_popup(driver, {"rate": 0.1})
        check("stored 0.1: clamped to '0,25×', no preset pressed",
              s["current"] == "0,25×" and s["pressed"] == [] and s["slider"] == "0.25", str(s))
        s = open_popup(driver, {"rate": 99, "enabled": "yes"})
        check("broken stored values: '4×' and on", s["current"] == "4×" and s["enabled"] and s["pressed"] == ["4"], str(s))
        s = open_popup(driver, {"enabled": False, "rate": 1.5})
        check("stored off: switch off, 'Aus' text, rate still shown",
              not s["enabled"] and s["off"] and s["status"] == OFF and s["current"] == "1,5×", str(s))

        # ---- interactions ----
        driver.find_element(By.CSS_SELECTOR, '[data-rate="1.25"]').click()
        s = wait_for(lambda: (lambda st: st if st["saved"] else None)(state(driver)))
        check("preset while off: saves the rate and switches on",
              s["saved"][-1] == {"enabled": True, "rate": 1.25} and not s["off"] and s["current"] == "1,25×", str(s))
        driver.find_element(By.CSS_SELECTOR, ".switch").click()
        s = wait_for(lambda: (lambda st: st if len(st["saved"]) >= 2 else None)(state(driver)))
        check("switch: saves enabled false, shows 'Aus'",
              s["saved"][-1] == {"enabled": False, "rate": 1.25} and s["status"] == OFF and s["off"], str(s))

        open_popup(driver)
        slider = driver.find_element(By.ID, "rate")
        slider.send_keys(Keys.ARROW_RIGHT)
        s = wait_for(lambda: (lambda st: st if st["saved"] else None)(state(driver)))
        check("slider: one step right saves 2.05 and shows '2,05×'",
              s["saved"][-1] == {"enabled": True, "rate": 2.05} and s["current"] == "2,05×" and s["pressed"] == [], str(s))
        slider.send_keys(Keys.END)
        s = wait_for(lambda: (lambda st: st if st["current"] == "4×" else None)(state(driver)))
        check("slider: End goes to the maximum 4×", s and s["saved"][-1]["rate"] == 4 and s["pressed"] == ["4"], str(s))

        # ---- site access ----
        s = open_popup(driver, perm="0")
        banner = driver.find_element(By.ID, "permission").text
        check("no access: banner explains it", s["banner"] and "keinen Zugriff" in banner, banner)
        driver.find_element(By.ID, "grant").click()
        ok = wait_for(lambda: not state(driver)["banner"])
        requested = driver.execute_script("return window.__test.requested")
        check("'Zugriff erlauben' requests exactly the content-script sites", requested == [{"origins": ORIGINS}], str(requested))
        check("banner disappears once access is granted", ok)
        open_popup(driver, perm="0", grant="0")
        driver.find_element(By.ID, "grant").click()
        time.sleep(0.3)
        check("banner stays when the request is declined", state(driver)["banner"])
        open_popup(driver)
        driver.execute_script("window.__test.revoke()")
        check("banner appears when access is revoked while the popup is open", wait_for(lambda: state(driver)["banner"]))
    finally:
        driver.quit()

server.shutdown()
print(f"\n{checks - len(failures)}/{checks} checks passed, screenshots in {OUT.relative_to(EXT_SRC).as_posix()}")
for failure in failures:
    print("  FAILED:", failure)
sys.exit(1 if failures else 0)
