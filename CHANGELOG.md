# Änderungen

Alle nennenswerten Änderungen an Video Turbo. Das Format folgt [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), die Versionen [Semantic Versioning](https://semver.org/lang/de/).

## Unveröffentlicht

Die Erweiterung selbst ist unverändert; neu ist alles rund um das Repository.

### Neu

- Unit-Tests für Einstellungen, Abzeichen und Content-Script mit gemockter Browser-API und kleinem Fake-DOM (`npm test`).
- Ende-zu-Ende-Tests in Firefox mit einem Test-Player und dem echten Popup (`npm run test:e2e`), Prüfung des Popups in hell und dunkel mit Screenshots (`npm run test:popup`).
- `npm run build` packt nur die Erweiterung und LICENSE (`web-ext-config.mjs`), `npm run check:package` prüft das Paket.
- CI mit GitHub Actions: Unit-Tests unter Node.js 22 und 26, `web-ext lint`, Paketprüfung und Firefox-Tests; `web-ext` und Selenium in fester Version, Dependabot für die Actions und Selenium.
- Dokumentation: README auf Deutsch und Englisch, Architektur, Datenschutz, Mitmach-Anleitung, Sicherheitsrichtlinie, Vorlagen für Issues und Pull Requests.

## 1.2.1 – 2026-11-20

Erste Version, zur Prüfung bei addons.mozilla.org eingereicht.

### Neu

- Spielt Video- und Audio-Elemente in der AWS Academy (`awsacademy.instructure.com`) und im Video.js-Player der eingebetteten Kursinhalte (`*.contentcontroller.com`, in allen Frames) automatisch schneller ab, standardmäßig mit 2×.
- Popup mit acht Stufen von 1× bis 4×, Feineinstellung von 0,25× bis 4× in 0,05er-Schritten und einem Schalter zum Ausschalten. Änderungen wirken sofort, auch bei laufenden Videos.
- Abzeichen am Symbol mit der eingestellten Geschwindigkeit, leer wenn ausgeschaltet.
- Echte Restzeit bei der aktuellen Geschwindigkeit neben der Restzeit des Players („noch 2:44“), bei 1× ausgeblendet.
- Eine Auswahl im Geschwindigkeitsmenü des Players gilt für das jeweilige Video, auch nach einem Qualitätswechsel.
- Setzt der Player die Geschwindigkeit von sich aus zurück, stellt die Erweiterung sie wieder her, höchstens 20-mal in 5 Sekunden.
- Hinweis im Popup mit „Zugriff erlauben“, wenn Firefox der Erweiterung den Zugriff auf die Seiten entzogen hat.
- Nur die Berechtigung `storage`, keine Datensammlung (`data_collection_permissions: none`), ab Firefox 142.
