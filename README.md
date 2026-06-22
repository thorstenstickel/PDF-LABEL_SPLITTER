# PDF Label Splitter

Ein lokales Tool zum Zerlegen von Mehrfachnutzen-PDFs in zugeschnittene Einzel-PDFs. Die Anwendung läuft über eine Weboberfläche und erzeugt aus dem hochgeladenen PDF eine Zip-Datei mit den extrahierten Einzelseiten.

## Funktionen

- Verarbeitung eines Seitenbereichs von Startseite bis Schlussseite.
- Suche nach einer 6-stelligen Materialnummer und Extraktion der ersten passenden Seite.
- Zuschneiden der Seite auf einen definierten Bereich (X/Y/Breite/Höhe in mm).
- Ausgabe als einzelne PDF-Dateien und ZIP-Archiv.
- Automatische Bereinigung alter Dateien über konfigurierbare Umgebungsvariablen.

## Voraussetzungen

- Node.js 18 oder neuer
- npm
- Alternativ: Docker und Docker Compose

## Lokale Installation (Node)

1. Repository klonen oder in das Projektverzeichnis wechseln:

```powershell
cd c:\Users\thstickel\Documents\pdf-label-splitter
```

2. Abhängigkeiten installieren:

```powershell
npm install
```

3. Entwicklung starten:

```powershell
npm run dev
```

4. Produktionsstart:

```powershell
npm start
```

5. Im Browser öffnen:

```text
http://localhost:3000
```

## Docker Installation

### Option 1: Direkter Docker-Start

1. Image bauen:

```powershell
docker build -t pdf-label-splitter .
```

2. Container starten:

```powershell
docker run --rm -p 3000:3000 -v %cd%\uploads:/app/uploads -v %cd%\output:/app/output -v %cd%\temp:/app/temp pdf-label-splitter
```

> Hinweis: Unter PowerShell ersetzen Sie `%cd%` durch `${PWD}` oder den tatsächlichen Projektpfad, falls erforderlich.

### Option 2: Docker Compose

1. Compose starten:

```powershell
docker compose up -d
```

2. Logs anzeigen:

```powershell
docker compose logs -f
```

3. Compose stoppen:

```powershell
docker compose down
```

## Konfiguration

Die Docker-Compose-Datei definiert folgende Umgebungsvariablen:

- `FILE_RETENTION_HOURS` – Aufbewahrungszeitraum für hochgeladene Dateien und temporäre Ausgaben (Standard: `24`)
- `CLEANUP_INTERVAL_MINUTES` – Intervall für die regelmäßige Bereinigung alter Dateien (Standard: `60`)

## Verwendung

- Lade eine PDF-Datei hoch.
- Wähle einen Seitenbereich (`Startseite` und `Schlussseite`).
- Alternativ aktiviere den Suchmodus und gib eine 6-stellige Materialnummer ein.
- Definiere den Zuschnittbereich in Millimetern (`X`, `Y`, `Breite`, `Höhe`).
- Der Ursprung der Koordinaten ist oben links.
- Nach der Verarbeitung wird ein ZIP-Archiv mit den erzeugten Einzeldokumenten erzeugt.

## Verzeichnisstruktur

- `server.js` – Express-Server und PDF-Verarbeitung.
- `Dockerfile` – Docker-Image für die Anwendung.
- `docker-compose.yml` – Docker Compose-Service.
- `public/` – Weboberfläche.
- `uploads/` – Hochgeladene Dateien.
- `output/` – Erstellte Einzeldokumente.
- `temp/` – ZIP-Dateien und temporäre Dateien.

## Wichtige Hinweise

- Die Anwendung akzeptiert nur PDF-Dateien.
- Die Dateigröße ist begrenzt (bis zu 300 MB laut Konfiguration).
- Für den Suchmodus muss die Materialnummer als 6-stellige Ziffernfolge eingegeben werden.

## Fehlerbehebung

- Wenn `http://localhost:3000` nicht erreichbar ist, prüfe den gestarteten Prozess oder den Docker-Container.
- Bei Problemen mit Berechtigungen prüfe die Rechte auf die Verzeichnisse `uploads`, `output` und `temp`.
- Bei Fehlermeldungen während der Verarbeitung prüfe die Server-Konsole bzw. Docker-Logs.
