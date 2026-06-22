const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const { PDFDocument } = require('pdf-lib');
const archiverModule = require('archiver');
const createZipArchive = () => {
  if (typeof archiverModule === 'function') {
    return archiverModule('zip', { zlib: { level: 9 } });
  }
  if (typeof archiverModule.default === 'function') {
    return archiverModule.default('zip', { zlib: { level: 9 } });
  }
  if (typeof archiverModule.create === 'function') {
    return archiverModule.create('zip', { zlib: { level: 9 } });
  }
  if (typeof archiverModule.ZipArchive === 'function') {
    return new archiverModule.ZipArchive({ zlib: { level: 9 } });
  }
  throw new Error('ZIP-Modul konnte nicht initialisiert werden.');
};

const app = express();
const PORT = process.env.PORT || 3000;

const ROOT = __dirname;
const UPLOAD_DIR = path.join(ROOT, 'uploads');
const OUTPUT_DIR = path.join(ROOT, 'output');
const TEMP_DIR = path.join(ROOT, 'temp');

const FILE_RETENTION_HOURS = Number(process.env.FILE_RETENTION_HOURS || 24);
const CLEANUP_INTERVAL_MINUTES = Number(process.env.CLEANUP_INTERVAL_MINUTES || 60);

for (const dir of [UPLOAD_DIR, OUTPUT_DIR, TEMP_DIR]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

const upload = multer({
  dest: UPLOAD_DIR,
  limits: { fileSize: 300 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf')) cb(null, true);
    else cb(new Error('Bitte eine PDF-Datei hochladen.'));
  }
});

app.use('/pdfjs', express.static(path.join(ROOT, 'node_modules', 'pdfjs-dist', 'build')));
app.use(express.static(path.join(ROOT, 'public')));
app.use(express.json());

app.get('/api/ping', (req, res) => {
  res.json({ success: true, message: 'Server läuft' });
});

function mmToPt(mm) {
  return Number(mm) * 72 / 25.4;
}

function asNumber(value, fallback = 0) {
  const n = Number(String(value ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
}

function uniqueRunId() {
  return new Date().toISOString().replace(/[-:.TZ]/g, '') + '-' + Math.random().toString(16).slice(2, 8);
}

async function extractPageTexts(pdfPath) {
  // pdfjs-dist v6 ist ESM. Deshalb dynamischer Import in CommonJS.
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(await fsp.readFile(pdfPath));
  const loadingTask = pdfjsLib.getDocument({ data, disableWorker: true });
  const doc = await loadingTask.promise;
  const texts = [];

  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const textContent = await page.getTextContent();
    texts[i] = textContent.items.map(item => item.str).join(' ');
  }

  if (typeof doc.cleanup === 'function') await doc.cleanup();
  if (loadingTask && typeof loadingTask.destroy === 'function') await loadingTask.destroy();
  return texts;
}

function findMaterialNumber(text) {
  if (!text) return null;
  const normalized = text.replace(/\s+/g, ' ');
  const matches = [...normalized.matchAll(/\b(\d{6})-\d{6,}(?:_\d+)?\b/g)].map(m => m[1]);
  if (matches.length === 0) return null;

  // Bei doppelten Nutzen steht dieselbe Nummer mehrfach. Wir nehmen die erste unterschiedliche Nummer.
  return [...new Set(matches)][0];
}

async function createCroppedSinglePagePdf(sourceDoc, sourcePageIndex, crop, outPath) {
  const srcPage = sourceDoc.getPage(sourcePageIndex);
  const srcSize = srcPage.getSize();

  const x = mmToPt(crop.x);
  const yTop = mmToPt(crop.y);
  const w = mmToPt(crop.w);
  const h = mmToPt(crop.h);

  // Eingabe-Koordinaten sind praxisfreundlich: X/Y ab oben links in mm.
  // PDF-Koordinaten sind ab unten links.
  const left = x;
  const bottom = srcSize.height - yTop - h;
  const right = left + w;
  const top = bottom + h;

  const outDoc = await PDFDocument.create();
  const embeddedPage = await outDoc.embedPage(srcPage, { left, bottom, right, top });
  const page = outDoc.addPage([w, h]);
  page.drawPage(embeddedPage, { x: 0, y: 0, width: w, height: h });

  const bytes = await outDoc.save();
  await fsp.writeFile(outPath, bytes);
}

async function zipDirectory(sourceDir, zipPath) {
  await new Promise((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = createZipArchive();
    output.on('close', resolve);
    archive.on('error', reject);
    archive.pipe(output);
    archive.directory(sourceDir, false);
    archive.finalize();
  });
}

app.post('/api/process', upload.single('pdf'), async (req, res) => {
  const runId = uniqueRunId();
  const runOutputDir = path.join(OUTPUT_DIR, runId);
  await fsp.mkdir(runOutputDir, { recursive: true });

  try {
    if (!req.file) throw new Error('Keine PDF-Datei erhalten.');

    const inputPath = req.file.path;
    const originalName = req.file.originalname;

    const sourceBytes = await fsp.readFile(inputPath);
    const sourceDoc = await PDFDocument.load(sourceBytes);
    const pageCount = sourceDoc.getPageCount();
    const pageTexts = await extractPageTexts(inputPath);

    const start = Math.max(1, Math.trunc(asNumber(req.body.start, 1)));
    const end = Math.min(pageCount, Math.trunc(asNumber(req.body.end, pageCount)));
    const mode = String(req.body.mode || 'range');
    const searchNumber = String(req.body.searchNumber || '').trim();
    const crop = {
      x: asNumber(req.body.x, 0),
      y: asNumber(req.body.y, 0),
      w: asNumber(req.body.w, 210),
      h: asNumber(req.body.h, 297)
    };

    if (start > end) throw new Error('Startseite darf nicht größer als Schlussseite sein.');
    if (crop.w <= 0 || crop.h <= 0) throw new Error('Breite und Höhe müssen größer als 0 sein.');

    const log = [];
    const usedNames = new Map();
    let created = 0;
    const pagesToProcess = [];

    if (mode === 'search') {
      if (!/^\d{6}$/.test(searchNumber)) {
        throw new Error('Bitte eine 6-stellige Materialnummer eingeben.');
      }

      const searchRegex = new RegExp(`\\b${searchNumber}-\\d{6,}(?:_\\d+)?\\b`);
      for (let pageNo = start; pageNo <= end; pageNo++) {
        if (searchRegex.test(pageTexts[pageNo] || '')) {
          pagesToProcess.push(pageNo);
          log.push(`Materialnummer ${searchNumber} auf Seite ${pageNo} gefunden.`);
          break;
        }
      }

      if (pagesToProcess.length === 0) {
        throw new Error(`Materialnummer ${searchNumber} wurde im gewählten Seitenbereich nicht gefunden.`);
      }
    } else {
      for (let pageNo = start; pageNo <= end; pageNo++) {
        pagesToProcess.push(pageNo);
      }
    }

    for (const pageNo of pagesToProcess) {
      const material = findMaterialNumber(pageTexts[pageNo]);
      if (!material) {
        log.push(`Seite ${pageNo}: keine Materialnummer im Muster 123456-xxxxxx gefunden.`);
        continue;
      }

      let fileName = `${material}.pdf`;
      if (usedNames.has(fileName)) {
        const count = usedNames.get(fileName) + 1;
        usedNames.set(fileName, count);
        fileName = `${material}_${count}.pdf`;
        log.push(`Seite ${pageNo}: doppelte Materialnummer ${material}; gespeichert als ${fileName}.`);
      } else {
        usedNames.set(fileName, 1);
      }

      const outPath = path.join(runOutputDir, fileName);
      await createCroppedSinglePagePdf(sourceDoc, pageNo - 1, crop, outPath);
      created++;
      log.push(`Seite ${pageNo}: ${fileName} erstellt.`);
    }

    await fsp.writeFile(path.join(runOutputDir, '_log.txt'), log.join('\n'), 'utf8');
    const zipName = `${path.parse(originalName).name}_${runId}.zip`;
    const zipPath = path.join(TEMP_DIR, zipName);
    await zipDirectory(runOutputDir, zipPath);

    res.json({
      success: true,
      message: `${created} PDF-Datei(en) erzeugt.`,
      created,
      pageCount,
      log,
      downloadUrl: `/api/download/${encodeURIComponent(zipName)}`
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

app.get('/api/download/:zipName', async (req, res) => {
  const zipName = path.basename(req.params.zipName);
  const zipPath = path.join(TEMP_DIR, zipName);
  if (!fs.existsSync(zipPath)) return res.status(404).send('ZIP nicht gefunden.');
  res.download(zipPath, zipName);
});

async function cleanupOldFiles() {
  const maxAgeMs = FILE_RETENTION_HOURS * 60 * 60 * 1000;
  const dirs = [UPLOAD_DIR, OUTPUT_DIR, TEMP_DIR];

  for (const dir of dirs) {
    const entries = await fsp.readdir(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const stat = await fsp.stat(fullPath);
      const ageMs = Date.now() - stat.mtimeMs;

      if (ageMs > maxAgeMs) {
        await fsp.rm(fullPath, { recursive: true, force: true });
        console.log(`Cleanup gelöscht: ${fullPath}`);
      }
    }
  }
}

setInterval(() => {
  cleanupOldFiles().catch(err => {
    console.error('Cleanup-Fehler:', err.message);
  });
}, CLEANUP_INTERVAL_MINUTES * 60 * 1000);

cleanupOldFiles().catch(err => {
  console.error('Cleanup-Fehler beim Start:', err.message);
});

app.listen(PORT, () => {
  console.log(`PDF Label Splitter läuft: http://localhost:${PORT}`);
});
