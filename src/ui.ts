import { generateHalftone, generateDots, DEFAULT_PARAMS, type HalftoneParams, type Dot } from './halftone';

// ── State ──────────────────────────────────────────────────────────────────
let imageData: ImageData | null = null;
let previewImageData: ImageData | null = null;
let fullWidth = 0;
let fullHeight = 0;
let hasSelection = false;
let isApplying = false;

const PREVIEW_MAX = 300;

// ── DOM refs ───────────────────────────────────────────────────────────────
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const selectionBar = $<HTMLDivElement>('selectionBar');
const selectionName = $<HTMLSpanElement>('selectionName');
const selectionDims = $<HTMLSpanElement>('selectionDims');
const previewCanvas = $<HTMLCanvasElement>('previewCanvas');
const previewPlaceholder = $<HTMLSpanElement>('previewPlaceholder');
const previewStats = $<HTMLSpanElement>('previewStats');
const previewWarning = $<HTMLSpanElement>('previewWarning');
const progressBar = $<HTMLDivElement>('progressBar');
const progressFill = $<HTMLDivElement>('progressFill');
const refreshBtn = $<HTMLButtonElement>('refreshBtn');
const applyBtn = $<HTMLButtonElement>('applyBtn');
const toast = $<HTMLDivElement>('toast');

// Sliders
const spacingInput = $<HTMLInputElement>('spacing');
const dotRadiusInput = $<HTMLInputElement>('dotRadius');
const thresholdInput = $<HTMLInputElement>('threshold');
const exportScaleInput = $<HTMLInputElement>('exportScale');
const dotColorInput = $<HTMLInputElement>('dotColor');
const gridTypeInput = $<HTMLSelectElement>('gridType');
const invertInput = $<HTMLInputElement>('invert');
const variableSizeInput = $<HTMLInputElement>('variableSize');
const variableSizeFactorInput = $<HTMLInputElement>('variableSizeFactor');
const variableSizeRow = $<HTMLDivElement>('variableSizeRow');
const backgroundInput = $<HTMLInputElement>('background');
const backgroundColorInput = $<HTMLInputElement>('backgroundColor');
const bgColorRow = $<HTMLDivElement>('bgColorRow');

// Value displays
const spacingVal = $<HTMLSpanElement>('spacingVal');
const dotRadiusVal = $<HTMLSpanElement>('dotRadiusVal');
const thresholdVal = $<HTMLSpanElement>('thresholdVal');
const exportScaleVal = $<HTMLSpanElement>('exportScaleVal');
const variableSizeFactorVal = $<HTMLSpanElement>('variableSizeFactorVal');

// ── Helpers ────────────────────────────────────────────────────────────────

function readParams(): HalftoneParams {
  return {
    spacing: parseFloat(spacingInput.value),
    dotRadius: parseFloat(dotRadiusInput.value),
    threshold: parseInt(thresholdInput.value),
    dotColor: dotColorInput.value,
    invert: invertInput.checked,
    variableSize: variableSizeInput.checked,
    variableSizeFactor: parseFloat(variableSizeFactorInput.value),
    gridType: gridTypeInput.value as 'square' | 'hex',
    background: backgroundInput.checked,
    backgroundColor: backgroundColorInput.value,
  };
}

function showToast(msg: string, duration = 3000) {
  toast.textContent = msg;
  toast.classList.add('visible');
  setTimeout(() => toast.classList.remove('visible'), duration);
}

async function decodePNG(bytes: Uint8Array): Promise<ImageData> {
  const blob = new Blob([bytes], { type: 'image/png' });
  const url = URL.createObjectURL(blob);

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Failed to decode image'));
    image.src = url;
  });

  URL.revokeObjectURL(url);

  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, img.width, img.height);
}

