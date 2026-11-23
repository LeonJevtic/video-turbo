# Architektur

Video Turbo ist eine Firefox-Erweiterung nach Manifest V3, ohne Server, ohne Abhängigkeiten und ohne Build-Schritt. Drei Teile (Popup, Event-Page, Content-Script) teilen sich zwei Einstellungen in `browser.storage.local`; Nachrichten zwischen den Teilen gibt es nicht.

## Überblick

```mermaid
flowchart LR
  subgraph EXT["Erweiterung"]
    POP["popup/<br>Stufen, Feineinstellung, Schalter"]
    BG["background.js<br>Event-Page: Abzeichen"]
  end
  ST[("browser.storage.local<br>enabled, rate")]
  subgraph PAGE["awsacademy.instructure.com"]
    CS1["content.js<br>Kursseite"]
    subgraph FRAME["*.contentcontroller.com"]
      CS2["content.js + player.css<br>in den iframes des Players"]
      VJS["Video.js-Player<br>video und Steuerleiste"]
    end
  end
  POP -- "set" --> ST
  ST -- "onChanged" --> BG
  ST -- "onChanged" --> CS1
  ST -- "onChanged" --> CS2
  VJS -- "Medien-Ereignisse" --> CS2
  CS2 -- "playbackRate, Restzeit" --> VJS
```

`common.js` mit den Einstellungen (`TURBO`) laden alle drei Teile: Popup, Event-Page und Content-Script.

## Komponenten

| Datei | Läuft in | Aufgabe |
|---|---|---|
| `manifest.json` | – | Manifest V3, Berechtigung `storage`, Content-Script mit `all_frames` und `match_about_blank` ab `document_start` auf `https://awsacademy.instructure.com/*` und `https://*.contentcontroller.com/*`; Add-on-ID, Firefox ab 142, `data_collection_permissions: none` |
| `common.js` | Content-Script, Event-Page, Popup | `TURBO`: Standardwerte (an, 2×), Grenzen 0,25× bis 4×, `sanitize` (prüft gespeicherte Werte, rundet auf Hundertstel, begrenzt), `load` (liest `storage.local` mit Standardwerten), `formatRate` (deutsche Schreibweise, „1,75×“) |
| `background.js` | Event-Page | setzt Text, Farben und Titel des Abzeichens: beim Start der Event-Page, bei `runtime.onStartup` und bei jeder Änderung in `storage.local`. Mehr als vier Zeichen passen nicht, deshalb wird aus „1,75×“ „1,75“. |
| `content.js` | jeder Frame der Kursseiten | setzt und hält die Geschwindigkeit, erkennt eine Wahl im Player-Menü, zeigt die echte Restzeit |
| `player.css` | jeder Frame der Kursseiten | Aussehen der echten Restzeit in der Steuerleiste (grün, Ziffern gleicher Breite) |
| `popup/` | Popup | zeigt und ändert die Einstellungen, prüft mit `permissions.contains`, ob Firefox den Zugriff auf die Seiten erlaubt |

## Ablauf einer Änderung

```mermaid
sequenceDiagram
  actor N as Nutzer
  participant P as Popup
  participant S as storage.local
  participant C as content.js (jeder Frame)
  participant B as background.js
  participant V as video-Element
  N->>P: wählt 1,5×
  P->>S: set({ enabled: true, rate: 1.5 })
  S-->>C: onChanged
  S-->>B: onChanged
  C->>V: defaultPlaybackRate = playbackRate = 1.5
  B->>B: Abzeichen „1,5×“
  V-->>C: ratechange (Player setzt auf 1 zurück)
  C->>V: wieder 1.5
```

Jede Instanz des Content-Scripts (eine pro Frame) und die Event-Page hören selbst auf `storage.onChanged` und lesen die Einstellungen dann neu. Das Popup liest die Einstellungen beim Öffnen und schreibt jede Änderung; auf `onChanged` hört es nicht. So wirkt eine Änderung sofort in allen offenen Kursseiten, und es gibt keinen Zustand, der zwischen den Teilen abgeglichen werden müsste.

## Wie content.js die Geschwindigkeit hält

