# Datenschutz

**Kurz: Video Turbo sammelt keine Daten und schickt nichts ins Internet.**

Diese Erklärung gilt für die Firefox-Erweiterung Video Turbo ab Version 1.2.1. Stand: 20. November 2026. [English version below.](#english)

## Was gespeichert wird

Genau zwei Einstellungen, nur auf deinem Gerät, in `browser.storage.local`:

| Schlüssel | Inhalt | Beispiel |
|---|---|---|
| `enabled` | ob die Erweiterung eingeschaltet ist | `true` |
| `rate` | die eingestellte Geschwindigkeit, 0,25 bis 4 | `2` |

Die Einstellungen werden nicht mit anderen Geräten synchronisiert und beim Entfernen der Erweiterung gelöscht.

## Was nicht passiert

- keine Netzwerkanfragen: Die Erweiterung lädt nichts nach und sendet nichts, weder an den Entwickler noch an Dritte
- kein Tracking, keine Statistik, keine Werbung, keine Cookies
- kein Lesen von Seiteninhalten: Das Content-Script liest nur den Zustand der Medien-Elemente (Geschwindigkeit, Länge, Position), um die Geschwindigkeit zu setzen und die echte Restzeit zu berechnen. Texte, Kursinhalte, Namen oder Lernstände liest es nicht.
- keine Änderungen an der Seite außer der Geschwindigkeit der Medien und einem Element mit der Restzeit in der Steuerleiste des Players

Im Manifest steht `data_collection_permissions: none`; Firefox zeigt das bei der Installation an. Die Meldung `[Video Turbo] 2× aktiv in https://…` landet nur in der lokalen Entwicklerkonsole des Browsers.

## Berechtigungen

| Berechtigung | Wofür |
|---|---|
| `storage` | die zwei Einstellungen oben speichern |
| Zugriff auf `https://awsacademy.instructure.com/*` | Content-Script auf allen Seiten dieser Domain (die Kursseiten der AWS Academy): Geschwindigkeit der Videos setzen |
| Zugriff auf `https://*.contentcontroller.com/*` | Content-Script auf allen Seiten dieser Domain (Rustici Content Controller, liefert den Video.js-Player der Kursinhalte aus): Geschwindigkeit setzen, echte Restzeit anzeigen |

Auf beiden Domains läuft das Content-Script in jedem Frame, auch in leeren `about:blank`-Frames. Weitere Berechtigungen gibt es nicht. Den Zugriff auf die beiden Seiten kannst du in Firefox jederzeit entziehen; die Erweiterung wirkt dann nicht mehr, und das Popup weist darauf hin.

## Hinweis zur Kursplattform

Der Player der Kursplattform kann die Abspielgeschwindigkeit in seinen eigenen Lerndaten (xAPI) mitsenden. Das ist eine Funktion der Plattform, nicht der Erweiterung, und Video Turbo hat darauf keinen Einfluss.

## Kontakt

Fragen zum Datenschutz an leon@jevtic.dev. Der Quellcode ist offen und kann jederzeit geprüft werden: [github.com/LeonJevtic/video-turbo](https://github.com/LeonJevtic/video-turbo).

---

## English

**In short: Video Turbo collects no data and sends nothing to the internet.**

This statement applies to the Firefox extension Video Turbo from version 1.2.1. Last updated: 20 November 2026.

### What is stored

Exactly two settings, only on your device, in `browser.storage.local`: `enabled` (whether the extension is switched on, e.g. `true`) and `rate` (the configured speed, 0.25 to 4, e.g. `2`). They are not synced to other devices and are deleted when you remove the extension.

### What does not happen

- no network requests: the extension loads nothing and sends nothing, neither to the developer nor to third parties
- no tracking, no analytics, no ads, no cookies
- no reading of page content: the content script only reads the state of media elements (speed, duration, position) to set the speed and compute the real remaining time. It does not read texts, course content, names or progress.
- no changes to the page apart from the speed of the media and one element with the remaining time in the player's control bar

The manifest declares `data_collection_permissions: none`, which Firefox shows during installation. The message `[Video Turbo] 2× aktiv in https://…` only goes to the browser's local developer console.

### Permissions

| Permission | Used for |
|---|---|
| `storage` | store the two settings above |
| Access to `https://awsacademy.instructure.com/*` | content script on every page of this domain (the AWS Academy course pages): set the speed of videos |
| Access to `https://*.contentcontroller.com/*` | content script on every page of this domain (Rustici Content Controller, which serves the Video.js player of the course content): set the speed, show the real remaining time |

On both domains the content script runs in every frame, including empty `about:blank` frames. There are no other permissions. You can revoke the access to both sites in Firefox at any time; the extension then stops working and the popup says so.

### Note on the course platform

The course platform's player may include the playback speed in its own learning records (xAPI). That is a feature of the platform, not of the extension, and Video Turbo has no influence on it.

### Contact

Privacy questions to leon@jevtic.dev. The source code is open and can be reviewed at any time: [github.com/LeonJevtic/video-turbo](https://github.com/LeonJevtic/video-turbo).