function downsample(source: ImageData, maxDim: number): ImageData {
  const scale = Math.min(1, maxDim / Math.max(source.width, source.height));
  if (scale >= 1) return source;

  const w = Math.round(source.width * scale);
  const h = Math.round(source.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext('2d')!;
  ctx.putImageData(source, 0, 0);

  const smallCanvas = document.createElement('canvas');
  smallCanvas.width = w;
  smallCanvas.height = h;
  const smallCtx = smallCanvas.getContext('2d')!;
  smallCtx.drawImage(canvas, 0, 0, w, h);

  return smallCtx.getImageData(0, 0, w, h);
}

// ── Preview ────────────────────────────────────────────────────────────────

let debounceTimer: number | null = null;

function schedulePreview() {
  if (!previewImageData) return;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(renderPreview, 50) as unknown as number;
}

function renderPreview() {
  if (!previewImageData) return;

  const params = readParams();
  // Scale params for preview resolution
  const scaleRatio = previewImageData.width / fullWidth;
  const previewParams: HalftoneParams = {
    ...params,
    spacing: Math.max(2, params.spacing * scaleRatio),
    dotRadius: Math.max(0.5, params.dotRadius * scaleRatio),
  };

  const dots = generateDots(
    previewImageData.data,
    previewImageData.width,
    previewImageData.height,
    previewParams
  );

  // Draw on preview canvas
  const ctx = previewCanvas.getContext('2d')!;
  const cw = previewImageData.width;
  const ch = previewImageData.height;
  previewCanvas.width = cw;
  previewCanvas.height = ch;

  if (params.background) {
    ctx.fillStyle = params.backgroundColor;
    ctx.fillRect(0, 0, cw, ch);
  } else {
    ctx.clearRect(0, 0, cw, ch);
  }

  ctx.fillStyle = params.dotColor;
  for (const dot of dots) {
    ctx.beginPath();
    ctx.arc(dot.cx, dot.cy, dot.r, 0, Math.PI * 2);
    ctx.fill();
  }

  previewPlaceholder.style.display = 'none';
  previewCanvas.style.display = 'block';

  // Estimate full-res dot count
  const fullScaleRatio = fullWidth / previewImageData.width;
  const estimatedDots = dots.length; // rough — same grid density ratio
  previewStats.textContent = `~${estimatedDots.toLocaleString()} dots`;
  previewStats.style.display = 'block';

  if (estimatedDots > 50000) {
    previewWarning.textContent = 'Dense! May be slow';
    previewWarning.style.display = 'block';
  } else {
    previewWarning.style.display = 'none';
  }
}

// ── Apply ──────────────────────────────────────────────────────────────────

function applyHalftone() {
  if (!imageData || isApplying) return;
  isApplying = true;
  applyBtn.disabled = true;
  applyBtn.textContent = 'Processing...';
  progressBar.classList.add('active');
  progressFill.style.width = '30%';

  // Use setTimeout to let the UI update before heavy computation
  setTimeout(() => {
    const params = readParams();
    const result = generateHalftone(
      imageData!.data,
      imageData!.width,
      imageData!.height,
      params
    );

    progressFill.style.width = '90%';

    parent.postMessage({ pluginMessage: { type: 'apply-svg', svg: result.svg } }, '*');

    progressFill.style.width = '100%';
    setTimeout(() => {
      progressBar.classList.remove('active');
      progressFill.style.width = '0%';
      applyBtn.textContent = 'Apply to Canvas';
      applyBtn.disabled = false;
      isApplying = false;
    }, 300);
  }, 16);
}

// ── Message handling from plugin main thread ───────────────────────────────

window.onmessage = async (event) => {
  const msg = event.data.pluginMessage;
  if (!msg) return;

  switch (msg.type) {
    case 'image-data': {
      const bytes = msg.bytes as Uint8Array;
      fullWidth = Math.round(msg.nodeWidth * msg.scale);
      fullHeight = Math.round(msg.nodeHeight * msg.scale);

      try {
        imageData = await decodePNG(bytes);
        fullWidth = imageData.width;
        fullHeight = imageData.height;
        previewImageData = downsample(imageData, PREVIEW_MAX);
        applyBtn.disabled = false;
        renderPreview();
      } catch {
        showToast('Failed to decode image');
      }
      break;
    }

    case 'selection-changed': {
      hasSelection = true;
      selectionBar.classList.remove('empty');
      selectionName.textContent = msg.name;
      selectionDims.textContent = `${Math.round(msg.width)}×${Math.round(msg.height)}`;
      refreshBtn.disabled = false;

      // Auto-export on selection change
      parent.postMessage(
        { pluginMessage: { type: 'export-selection', scale: parseFloat(exportScaleInput.value) } },
        '*'
      );
      break;
    }

    case 'selection-cleared': {
      hasSelection = false;
      selectionBar.classList.add('empty');
      selectionName.textContent = 'Select a layer to begin';
      selectionDims.textContent = '';
      refreshBtn.disabled = true;
      applyBtn.disabled = true;
      imageData = null;
      previewImageData = null;
      previewCanvas.style.display = 'none';
      previewPlaceholder.style.display = 'block';
      previewStats.style.display = 'none';
      previewWarning.style.display = 'none';
      break;
    }

    case 'apply-success': {
      showToast('Halftone SVG created!');
      break;
    }

    case 'error': {
      showToast(msg.message);
      break;
    }
  }
};

// ── Event listeners ────────────────────────────────────────────────────────

// Sliders: update value display + preview
function bindSlider(input: HTMLInputElement, display: HTMLSpanElement, format: (v: string) => string = (v) => v) {
  input.addEventListener('input', () => {
    display.textContent = format(input.value);
    schedulePreview();
  });
}

bindSlider(spacingInput, spacingVal);
bindSlider(dotRadiusInput, dotRadiusVal, (v) => parseFloat(v).toFixed(1));
bindSlider(thresholdInput, thresholdVal);
bindSlider(exportScaleInput, exportScaleVal, (v) => `${v}x`);
bindSlider(variableSizeFactorInput, variableSizeFactorVal, (v) => parseFloat(v).toFixed(2));

// Color inputs
dotColorInput.addEventListener('input', schedulePreview);
backgroundColorInput.addEventListener('input', schedulePreview);

// Select
gridTypeInput.addEventListener('change', schedulePreview);

// Toggles
invertInput.addEventListener('change', schedulePreview);

variableSizeInput.addEventListener('change', () => {
  variableSizeRow.style.display = variableSizeInput.checked ? 'flex' : 'none';
  schedulePreview();
});

backgroundInput.addEventListener('change', () => {
  bgColorRow.style.display = backgroundInput.checked ? 'flex' : 'none';
  schedulePreview();
});

// Export scale triggers re-export
exportScaleInput.addEventListener('change', () => {
  if (hasSelection) {
    parent.postMessage(
      { pluginMessage: { type: 'export-selection', scale: parseFloat(exportScaleInput.value) } },
      '*'
    );
  }
});

// Buttons
refreshBtn.addEventListener('click', () => {
  if (hasSelection) {
    parent.postMessage(
      { pluginMessage: { type: 'export-selection', scale: parseFloat(exportScaleInput.value) } },
      '*'
    );
  }
});

applyBtn.addEventListener('click', applyHalftone);
