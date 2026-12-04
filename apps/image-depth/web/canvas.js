const canvas = document.querySelector('#preview');
const ctx = canvas.getContext('2d');
const zoomBar = document.querySelector('#stage-zoom');
const zoomResetBtn = document.querySelector('#zoom-reset');
let zoom = 1;
let panX = 0;
let panY = 0;
let panState = null;
let draggedRecently = false;

function applyTransform() {
  canvas.style.transform = zoom === 1 && panX === 0 && panY === 0
    ? ''
    : `translate(${panX}px, ${panY}px) scale(${zoom})`;
  canvas.style.cursor = zoom > 1 ? (panState?.moved ? 'grabbing' : 'grab') : 'crosshair';
  if (zoomResetBtn) zoomResetBtn.textContent = `${Math.round(zoom * 100)}%`;
  if (zoomBar) zoomBar.hidden = canvas.hidden;
}

export function setZoom(next, anchorX = null, anchorY = null) {
  const clamped = Math.max(1, Math.min(8, next));
  if (clamped === 1) {
    zoom = 1;
    panX = 0;
    panY = 0;
    applyTransform();
    return;
  }
  if (anchorX !== null && anchorY !== null) {
    const rect = canvas.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const ratio = clamped / zoom;
    panX += (anchorX - cx) * (1 - ratio);
    panY += (anchorY - cy) * (1 - ratio);
  }
  zoom = clamped;
  applyTransform();
}

export function resetZoom() {
  setZoom(1);
}

export function getZoom() {
  return zoom;
}

export function consumeDragged() {
  const v = draggedRecently;
  draggedRecently = false;
  return v;
}

canvas.addEventListener('wheel', event => {
  if (canvas.hidden) return;
  event.preventDefault();
  const factor = event.deltaY < 0 ? 1.18 : 1 / 1.18;
  setZoom(zoom * factor, event.clientX, event.clientY);
}, { passive: false });

canvas.addEventListener('pointerdown', event => {
  if (canvas.hidden || event.button !== 0 || zoom <= 1) return;
  panState = { x: event.clientX, y: event.clientY, px: panX, py: panY, moved: false };
  canvas.setPointerCapture?.(event.pointerId);
});

canvas.addEventListener('pointermove', event => {
  if (!panState) return;
  const dx = event.clientX - panState.x;
  const dy = event.clientY - panState.y;
  if (!panState.moved && Math.hypot(dx, dy) > 4) {
    panState.moved = true;
    draggedRecently = true;
  }
  if (panState.moved) {
    panX = panState.px + dx;
    panY = panState.py + dy;
    applyTransform();
  }
});

const endPan = () => {
  if (!panState) return;
  panState = null;
  applyTransform();
};
canvas.addEventListener('pointerup', endPan);
canvas.addEventListener('pointercancel', endPan);

async function load(name) {
  const response = await fetch(name);
  if (!response.ok) throw new Error('미리보기를 불러올 수 없습니다.');
  return createImageBitmap(await response.blob(), { colorSpaceConversion: 'none' });
}

function turboRgb(t) {
  const x = Math.max(0, Math.min(1, t));
  const r = Math.max(0, Math.min(255, Math.round(255 * (0.13572138 + x * (4.61539260 + x * (-42.66032258 + x * (132.13108234 + x * (-152.94239396 + x * 59.28637943))))))));
  const g = Math.max(0, Math.min(255, Math.round(255 * (0.09140261 + x * (2.19418839 + x * (4.84296658 + x * (-14.18503333 + x * (4.27729857 + x * 2.82956604))))))));
  const b = Math.max(0, Math.min(255, Math.round(255 * (0.10667330 + x * (12.64194608 + x * (-60.58204836 + x * (110.36276771 + x * (-89.90310912 + x * 27.34824973))))))));
  return [r, g, b];
}
const TURBO_LUT = Array.from({ length: 256 }, (_, i) => turboRgb(i / 255));