- **Ereignisse statt Suchen:** Medien-Ereignisse steigen nicht im DOM auf, aber ein Listener auf `document` in der Capture-Phase sieht sie für alle Elemente im Dokument, auch für solche, die der Player erst später erzeugt (nicht aber in Shadow DOM oder bei nie eingefügten `new Audio()`). Ein `MutationObserver` ist nicht nötig.
- **Setzen:** Bei `loadstart`, `loadedmetadata`, `canplay`, `play` und `playing` setzt `apply()` `playbackRate` und `defaultPlaybackRate`. Die zweite ist nötig, weil eine neue Quelle (etwa ein Qualitätswechsel) `playbackRate` auf `defaultPlaybackRate` zurücksetzt.
- **Video.js nachziehen:** Video.js führt eine eigene Kopie der Geschwindigkeit und aktualisiert sie nur bei `ratechange`. War die Geschwindigkeit schon gesetzt, bevor der Player seine Listener angehängt hat, zeigt sein Menü 1×, und nach einem Qualitätswechsel gibt er 1× zurück. Deshalb schickt das Content-Script bei `loadedmetadata` und `play` ein zusätzliches `ratechange`.
- **Wahl im Player erkennen:** Ändert sich die Geschwindigkeit innerhalb einer Sekunde nach einer echten Eingabe (`pointerdown`, `pointerup`, `click`, `keydown`, `keyup` mit `isTrusted`) in diesem Frame, war es die Wahl im Player-Menü. Sie wird für dieses Element gemerkt (`WeakMap`) und auch als `defaultPlaybackRate` gesetzt, damit sie einen Quellwechsel übersteht. Deshalb behält auch ein Player, der das nächste Video in dasselbe Element lädt, diese Wahl; erst ein neues Element (etwa auf einer neuen Kursseite) startet wieder mit der Einstellung. Eine Änderung im Popup verwirft alle diese Wahlen.
- **Zurücksetzen korrigieren:** Jede andere Änderung gilt als Zurücksetzen durch den Player und wird korrigiert, höchstens 20-mal in 5 Sekunden pro Element. Danach hört die Erweiterung auf, statt in einer Schleife gegen die Seite zu arbeiten. Das nächste `play` oder `loadstart` setzt die Geschwindigkeit zwar wieder, ein erneutes Zurücksetzen im selben 5-Sekunden-Fenster korrigiert sie aber nicht; ein Zurücksetzen innerhalb einer Sekunde nach einem Klick gilt dabei als Wahl im Player.
- **Ausschalten:** Nur Elemente, die die Erweiterung selbst verändert hat (`WeakSet`), kommen auf 1× zurück. Ist sie schon beim Laden der Seite aus, setzt sie keine Geschwindigkeit; die Restzeit-Anzeige wird zwar angelegt, bleibt aber ausgeblendet.
- **Vor dem Laden der Einstellungen** setzt sie keine Geschwindigkeit; kann `storage.local` nicht gelesen werden, gelten die Standardwerte.

## Echte Restzeit

