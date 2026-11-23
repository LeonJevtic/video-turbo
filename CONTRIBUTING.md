# Mitmachen

Danke, dass du Video Turbo besser machen willst! Am meisten helfen Meldungen von Playern oder Kursseiten, auf denen die Erweiterung nicht wirkt, und Ideen, die das Lernen mit Videos angenehmer machen. [English below.](#english)

## Fehler melden oder etwas vorschlagen

- **Etwas funktioniert nicht:** Issue mit der Vorlage „Fehler melden“ anlegen, mit Firefox-Version, Version der Erweiterung und den Schritten, die zum Fehler führen.
- **Idee oder Wunsch:** Issue mit der Vorlage „Idee“.
- **Sicherheitsproblem:** bitte nicht öffentlich, siehe [SECURITY.md](SECURITY.md).

**Bitte keine persönlichen Daten in Issues:** keine vollständigen Adressen von Kursseiten (sie können Sitzungs- oder Anmeldeparameter enthalten), keine Screenshots mit Namen oder Lernständen, keine Inhalte aus den Kursen. Für einen Player auf einer anderen Domain reicht die Domain, zum Beispiel `player.example.com`.

## Entwickeln

Voraussetzungen: Node.js 22 oder neuer, Firefox 142 oder neuer und für die Firefox-Tests Python 3.10+ mit `pip install -r test/e2e/requirements.txt` sowie geckodriver 0.36 oder neuer (Selenium Manager lädt ihn selbst, wenn keiner im PATH liegt). npm-Pakete installieren muss man nicht: `npm run lint`, `build` und `start` holen `web-ext` 10.8.0 über `npx`. Die web-ext-Version steht fest in `package.json`; beim Anheben dort alle drei Skripte ändern (ein Unit-Test prüft, dass sie übereinstimmen) und Build und Paketprüfung erneut laufen lassen.

```bash
npm test               # Unit-Tests
npm run test:e2e       # Ende-zu-Ende-Tests in Firefox (headless, mit -- --headed zum Zusehen)
npm run test:popup     # Popup in hell und dunkel, Screenshots in test/e2e/build/shots
npm run lint           # web-ext lint
npm run build && npm run check:package
```

Zum Ausprobieren die Erweiterung über `about:debugging#/runtime/this-firefox` temporär laden (`manifest.json` auswählen) oder `npm start` verwenden. Echte Kursseiten brauchen eine Anmeldung in der AWS Academy; die automatischen Tests verwenden deshalb einen Test-Player, der nur die Klassen des Video.js-Players nachbildet, auf die sich `content.js` verlässt.

Wie die Teile zusammenspielen, steht in [docs/ARCHITEKTUR.md](docs/ARCHITEKTUR.md).

## Grundsätze

- **Kleinste Berechtigungen.** Eine neue Berechtigung oder eine neue Domain braucht einen sehr guten Grund und muss in README, README.en, PRIVACY.md und den Tests nachgezogen werden (ein Unit-Test vergleicht die Dokumentation mit dem Manifest).
- **Keine Daten, keine Netzwerkanfragen.** Die Erweiterung speichert nur `enabled` und `rate` lokal. Das bleibt so.
- **Keine Abhängigkeiten zur Laufzeit, kein Build-Schritt.** Die Dateien im Repository sind genau die, die Mozilla prüft und die im Paket landen.
- **Regeln von addons.mozilla.org und des Projekts:** kein nachgeladener Code, kein `eval`; im Projekt außerdem kein `innerHTML`, Texte nur über `textContent`.
- **Jede Funktion mit Tests:** Logik als Unit-Test in `test/unit.test.js`, sichtbares Verhalten im Browser zusätzlich in `test/e2e/run_e2e.py` oder `test/e2e/popup_check.py`.
- **Sprachen:** Code und Kommentare auf Englisch, Oberfläche und Dokumentation auf Deutsch (die README zusätzlich auf Englisch).
- **Marken:** Die Erweiterung ist inoffiziell. Keine Logos oder Farben von AWS, keine Formulierungen, die nach einem offiziellen Produkt klingen.

## Pull Requests

1. Einen Branch von `main` anlegen; Änderungen klein und abgeschlossen halten.
2. `npm test`, `npm run lint` und die Firefox-Tests müssen grün sein; die CI prüft das ebenfalls.
3. Commit-Nachrichten nach [Conventional Commits](https://www.conventionalcommits.org/de/) (`feat:`, `fix:`, `docs:`, `test:` …).
4. Bei Änderungen am Popup oder an der Restzeit Screenshots in den Pull Request.
5. Nennenswerte Änderungen in [CHANGELOG.md](CHANGELOG.md) unter „Unveröffentlicht“ eintragen.

## Neue Version

1. `version` in `manifest.json` und `package.json` erhöhen.
2. Abschnitt im CHANGELOG mit Datum anlegen.
3. Versions-Badge und Hinweis zu addons.mozilla.org in README.md und README.en.md anpassen. Ein Unit-Test prüft, dass `package.json`, CHANGELOG und die Versionsangaben in beiden READMEs zum Manifest passen.
4. `npm run build` und `npm run check:package`, dann das Paket aus `web-ext-artifacts/` bei addons.mozilla.org hochladen.
5. Vor dem Hochladen einmal auf einer echten Kursseite prüfen: Abzeichen, Konsolenmeldung, echte Restzeit, Wahl im Player-Menü, Ausschalten.

Mit einem Beitrag stimmst du zu, dass er unter der [MIT-Lizenz](LICENSE) steht.

---

## English

Thanks for helping! Please open an issue with the **Fehler melden** (bug report) or **Idee** (idea) template; report security problems privately as described in [SECURITY.md](SECURITY.md). Do not post personal data: no full course-page addresses (they may contain session or sign-in parameters), no screenshots with names or progress. For a player on another domain, the domain alone is enough.

Development needs Node.js 22+, Firefox 142+ and, for the Firefox tests, Python 3.10+ with `pip install -r test/e2e/requirements.txt` and geckodriver 0.36 or newer (Selenium Manager fetches it if none is on PATH). `npm run lint`, `build` and `start` run web-ext 10.8.0 via `npx`; the version is pinned in `package.json`. Run `npm test`, `npm run lint`, `npm run test:e2e` and `npm run test:popup` before opening a pull request. Ground rules: smallest possible permissions, no data collection, no network requests, no runtime dependencies, no remote code or `eval` (addons.mozilla.org rules), no `innerHTML` (project rule), and tests for every feature. Code and comments are in English; the user interface and the main documentation are in German. Use [Conventional Commits](https://www.conventionalcommits.org/) and add notable changes to [CHANGELOG.md](CHANGELOG.md). Contributions are licensed under the [MIT License](LICENSE).
