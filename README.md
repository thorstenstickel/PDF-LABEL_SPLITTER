# PDF Label Splitter

Lokales Node.js-Tool zum Zerlegen von Mehrfachnutzen-PDFs in zugeschnittene Einzel-PDFs.

## Start

```cmd
npm install
npm run dev
```

Dann öffnen:

```text
http://localhost:3000
```

## Neu in dieser Version

- Modus **Seitenbereich verarbeiten**: verarbeitet Startseite bis Schlussseite.
- Modus **Eine Materialnummer suchen**: sucht eine 6-stellige Materialnummer, z. B. `247329`, im gewählten Seitenbereich und extrahiert nur die erste passende Seite.
- Die ZIP-Erzeugung ist robuster gegen unterschiedliche `archiver`-Exports.

## Hinweis

X/Y/Breite/Höhe werden in mm angegeben. X/Y werden von oben links gemessen.