- Das Element `div.vjs-control.vjs-time-control.vturbo-remaining` kommt in die Steuerleiste (`.video-js .vjs-control-bar`): direkt hinter die Restzeit des Players (`.vjs-remaining-time`), sonst vor den Geschwindigkeitsknopf (`.vjs-playback-rate`), sonst ans Ende. Den Geschwindigkeitsknopf muss die Leiste dafür als direktes Kind enthalten (siehe [Bekannte Grenzen](#bekannte-grenzen)). Die Klassen von Video.js sorgen dafür, dass es sich ins Layout der Leiste einfügt.
- Text: `noch` und die Zeit `(duration − currentTime) / playbackRate`, auf ganze Sekunden gerundet, ab einer Stunde als `h:mm:ss`. Der Tooltip nennt Geschwindigkeit und Videozeit.
- Ausgeblendet bei 1×, solange die Länge unbekannt oder unendlich ist, und wenn die Erweiterung aus ist oder ihre Einstellungen noch nicht geladen sind. Angelegt wird das Element in jeder Video.js-Steuerleiste trotzdem, nur eben mit `display: none`.
- Aktualisiert bei `timeupdate`, `durationchange`, `ratechange`, `loadedmetadata`, `seeked` und `emptied`. Pro Element gibt es ein Label (`WeakMap`); baut der Player seine Leiste neu, entsteht ein neues.
- Der Inhalt kommt nur über `textContent` und `title` in die Seite.

## Entscheidungen

| Entscheidung | Warum |
|---|---|
| `storage.local` als einziger Kanal statt Nachrichten | jeder Frame und die Event-Page hören `onChanged` selbst; keine Nachrichten, kein Zustand im Hintergrund, Änderungen wirken überall sofort |
| Nur `storage`, Zugriff nur über die Content-Script-Seiten | kleinste Berechtigungen; kein `host_permissions`, kein Zugriff auf Tabs |
| Grenzen 0,25× bis 4× | Firefox schaltet den Ton außerhalb dieses Bereichs stumm |
| `defaultPlaybackRate` mitsetzen | eine neue Quelle setzt `playbackRate` darauf zurück |
| Capture-Listener auf `document` | sieht auch später erzeugte Elemente, ohne das DOM zu durchsuchen; funktioniert ab `document_start` |
| Zusätzliches `ratechange` bei `loadedmetadata` und `play` | Video.js aktualisiert seine Kopie der Geschwindigkeit nur bei diesem Ereignis |
| Eine Sekunde nach echter Eingabe | unterscheidet die Wahl im Player-Menü vom Zurücksetzen durch den Player, ohne den Player im Detail zu kennen (Grenze siehe [Bekannte Grenzen](#bekannte-grenzen)) |
| Höchstens 20 Korrekturen in 5 Sekunden | keine Endlosschleife gegen eine Seite, die immer wieder zurücksetzt |
| Restzeit als eigenes Element in der Leiste | nutzt das Layout des Players und verändert dessen Elemente nicht |
| Oberfläche auf Deutsch | die Zielgruppe sind deutschsprachige Lernende |
| Kein Build-Schritt, keine Abhängigkeiten | die geprüften Dateien sind genau die ausgelieferten; einfache Prüfung durch Mozilla |

## Bekannte Grenzen

Diese Punkte gelten für Version 1.2.1. Die Laufzeitdateien bleiben bis zur nächsten Version unverändert, damit sie mit dem bei addons.mozilla.org eingereichten Paket übereinstimmen.

- **Zurücksetzen kurz nach einer Eingabe:** Als Eingabe zählt jede echte Eingabe im Frame, auch der Klick auf Play, die Leertaste oder ein Klick ins Qualitätsmenü. Setzt der Player die Geschwindigkeit innerhalb einer Sekunde danach selbst zurück, gilt das als Wahl im Player, sofern nicht vorher noch ein Ereignis wie `playing` die Geschwindigkeit wieder gesetzt hat; das Video bleibt dann bei dieser Geschwindigkeit, bis im Player-Menü oder im Popup etwas anderes gewählt wird. Der Ende-zu-Ende-Test „I“ hält dieses Verhalten fest (Zurücksetzen 100 ms nach einem Klick auf Play). Für eine spätere Version: nur Eingaben im Geschwindigkeitsmenü des Players zählen.
- **Geschwindigkeitsknopf tiefer verschachtelt:** Fehlt die Restzeit des Players und sitzt `.vjs-playback-rate` nicht direkt in der Steuerleiste, scheitert das Einfügen mit `insertBefore` (`NotFoundError`), und die echte Restzeit erscheint nicht. Für eine spätere Version: nur ein direktes Kind (`:scope > .vjs-playback-rate`) als Bezugspunkt nehmen.
- **Medien außerhalb des Dokuments:** Elemente in Shadow DOM und nie eingefügte `new Audio()` sieht der Listener auf `document` nicht; sie behalten ihre Geschwindigkeit.

## Sicherheit

- Kein nachgeladener Code, kein `eval`, kein `innerHTML`; Texte nur über `textContent`.
- Standard-Content-Security-Policy von Manifest V3; das Popup lädt nur `common.js` und `popup.js` aus dem Paket.
- Das Content-Script läuft isoliert von den Skripten der Seite, ändert nur die Geschwindigkeit der Medien-Elemente und fügt ein Element hinzu.
- Gespeicherte Werte gehen immer durch `TURBO.sanitize`, bevor sie verwendet werden.
- `permissions.request` steht direkt im Klick-Handler des Popups, so wie Firefox es verlangt.

## Tests

| Ebene | Befehl | Was geprüft wird |
|---|---|---|
| Unit-Tests | `npm test` | `common.js` (Standardwerte, `sanitize`, `load`, `formatRate`), `background.js` (Abzeichen, Titel, Kürzen auf vier Zeichen, Reaktion auf `storage.onChanged` und `onStartup`) mit gemockter Browser-API, `content.js` mit einem kleinen Fake-DOM, dazu Manifest, Popup-Stufen, Versionsnummern und Dokumentation |
| Ende-zu-Ende | `npm run test:e2e` | das echte Content-Script und das echte Popup in Firefox mit einem Test-Player |
| Popup | `npm run test:popup` | das Popup mit gestubbter Browser-API in hell und dunkel: Zustände, Eingaben, Hinweis bei fehlendem Zugriff, Screenshots |
| Paket | `npm run build && npm run check:package` | das Paket enthält nur die Erweiterung und LICENSE, Byte für Byte wie im Repository |

**Fake-DOM für content.js:** Die Unit-Tests laden `common.js` und `content.js` unverändert in einen `vm`-Kontext. Das Fake-DOM bildet nur nach, was `content.js` nutzt: Capture-Listener auf `document`, Medien-Elemente, deren Setter für `playbackRate` und `defaultPlaybackRate` ein `ratechange` in eine Warteschlange stellen (wie der Browser), Klassen-Selektoren, `closest`, `insertBefore` und `after`. Eine gesteuerte Uhr für `performance.now()` prüft das Fenster von einer Sekunde und die Grenze von 20 Korrekturen in 5 Sekunden genau an den Rändern. Läuft die Warteschlange nicht leer, schlägt der Test fehl; so fiele eine Endlosschleife auf.

**Ende-zu-Ende mit Firefox:** `test/e2e/run_e2e.py` installiert eine Testkopie der Erweiterung, die sich nur in einem Punkt unterscheidet: Das Content-Script gilt zusätzlich für `http://127.0.0.1/*`. Dort läuft ein Test-Player, der nur die Klassen von Video.js nachbildet, auf die sich `content.js` verlässt, und ein stilles WAV abspielt, das das Skript selbst erzeugt. Das Popup ist das echte der installierten Erweiterung, in einem Tab geöffnet; ein Klick dort geht also wie im Alltag über `storage.local` zum Content-Script. Weil WebDriver keine `moz-extension://`-Seiten öffnen darf, öffnet der Test den Tab aus der Browser-Oberfläche, dafür braucht geckodriver 0.36 oder neuer mit `--allow-system-access`. Jedes Szenario bekommt ein frisches Firefox-Profil:

- Geschwindigkeit beim Laden und beim Abspielen, für `<audio>` und für später erzeugte Videos
- Geschwindigkeitsknopf des Players, der seine Listener erst spät anhängt
- echte Restzeit: Text, Tooltip, Position in der Leiste, Farbe aus `player.css`, Ausblenden bei 1×, Leiste ohne Restzeit, Video außerhalb eines Video.js-Players
- Wahl im Player-Menü: bleibt, übersteht einen Quellwechsel und ein Zurücksetzen, das nächste Video (neu geladene Seite) startet wieder mit 2×
- Zurücksetzen durch den Player und eine Seite, die dauernd zurücksetzt: genau 20 Korrekturen, danach Ruhe; ein Klick auf Play setzt wieder 2×, solange die Seite nicht erneut zurücksetzt
- Player, der kurz nach dem Start (100 ms) selbst auf 1× zurücksetzt: nach einem per Skript gestarteten Abspielen wieder 2×, nach einem Klick auf Play bleibt 1× (bekannte Grenze), eine Wahl im Player-Menü hilft
- Popup: Änderung wirkt sofort, Abzeichen und Titel, eine Popup-Änderung ersetzt die Wahl im Player
- Ausschalten und Einschalten
- verschachtelte iframes und ein `about:blank`-Frame

Keine Prüfung hängt von einer Tonausgabe oder vom Fortschreiten der Wiedergabe ab: Positionen werden durch Springen gesetzt, und `play()` hat ein Zeitlimit. So verhält sich ein CI-Runner ohne Soundkarte wie ein Desktop.

**Hängender Browser:** Hängt oder stürzt der Browser in einem Szenario ab (WebDriver-Fehler oder ein Aufruf, der in die Zeitgrenze läuft), läuft das Szenario genau einmal mit frischem Profil neu. So wird ein langsamer CI-Runner nicht zum roten Build; eine fehlgeschlagene Prüfung wird dagegen nie wiederholt.

**CI:** Der Workflow `ci.yml` führt bei jedem Push auf `main` und bei jedem Pull Request zwei Jobs aus: Unit-Tests unter Node.js 22 und 26, `web-ext lint`, Build und Paketprüfung; parallel dazu die Firefox-Tests headless auf `ubuntu-latest` mit dem dort installierten Firefox und geckodriver. Die Screenshots des Popups werden als Artefakt hochgeladen. Alle Actions sind auf einen Commit-Hash festgelegt, `web-ext` (in `package.json`) und Selenium (in `test/e2e/requirements.txt`) auf eine feste Version; Dependabot hält die Actions und Selenium aktuell.

**Von Hand:** Echte Kursseiten brauchen eine Anmeldung in der AWS Academy und lassen sich nicht automatisch testen. Vor einer neuen Version wird deshalb einmal auf einer echten Kursseite geprüft: Abzeichen, Konsolenmeldung `[Video Turbo] 2× aktiv in https://…`, echte Restzeit, Wahl im Player-Menü und Ausschalten.
