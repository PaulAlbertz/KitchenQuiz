# E3/DC KitchenQuiz

Statische TV-Anwendung: https://paulalbertz.github.io/KitchenQuiz/

Das Quiz läuft automatisch und endlos. Jede Frage und alle vier Antworten
stehen gleichzeitig auf Deutsch (groß) und Englisch (darunter) auf dem Bildschirm.
Nach 20 Sekunden wird die richtige Antwort für 10 Sekunden grün hervorgehoben.
Danach folgt die nächste Frage. Fragen und Antwortpositionen werden standardmäßig
bei jedem Durchlauf gemischt.

Während der Antwortauflösung erscheint der QR-Code aus der ursprünglichen
TKS-Slide anstelle des Produktbilds. Er bleibt für die gesamte Auflösung sichtbar
und verschwindet mit der nächsten Frage. Während der Frage wird **kein QR-Code**
gezeigt. Die Frageanzahl wird bewusst nicht angezeigt; nur die verbleibende Zeit.

## Auf dem Küchen-Fernseher

Die URL im TV-Browser öffnen; das Quiz startet automatisch ohne eingeblendete
Steuerknöpfe. Den Vollbild-/Kiosk-Modus des TV-Browsers verwenden.
Browser erlauben programmatisches Vollbild erst nach einer Benutzeraktion.
Kein Login, Ton oder Backend erforderlich.
Die Darstellung ist für 16:9 ausgelegt; auf Smartphones werden Antworten gestapelt.
Bei angeschlossener Tastatur pausiert die Leertaste; **F** schaltet Vollbild um.
Ein ausgeblendeter Browser-Tab pausiert die Zeit automatisch.
Reduzierte Bewegung wird gemäß der Browser-Einstellung respektiert.

## Zeiten ändern

In `config.json` die Werte `questionSeconds` und `answerSeconds` ändern.
Erlaubt sind positive Zahlen bis 3600 Sekunden. Mit `"shuffle": false`
werden Fragen und Antworten in Dateireihenfolge gezeigt. Nach Änderungen
die Seite neu laden. Die Dateien werden ohne Browser-Cache abgefragt.

## Fragen ergänzen

Die Inhalte liegen unabhängig von der Anwendung in `questions/*.json`,
gruppiert nach Themen. Jede Datei enthält ein JSON-Array. Eine neue Frage
in einer vorhandenen Datei ergänzen, oder eine neue Themendatei erstellen
und ihren Dateinamen in `questions/index.json` eintragen.

```json
{
  "id": "eindeutige-frage-id",
  "source": "slides/qntm.html",
  "de": {
    "topic": "qntm",
    "question": "Wie viel nutzbare Energie bietet ein qntm?",
    "answers": ["261 kWh", "125 kWh", "63 kWh", "1,5 kWh"]
  },
  "en": {
    "topic": "qntm",
    "question": "How much usable energy does a qntm provide?",
    "answers": ["261 kWh", "125 kWh", "63 kWh", "1.5 kWh"]
  },
  "correct": 0,
  "difficulty": "medium",
  "image": "assets/qntm.png",
  "imageAlt": { "de": "qntm Gewerbespeicher", "en": "qntm commercial storage" }
}
```

`correct` ist der **nullbasierte Index** der einzigen richtigen Antwort
(0 = erste, 3 = vierte). Deutsche und englische Antworten müssen in derselben
Reihenfolge stehen. Jede Frage benötigt eine eindeutige ID, eine Quellenangabe,
beide Übersetzungen und genau vier unterschiedliche Antwortmöglichkeiten.
Bilder sind optional: `image` und `imageAlt` gemeinsam weglassen.
`difficulty` ist optional und dient der Pflege: `easy`, `medium` oder `hard`.
Eigene PNG/JPG/WebP-Bilder in `assets/` ablegen; Dateinamen ohne Leerzeichen verwenden.
Texte kurz halten, damit sie aus der Entfernung innerhalb von 20 Sekunden lesbar sind.
Produktnamen immer **qntm**, **edsn**, **efy** und **EM 360°** schreiben.

## Quellen und Pflege

Die 86 Fragen wurden aus den 56 deutsch-/englischsprachigen TKS-Slides abgeleitet:
56 mittelschwere Fragen (eine pro Slide), 20 besonders schwere und 10 besonders
leichte, humorvoll formulierte Fragen. Mehrere Fragen können dieselbe Slide und
damit denselben QR-Code und dasselbe Bild nutzen.
`source` verweist auf die ursprüngliche Slide im bereitgestellten TKS-Ordner;
die Slides selbst sind nicht Bestandteil der veröffentlichten Website.
Bilder stammen ebenfalls aus TKS; das weiß-grüne SVG-Logo wurde separat vom
Auftraggeber bereitgestellt. Produkt- und Normangaben entsprechen
diesem Inhaltsstand, nicht automatisch zukünftigen Datenblättern oder Vorschriften.
Vor einer Aktualisierung Zahlen und technische Aussagen fachlich prüfen.
TKS wird durch diese Anwendung nicht verändert.

Die originalen QR-Ziele stehen in `qr-links.json`, zugeordnet über `source`.
Für neue Fragen dort bei Bedarf eine HTTPS-URL ergänzen. Ohne Eintrag gibt es
keinen QR-Code (wie bei der ursprünglichen ÜGS-Slide). URLs werden unverändert
kodiert, auch bestehende Prozentkodierung. Einige Ziele in `docs.e3dc.com`
können eine Anmeldung erfordern. Die Website benötigt dafür selbst keine
Anmeldung und lädt keine externen QR-Dienste: Der mitgelieferte Encoder
`assets/qrcode.min.js` stammt aus TKS (QRCode.js, MIT-Lizenz in
`assets/qrcode-LICENSE.txt`).

## Lokal starten und prüfen

Kein Build und keine npm-Pakete nötig. Die Seite muss über HTTP laufen,
nicht per Doppelklick als `file://` (JSON wird per `fetch` geladen).

```powershell
python -m http.server 8765
# http://localhost:8765 im Browser öffnen
node --test tests\quiz.test.mjs
```

Tests prüfen Inhalte, lokale Bilddateien, Antwortzuordnung, Zufallsreihenfolge,
konfigurierbare Zeiten und Pausen. GitHub Actions führt sie bei jedem Push aus.
GitHub Pages veröffentlicht direkt aus `main`, Verzeichnis `/` (Root).

Optionaler Browser-Test (lokalen HTTP-Server zuerst starten):

```powershell
npm exec --yes --package=playwright -- playwright install chromium
npm exec --yes --package=playwright --package=jsqr --package=pngjs -- node tests\browser.cjs
```

Dieser Test prüft den 20/10-Ablauf, QR-Sichtbarkeit, Fehlerzustände und alle
Fragen bei 720p, 1080p, 4K und auf einem Smartphone. Alle 55 QR-Ziele werden
aus Screenshots der tatsächlich gerenderten Codes wieder dekodiert.
Die Testwerkzeuge sind nicht Teil der veröffentlichten Anwendung.
