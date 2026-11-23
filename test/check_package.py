"""
Checks the package built by `npm run build` (web-ext-artifacts/video-turbo-<version>.zip):
it must hold exactly the files of the extension plus LICENSE, byte for byte as in the
repository, and nothing else (no tests, docs or configuration).

    npm run build && python test/check_package.py
"""
import json
import pathlib
import re
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
package = ROOT / "web-ext-artifacts" / f"video-turbo-{manifest['version']}.zip"

EXPECTED = {
    "LICENSE",
    "manifest.json",
    "background.js",
    "common.js",
    "content.js",
    "player.css",
    "icons/icon.svg",
    "popup/popup.html",
    "popup/popup.css",
    "popup/popup.js",
}

# Everything the manifest and the popup load must be in the package.
referenced = {
    *manifest["icons"].values(),
    *manifest["background"]["scripts"],
    *(f for cs in manifest["content_scripts"] for f in cs["js"] + cs["css"]),
    manifest["action"]["default_popup"],
    manifest["action"]["default_icon"],
}
popup_html = (ROOT / "popup" / "popup.html").read_text(encoding="utf-8")
for ref in re.findall(r'(?:src|href)="([^"]+)"', popup_html):
    referenced.add((pathlib.PurePosixPath("popup") / ref).as_posix().replace("popup/../", ""))

if not package.exists():
    sys.exit(f"{package.relative_to(ROOT).as_posix()} not found: run `npm run build` first")

problems = []
with zipfile.ZipFile(package) as archive:
    names = {name for name in archive.namelist() if not name.endswith("/")}
    for name in sorted(names - EXPECTED):
        problems.append(f"unexpected file in the package: {name}")
    for name in sorted(EXPECTED - names):
        problems.append(f"missing from the package: {name}")
    for name in sorted(referenced - names):
        problems.append(f"referenced but not packaged: {name}")
    for name in sorted(names & EXPECTED):
        if archive.read(name) != (ROOT / name).read_bytes():
            problems.append(f"differs from the repository: {name}")

print(f"{package.relative_to(ROOT).as_posix()}: {len(names)} files")
for name in sorted(names):
    print("  " + name)
if problems:
    print("\n".join(["", *problems]))
    sys.exit(1)
print("OK: only the extension files and LICENSE, identical to the repository")
