<div align="center">

<img src="icons/icon.svg" alt="Video-Turbo-Symbol: zwei Pfeile nach rechts" width="96" height="96">

# Video Turbo

für AWS Academy

**Kursvideos laufen automatisch schneller, und der Player zeigt, wie lange das Video wirklich noch dauert.**

[![CI](https://github.com/LeonJevtic/video-turbo/actions/workflows/ci.yml/badge.svg)](https://github.com/LeonJevtic/video-turbo/actions/workflows/ci.yml)
[![Version 1.2.1](https://img.shields.io/badge/Version-1.2.1-4d7c0f)](CHANGELOG.md)
![Firefox 142+](https://img.shields.io/badge/Firefox-142%2B-e66000)
[![Datensammlung: keine](https://img.shields.io/badge/Datensammlung-keine-2ea44f)](PRIVACY.md)
[![Lizenz: MIT](https://img.shields.io/badge/Lizenz-MIT-blue)](LICENSE)

[Installation](#installation) · [Benutzung](#benutzung) · [Datenschutz](#datenschutz-und-berechtigungen) · [Entwicklung](#entwicklung) · [Mitmachen](CONTRIBUTING.md) · [English](README.en.md)

</div>

> **Inoffiziell, nicht mit Amazon Web Services (oder Vocareum) verbunden.** Video Turbo ist ein privates Open-Source-Projekt und wird weder von AWS noch von Instructure (Canvas) noch von Rustici Software unterstützt.

## So sieht es aus

<p align="center"><img src="docs/images/1-automatisch-2x.png" width="100%" alt="Video-Player mit Abzeichen „2×“ am Symbol; neben der Restzeit des Players „-5:28“ steht in Grün „noch 2:44“, die echte Restzeit bei 2×"></p>

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/images/2-popup.png" alt="Popup mit großer Anzeige „2×“, acht Stufen von 1× bis 4×, Feineinstellung und Schalter"><br><sub>Geschwindigkeit im Popup wählen</sub></td>
    <td width="50%" align="center"><img src="docs/images/3-player-menue.png" alt="Geschwindigkeitsmenü des Players mit 1,5× ausgewählt; die echte Restzeit zeigt „noch 3:39“"><br><sub>Eine Wahl im Player-Menü bleibt für dieses Video</sub></td>
  </tr>
</table>

## Funktionen

- **Automatisch 2×:** Jedes Kursvideo startet sofort mit der eingestellten Geschwindigkeit, ohne Klick. Das gilt auch in den verschachtelten iframes, in denen der Video.js-Player der Kursinhalte läuft, und für `<audio>`-Elemente.
- **Geschwindigkeit frei wählbar:** acht Stufen von 1× bis 4× und eine Feineinstellung von 0,25× bis 4× in 0,05er-Schritten. Änderungen wirken sofort, auch bei laufenden Videos.
- **Echte Restzeit im Player:** Neben der Restzeit des Players (`-5:28`) steht in Grün, wie lange das Video bei der aktuellen Geschwindigkeit wirklich noch dauert (`noch 2:44`). Der Tooltip zeigt zusätzlich die Videozeit. Bei 1× ist die Anzeige ausgeblendet.
- **Deine Wahl im Player zählt:** Wer im Geschwindigkeitsmenü des Players selbst eine Stufe wählt, behält sie für dieses Video, auch nach einem Qualitätswechsel. Das nächste Video (eine neue Kursseite) startet wieder mit der Standardgeschwindigkeit.
- **Hält die Geschwindigkeit:** Setzt der Player die Geschwindigkeit von sich aus zurück, stellt die Erweiterung sie wieder her. Gegen eine Seite, die immer wieder zurücksetzt, gibt sie nach 20 Korrekturen in 5 Sekunden nach, statt endlos dagegen zu arbeiten.
- **Abzeichen am Symbol:** zeigt die eingestellte Geschwindigkeit, leer heißt ausgeschaltet.
- **Ein Schalter:** Ausgeschaltet laufen die Videos, die die Erweiterung beschleunigt hat, wieder mit 1×; alle anderen Videos behalten ihre Geschwindigkeit, die Restzeit ist ausgeblendet.
- **Hinweis bei fehlendem Zugriff:** Hat Firefox der Erweiterung den Zugriff auf die Seiten entzogen, sagt das Popup das und bietet „Zugriff erlauben“ an.
- **Sparsam:** nur die Berechtigung `storage`, keine Netzwerkanfragen, keine Datensammlung, keine Abhängigkeiten.

Die Oberfläche ist auf Deutsch.

## Installation

### Von addons.mozilla.org

**[Video Turbo auf addons.mozilla.org](https://addons.mozilla.org/firefox/addon/video-turbo/)**

Version 1.2.1 ist eingereicht und wartet auf die Prüfung durch Mozilla. Die Seite ist erst nach der Freigabe erreichbar; bis dahin geht es mit der temporären Installation.

### Temporär (zum Ausprobieren und Entwickeln)

1. Repository klonen oder als ZIP herunterladen und entpacken.
2. In Firefox `about:debugging#/runtime/this-firefox` öffnen.
3. **Temporäres Add-on laden…** klicken und die Datei `manifest.json` auswählen.

Das Add-on bleibt bis zum nächsten Neustart von Firefox installiert. Alternativ startet `npm start` ein eigenes Firefox-Profil mit der Erweiterung.

### Selbst signieren

Normale Firefox-Versionen installieren dauerhaft nur von Mozilla signierte Erweiterungen. Wer eine eigene Fassung signieren will (zum Beispiel über **On your own** im [Developer Hub](https://addons.mozilla.org/developers/) oder mit `web-ext sign`), braucht eine **eigene Add-on-ID**: `browser_specific_settings.gecko.id` in `manifest.json` auf eine eigene Adresse ändern, etwa `video-turbo@example.com`. Die ID `video-turbo@jevtic.dev` gehört zum Eintrag auf addons.mozilla.org. Zugangsdaten für die Signierung gehören nie ins Repository.

Firefox für Android ist nicht getestet.

## Benutzung

- Ein Video in der AWS Academy öffnen und abspielen: Es läuft sofort mit 2×.
- Ein Klick auf das Symbol in der Symbolleiste öffnet das Popup: Geschwindigkeit wählen oder ausschalten. Steht das Symbol nicht in der Leiste, über das Puzzleteil-Menü anheften.
- Das Abzeichen am Symbol zeigt die eingestellte Geschwindigkeit; wo der Platz nicht reicht, ohne „×“ (`1,75`). Leer heißt aus.
- Im Player steht neben der normalen Restzeit in Grün die echte Restzeit, zum Beispiel `noch 2:44` statt `-5:28` bei 2×.
- Für eine schwierige Stelle im Geschwindigkeitsmenü des Players einfach 1× wählen: Diese Wahl gilt für das Video, bis du im Popup etwas änderst oder eine neue Kursseite öffnest.

## So funktioniert es

```mermaid
flowchart LR
  P["Popup<br>Geschwindigkeit, an/aus"] -- "storage.local.set" --> S[("browser.storage.local<br>enabled, rate")]
  S -- "storage.onChanged" --> C["content.js<br>in jedem Frame der Kursseiten"]
  S -- "storage.onChanged" --> B["background.js<br>Abzeichen am Symbol"]
  C -- "playbackRate und echte Restzeit" --> V["Video.js-Player"]
```

Die Videos laufen in einem Video.js-Player (Rustici Content Controller), verschachtelt in iframes unter `*.contentcontroller.com`. Das Content-Script läuft ab `document_start` in allen diesen Frames. Es hört auf die Medien-Ereignisse aller `<video>`- und `<audio>`-Elemente, setzt `playbackRate` und `defaultPlaybackRate` und stellt die Geschwindigkeit wieder her, wenn der Player sie zurücksetzt. Eine Änderung der Geschwindigkeit kurz nach einem echten Klick oder Tastendruck gilt als Wahl im Player-Menü und bleibt. Einziger Kanal zwischen Popup, Content-Script und Abzeichen ist `browser.storage.local`; Nachrichten zwischen den Teilen gibt es nicht.

Details, Entscheidungen und Teststrategie stehen in [docs/ARCHITEKTUR.md](docs/ARCHITEKTUR.md).

## Datenschutz und Berechtigungen

Video Turbo sammelt keine Daten und schickt nichts ins Internet. Im Manifest steht `data_collection_permissions: none`, Firefox zeigt das bei der Installation an.

| Berechtigung | Wofür |
|---|---|
| `storage` | speichert genau zwei Einstellungen auf diesem Gerät: `enabled` (an oder aus) und `rate` (Geschwindigkeit) in `browser.storage.local`, nicht synchronisiert |
| Zugriff auf `https://awsacademy.instructure.com/*` | Content-Script auf allen Seiten dieser Domain (die Kursseiten der AWS Academy): Geschwindigkeit der Videos setzen |
| Zugriff auf `https://*.contentcontroller.com/*` | Content-Script auf allen Seiten dieser Domain (Rustici Content Controller, liefert den Video.js-Player der Kursinhalte aus): Geschwindigkeit setzen, echte Restzeit anzeigen |

Weitere Berechtigungen gibt es nicht: keinen Zugriff auf Tabs, Verlauf, Cookies oder andere Seiten und keine Netzwerkanfragen. Auf den beiden Domains läuft das Content-Script in jedem Frame, auch in leeren `about:blank`-Frames. Es liest nur den Zustand der Medien-Elemente (Geschwindigkeit, Länge, Position) und fügt der Steuerleiste des Players ein Element mit der Restzeit hinzu. Texte, Kursinhalte oder Namen liest es nicht.

Der Player der Kursplattform kann die Abspielgeschwindigkeit in seinen eigenen Lerndaten (xAPI) mitsenden; darauf hat die Erweiterung keinen Einfluss.

Mehr dazu in [PRIVACY.md](PRIVACY.md).

## Fehlersuche

- **Das Popup zeigt „Zugriff erlauben“:** Firefox hat der Erweiterung den Zugriff auf die Seiten entzogen. Knopf drücken und bestätigen, oder in `about:addons` bei Video Turbo im Tab mit den Berechtigungen den Zugriff auf die beiden Seiten wieder einschalten.
- **Das Video wird nicht schneller:** Zeigt das Abzeichen eine Geschwindigkeit? Leer heißt ausgeschaltet. Dann mit F12 die Konsole öffnen und das Video starten. Läuft die Erweiterung, steht dort `[Video Turbo] 2× aktiv in https://…`, einmal in jedem Frame, der ein Video enthält. Fehlt die Meldung für den Frame mit dem Video, liegt der Player auf einer anderen Domain: bitte ein [Issue](https://github.com/LeonJevtic/video-turbo/issues/new/choose) mit dieser Domain anlegen (nur die Domain, keine vollständige Adresse).
- **Eigene Domain ergänzen (temporäre Installation):** die Domain unter `content_scripts.matches` in `manifest.json` eintragen, dann das temporäre Add-on in `about:debugging` **entfernen und neu laden**. Nur „Neu laden“ reicht nicht, sonst gibt Firefox der neuen Domain keinen Zugriff.
- **Die Geschwindigkeit springt zurück auf die Einstellung im Popup:** Das passiert, wenn der Player sie von sich aus ändert. Eine Wahl im Geschwindigkeitsmenü des Players bleibt dagegen für das Video bestehen.
- **Das Video bleibt nach dem Start bei 1×:** Setzt der Player die Geschwindigkeit innerhalb einer Sekunde nach einem Klick oder Tastendruck (etwa auf Play) selbst zurück, kann die Erweiterung das für deine Wahl im Player-Menü halten und lässt die Geschwindigkeit stehen. Abhilfe: im Geschwindigkeitsmenü des Players die gewünschte Geschwindigkeit wählen.
- **Die Seite setzt die Geschwindigkeit dauernd zurück:** Dagegen kommt die Erweiterung nicht an: Nach 20 Korrekturen in 5 Sekunden hört sie auf, damit die Seite nicht hängt. Bitte ein [Issue](https://github.com/LeonJevtic/video-turbo/issues/new/choose) mit der Domain anlegen.
- **Die echte Restzeit fehlt:** Sie erscheint nur in Video.js-Playern mit Steuerleiste, erst wenn die Länge des Videos bekannt ist, und nicht bei 1×.

## Entwicklung

Voraussetzungen: [Node.js](https://nodejs.org/) 22 oder neuer, Firefox 142 oder neuer und für die Firefox-Tests Python 3.10+ mit `pip install -r test/e2e/requirements.txt` (Selenium in fester Version) sowie geckodriver 0.36 oder neuer (Selenium Manager lädt ihn selbst, wenn keiner im PATH liegt). npm-Pakete gibt es keine; `web-ext` in fester Version holt `npx` bei Bedarf.

```bash
npm test               # Unit-Tests (node:test): Einstellungen, Abzeichen, Content-Script, Manifest
npm run test:e2e       # Ende-zu-Ende-Tests in Firefox mit einem Test-Player (headless)
npm run test:popup     # Popup mit gestubbter API, hell und dunkel, Screenshots in test/e2e/build/shots
npm run lint           # web-ext lint
npm run build          # Paket in web-ext-artifacts/video-turbo-<version>.zip
npm run check:package  # prüft: im Paket nur die Erweiterung und LICENSE
npm start              # Firefox mit der Erweiterung starten (web-ext run)
```

Zum Zusehen `npm run test:e2e -- --headed`. Wo `python` nicht auf Python 3 zeigt, die Skripte direkt mit `python3 test/e2e/run_e2e.py` aufrufen.

```text
video-turbo/
├── manifest.json        Manifest V3: Berechtigung storage, Content-Script in allen Frames
├── common.js            Einstellungen: Standardwerte, Prüfung, Laden, Anzeige „1,75×“
├── background.js        Abzeichen und Titel des Symbols
├── content.js           Geschwindigkeit setzen und halten, echte Restzeit im Player
├── player.css           Aussehen der echten Restzeit
├── popup/               Popup: Stufen, Feineinstellung, Schalter, Hinweis bei fehlendem Zugriff
├── icons/icon.svg       Symbol
├── test/
│   ├── unit.test.js     Unit-Tests mit gemockter Browser-API und kleinem Fake-DOM
│   ├── check_package.py Prüfung des gebauten Pakets
│   └── e2e/             Firefox-Tests (Selenium), Test-Player, Popup-Prüfung
├── docs/                Architektur und Screenshots
└── web-ext-config.mjs   was ins Paket kommt
```

Die CI führt bei jedem Push auf `main` und bei jedem Pull Request Unit-Tests, `web-ext lint`, Build mit Paketprüfung und die Firefox-Tests aus. Wie du beitragen kannst, steht in [CONTRIBUTING.md](CONTRIBUTING.md), Änderungen in [CHANGELOG.md](CHANGELOG.md).

## Lizenz und Marken

MIT, siehe [LICENSE](LICENSE). Entwickelt von [LeonJevtic](https://github.com/LeonJevtic). Für das Learner Lab gibt es das Schwesterprojekt [Lab-Alarm](https://github.com/LeonJevtic/lab-alarm).

AWS, AWS Academy und Vocareum sind Marken ihrer jeweiligen Inhaber; AWS und AWS Academy sind Marken von Amazon.com, Inc. oder seinen verbundenen Unternehmen. Canvas ist eine Marke von Instructure, Inc. Alle Namen werden nur verwendet, um zu beschreiben, wofür die Erweiterung gedacht ist. Video Turbo ist inoffiziell und verwendet keine Logos dieser Marken.
