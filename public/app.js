import * as pdfjsLib from '/pdfjs/pdf.mjs';
pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.mjs';

const form = document.getElementById('processForm');
const statusBox = document.getElementById('status');
const logBox = document.getElementById('log');
const downloadLink = document.getElementById('download');
const fileInput = document.getElementById('pdf');

const modeInputs = document.querySelectorAll('input[name="mode"]');
const searchNumberRow = document.getElementById('searchNumberRow');
const searchNumberInput = form.elements.searchNumber;

const canvas = document.getElementById('pdfCanvas');
const ctx = canvas.getContext('2d');
const previewWrap = document.getElementById('previewWrap');
const cropOverlay = document.getElementById('cropOverlay');
const pageInfo = document.getElementById('pageInfo');
const prevPageBtn = document.getElementById('prevPage');
const nextPageBtn = document.getElementById('nextPage');

let previewPdf = null;
let currentPage = 1;
let currentScale = 1;
let rendering = false;

function updateModeUi() {
  const mode = form.elements.mode.value;
  const isSearch = mode === 'search';
  searchNumberRow.classList.toggle('hidden', !isSearch);
  searchNumberInput.required = isSearch;
}

modeInputs.forEach(input => input.addEventListener('change', updateModeUi));
updateModeUi();

function setField(name, value) {
  form.elements[name].value = value;
}

function parseGermanNumber(value, fallback = 0) {
  const n = Number(String(value ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
}

function mmToPt(mm) {
  return Number(mm) * 72 / 25.4;
}

function updateCropOverlay() {
  if (!previewPdf || !canvas.width || !canvas.height) {
    cropOverlay.classList.add('hidden');
    return;
  }

  const xMm = parseGermanNumber(form.elements.x.value, 0);
  const yMm = parseGermanNumber(form.elements.y.value, 0);
  const wMm = parseGermanNumber(form.elements.w.value, 0);
  const hMm = parseGermanNumber(form.elements.h.value, 0);

  if (wMm <= 0 || hMm <= 0) {
    cropOverlay.classList.add('hidden');
    return;
  }

  const x = mmToPt(xMm) * currentScale;
  const y = mmToPt(yMm) * currentScale;
  const w = mmToPt(wMm) * currentScale;
  const h = mmToPt(hMm) * currentScale;

  cropOverlay.style.left = `${x}px`;
  cropOverlay.style.top = `${y}px`;
  cropOverlay.style.width = `${w}px`;
  cropOverlay.style.height = `${h}px`;
  cropOverlay.classList.remove('hidden');
}

async function renderPreviewPage() {
  if (!previewPdf || rendering) return;
  rendering = true;

  try {
    const page = await previewPdf.getPage(currentPage);
    const baseViewport = page.getViewport({ scale: 1 });

    const maxWidth = Math.min(900, previewWrap.clientWidth || 900);
    currentScale = maxWidth / baseViewport.width;
    const viewport = page.getViewport({ scale: currentScale });

    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    canvas.style.width = `${canvas.width}px`;
    canvas.style.height = `${canvas.height}px`;
    previewWrap.style.width = `${canvas.width}px`;
    previewWrap.style.height = `${canvas.height}px`;

    await page.render({ canvasContext: ctx, viewport }).promise;

    pageInfo.textContent = `Seite ${currentPage} von ${previewPdf.numPages}`;
    prevPageBtn.disabled = currentPage <= 1;
    nextPageBtn.disabled = currentPage >= previewPdf.numPages;

    updateCropOverlay();
  } catch (error) {
    statusBox.textContent = 'Vorschaufehler: ' + error.message;
  } finally {
    rendering = false;
  }
}

fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  cropOverlay.classList.add('hidden');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (!file) {
    previewPdf = null;
    pageInfo.textContent = 'Keine PDF geladen';
    prevPageBtn.disabled = true;
    nextPageBtn.disabled = true;
    return;
  }

  statusBox.textContent = 'Lade Vorschau ...';

  try {
    const buffer = await file.arrayBuffer();
    previewPdf = await pdfjsLib.getDocument({ data: buffer }).promise;
    currentPage = Math.min(Math.max(1, parseInt(form.elements.start.value || '1', 10)), previewPdf.numPages);
    form.elements.end.value = Math.min(parseInt(form.elements.end.value || previewPdf.numPages, 10), previewPdf.numPages);
    await renderPreviewPage();
    statusBox.textContent = 'Vorschau geladen. Bereit.';
  } catch (error) {
    previewPdf = null;
    statusBox.textContent = 'Vorschau konnte nicht geladen werden: ' + error.message;
  }
});

prevPageBtn.addEventListener('click', async () => {
  if (!previewPdf || currentPage <= 1) return;
  currentPage--;
  await renderPreviewPage();
});

nextPageBtn.addEventListener('click', async () => {
  if (!previewPdf || currentPage >= previewPdf.numPages) return;
  currentPage++;
  await renderPreviewPage();
});

form.elements.start.addEventListener('change', async () => {
  if (!previewPdf) return;
  const requested = parseInt(form.elements.start.value || '1', 10);
  currentPage = Math.min(Math.max(1, requested), previewPdf.numPages);
  await renderPreviewPage();
});

['x', 'y', 'w', 'h'].forEach(name => {
  form.elements[name].addEventListener('input', updateCropOverlay);
});

window.addEventListener('resize', () => {
  if (previewPdf) renderPreviewPage();
});

document.querySelectorAll('[data-profile]').forEach(button => {
  button.addEventListener('click', () => {
    const profile = button.dataset.profile;
    if (profile === 'a6') {
      setField('x', '0,25'); setField('y', '0'); setField('w', '148'); setField('h', '105');
    }
    if (profile === 'a5') {
      setField('x', '0'); setField('y', '0,25'); setField('w', '210'); setField('h', '148');
    }
    if (profile === 'a7') {
      setField('x', '0'); setField('y', '0'); setField('w', '105'); setField('h', '74');
    }
    updateCropOverlay();
  });
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  downloadLink.classList.add('hidden');
  logBox.textContent = '';
  statusBox.textContent = 'Verarbeite PDF ...';

  const submitButton = form.querySelector('button[type="submit"]');
  submitButton.disabled = true;

  try {
    const formData = new FormData(form);
    const response = await fetch('/api/process', { method: 'POST', body: formData });
    const data = await response.json();

    if (!response.ok || !data.success) throw new Error(data.message || 'Unbekannter Fehler');

    statusBox.textContent = data.message;
    logBox.textContent = (data.log || []).join('\n');
    downloadLink.href = data.downloadUrl;
    downloadLink.classList.remove('hidden');
  } catch (error) {
    statusBox.textContent = 'Fehler: ' + error.message;
  } finally {
    submitButton.disabled = false;
  }
});