export async function previewFile(file) {
  const bitmap = await createImageBitmap(file, { colorSpaceConversion: 'none' });
  try {
    const scale = Math.min(1, 1100 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    canvas.hidden = false;
    resetZoom();
  } finally {
    bitmap.close();
  }
}

function parseBgRgb(bgColor) {
  if (!bgColor || bgColor === 'transparent') return null;
  if (bgColor === 'white') return [255, 255, 255];
  if (bgColor === 'black') return [0, 0, 0];
  const m = /^#?([0-9a-f]{6})$/i.exec(bgColor);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export async function prepare(base) {
  const [preview, labels, edgeBmp, alphaBmp] = await Promise.all([
    load(`${base}/preview`),
    load(`${base}/map`),
    load(`${base}/edge`).catch(() => null),
    load(`${base}/alpha`).catch(() => null),
  ]);
  const maxW = Math.min(2200, labels.width);
  const scale = maxW / labels.width;
  const cw = Math.max(1, Math.round(labels.width * scale));
  const ch = Math.max(1, Math.round(labels.height * scale));
  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = canvas.width = cw;
  mapCanvas.height = canvas.height = ch;
  const mapContext = mapCanvas.getContext('2d');
  mapContext.imageSmoothingEnabled = false;
  mapContext.drawImage(labels, 0, 0, cw, ch);
  const map = mapContext.getImageData(0, 0, cw, ch).data;
  let edgeData = null;
  if (edgeBmp) {
    mapContext.imageSmoothingEnabled = true;
    mapContext.clearRect(0, 0, cw, ch);
    mapContext.drawImage(edgeBmp, 0, 0, cw, ch);
    edgeData = mapContext.getImageData(0, 0, cw, ch).data;
    edgeBmp.close();
  }
  let alphaData = null;
  if (alphaBmp) {
    mapContext.imageSmoothingEnabled = true;
    mapContext.clearRect(0, 0, cw, ch);
    mapContext.drawImage(alphaBmp, 0, 0, cw, ch);
    alphaData = mapContext.getImageData(0, 0, cw, ch).data;
    alphaBmp.close();
  }
  ctx.drawImage(preview, 0, 0, cw, ch);
  const original = ctx.getImageData(0, 0, cw, ch);
  const output = ctx.createImageData(cw, ch);
  preview.close();
  labels.close();
  const layers = new Map();
  for (let i = 0; i < map.length; i += 4) {
    if (map[i + 1]) layers.set(map[i + 1], map[i]);
  }
  return {
    layers,
    draw(visible, assignments, selected, viewMode = 'layers', depthFilter = null, options = {}) {
      output.data.set(original.data);
      const minD = depthFilter?.min ?? 0;
      const maxD = depthFilter?.max ?? 255;
      const excluded = depthFilter?.excluded || [];
      const onlySelected = !!options.onlySelected && !!selected;
      const bgRgb = parseBgRgb(options.bgColor);
      const hidePixel = (idx) => {
        if (bgRgb) {
          output.data[idx] = bgRgb[0];
          output.data[idx + 1] = bgRgb[1];
          output.data[idx + 2] = bgRgb[2];
          output.data[idx + 3] = 255;
        } else {
          output.data[idx + 3] = 0;
        }
      };
      if (viewMode === 'source') {
        ctx.putImageData(output, 0, 0);
        canvas.hidden = false;
        applyTransform();
        return;
      }
      for (let i = 0; i < map.length; i += 4) {
        if (viewMode === 'depth-edge') {
          const e = edgeData ? edgeData[i] : 0;
          output.data[i] = e;
          output.data[i + 1] = e;
          output.data[i + 2] = e;
          output.data[i + 3] = 255;
          continue;
        }
        if (viewMode === 'depth' || viewMode === 'depth-overlay') {
          const d = map[i + 2];
          if (d < minD || d > maxD || excluded.some(([lo, hi]) => d >= lo && d <= hi)) {
            hidePixel(i);
            continue;
          }
          const [tr, tg, tb] = TURBO_LUT[d];
          if (viewMode === 'depth') {
            output.data[i] = tr;
            output.data[i + 1] = tg;
            output.data[i + 2] = tb;
          } else {
            output.data[i] = Math.round(0.45 * output.data[i] + 0.55 * tr);
            output.data[i + 1] = Math.round(0.45 * output.data[i + 1] + 0.55 * tg);
            output.data[i + 2] = Math.round(0.45 * output.data[i + 2] + 0.55 * tb);
          }
          continue;
        }
        const object = map[i + 1];
        const hiddenByFilter = onlySelected
          ? object !== selected
          : !visible.has(assignments[object] ?? map[i]);
        if (hiddenByFilter) {
          hidePixel(i);
          continue;
        }
        if (alphaData && (assignments[object] ?? map[i]) === 1) {
          const a = alphaData[i] / 255;
          if (a < 0.995) {
            if (bgRgb) {
              output.data[i] = Math.round(output.data[i] * a + bgRgb[0] * (1 - a));
              output.data[i + 1] = Math.round(output.data[i + 1] * a + bgRgb[1] * (1 - a));
              output.data[i + 2] = Math.round(output.data[i + 2] * a + bgRgb[2] * (1 - a));
              output.data[i + 3] = 255;
            } else {
              output.data[i + 3] = alphaData[i];
            }
          }
        }
        if (selected && selected === object && !options.exporting) {
          output.data[i] = .75 * output.data[i] + 36;
          output.data[i + 1] = .75 * output.data[i + 1] + 48;
          output.data[i + 2] = .75 * output.data[i + 2] + 63;
        }
      }
      ctx.putImageData(output, 0, 0);
      canvas.hidden = false;
      applyTransform();
    },
    async toPngBlob(visible, assignments, selected, viewMode = 'layers', depthFilter = null, options = {}) {
      this.draw(visible, assignments, selected, viewMode, depthFilter, { ...options, exporting: true });
      return await new Promise((resolve, reject) => {
        canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('PNG 생성에 실패했습니다.'))), 'image/png');
      });
    },
    pick(event) {
      const rect = canvas.getBoundingClientRect();
      const x = Math.min(canvas.width - 1, Math.max(0, Math.floor((event.clientX - rect.left) * canvas.width / rect.width)));
      const y = Math.min(canvas.height - 1, Math.max(0, Math.floor((event.clientY - rect.top) * canvas.height / rect.height)));
      return map[(y * canvas.width + x) * 4 + 1] || 0;
    },
    pickDepth(event) {
      const rect = canvas.getBoundingClientRect();
      const x = Math.min(canvas.width - 1, Math.max(0, Math.floor((event.clientX - rect.left) * canvas.width / rect.width)));
      const y = Math.min(canvas.height - 1, Math.max(0, Math.floor((event.clientY - rect.top) * canvas.height / rect.height)));
      return map[(y * canvas.width + x) * 4 + 2];
    },
  };
}
