# Sicherheit

## Sicherheitslücke melden

Bitte **kein öffentliches Issue** für Sicherheitsprobleme anlegen, sondern eine E-Mail an leon@jevtic.dev mit dem Betreff „Security: video-turbo“ schicken.

Hilfreich sind die Version der Erweiterung (steht in `about:addons`), die Firefox-Version, das Betriebssystem und die Schritte, mit denen sich das Problem nachstellen lässt. Eine Antwort kommt innerhalb von 7 Tagen. Behobene Probleme werden mit Namen erwähnt, außer du möchtest anonym bleiben.

## Unterstützte Versionen

Sicherheitskorrekturen gibt es nur für die jeweils neueste Version auf addons.mozilla.org.

## Wie die Erweiterung abgesichert ist

- nur die Berechtigung `storage`; das Content-Script läuft nur auf `awsacademy.instructure.com` und `*.contentcontroller.com`
- keine Netzwerkanfragen, kein nachgeladener Code, kein `eval`, Texte nur über `textContent`
- gespeichert werden nur zwei Einstellungen (an/aus, Geschwindigkeit), lokal und geprüft, bevor sie verwendet werden
- Standard-Content-Security-Policy von Manifest V3, keine fremden Skripte im Popup

Details stehen in [docs/ARCHITEKTUR.md](docs/ARCHITEKTUR.md#sicherheit) und [PRIVACY.md](PRIVACY.md).

---

**English:** please report security issues by e-mail to leon@jevtic.dev (subject "Security: video-turbo"), not as a public issue. You will get an answer within 7 days.
