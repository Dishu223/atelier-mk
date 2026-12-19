import type { AtelierTheme } from '@/lib/themes';
import type { CuratedOutfit, WardrobeItem } from '@/types/atelier';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = (e) => reject(e);
    reader.readAsDataURL(file);
  });
}

function extractCenterHex(ctx: CanvasRenderingContext2D, w: number, h: number): string {
  try {
    const x0 = Math.floor(w * 0.25);
    const y0 = Math.floor(h * 0.25);
    const sw = Math.max(1, Math.floor(w * 0.5));
    const sh = Math.max(1, Math.floor(h * 0.5));
    const data = ctx.getImageData(x0, y0, sw, sh).data;
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 16) {
      if (data[i + 3] < 40) continue;
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      count++;
    }
    if (count === 0) return '#CBB8AC';
    const toHex = (n: number) =>
      Math.round(n / count)
        .toString(16)
        .padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
  } catch {
    return '#CBB8AC';
  }
}

export async function processUploadedImage(
  file: File,
  maxDim = 1024
): Promise<{ fullDataUrl: string; thumbDataUrl: string; dominantHex: string }> {
  const rawUrl = await fileToDataUrl(file);
  const img = await loadImage(rawUrl);

  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const fw = Math.max(1, Math.round(img.width * scale));
  const fh = Math.max(1, Math.round(img.height * scale));

  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = fw;
  fullCanvas.height = fh;
  const fCtx = fullCanvas.getContext('2d');
  if (!fCtx) throw new Error('Canvas unavailable');
  fCtx.drawImage(img, 0, 0, fw, fh);

  const isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
  const fullDataUrl = isPng
    ? fullCanvas.toDataURL('image/png')
    : fullCanvas.toDataURL('image/jpeg', 0.86);

  const dominantHex = extractCenterHex(fCtx, fw, fh);

  const thumbScale = Math.min(1, 360 / Math.max(img.width, img.height));
  const tw = Math.max(1, Math.round(img.width * thumbScale));
  const th = Math.max(1, Math.round(img.height * thumbScale));
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = tw;
  thumbCanvas.height = th;
  const tCtx = thumbCanvas.getContext('2d');
  if (!tCtx) throw new Error('Canvas unavailable');
  tCtx.drawImage(img, 0, 0, tw, th);

  const thumbDataUrl = isPng
    ? thumbCanvas.toDataURL('image/png')
    : thumbCanvas.toDataURL('image/jpeg', 0.78);

  return { fullDataUrl, thumbDataUrl, dominantHex };
}

export async function downscaleDataUrl(dataUrl: string, maxDim = 800): Promise<string> {
  const img = await loadImage(dataUrl);
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/png');
}

/**
 * Crops an image data URL to a normalized bounding box [ymin, xmin, ymax, xmax]
 * on a 0..1000 scale (as returned by Gemini Vision), with optional padding.
 */
export async function cropToNormalizedBox(
  dataUrl: string,
  box: [number, number, number, number],
  paddingRatio = 0.04
): Promise<string> {
  const [ymin, xmin, ymax, xmax] = box;
  const img = await loadImage(dataUrl);
  const w = img.width;
  const h = img.height;

  const rawX = (Math.max(0, Math.min(1000, xmin)) / 1000) * w;
  const rawY = (Math.max(0, Math.min(1000, ymin)) / 1000) * h;
  const rawW = ((Math.max(0, Math.min(1000, xmax)) - Math.max(0, Math.min(1000, xmin))) / 1000) * w;
  const rawH = ((Math.max(0, Math.min(1000, ymax)) - Math.max(0, Math.min(1000, ymin))) / 1000) * h;

  if (rawW < w * 0.08 || rawH < h * 0.08) {
    return dataUrl;
  }

  const padX = rawW * paddingRatio;
  const padY = rawH * paddingRatio;
  const sx = Math.max(0, Math.floor(rawX - padX));
  const sy = Math.max(0, Math.floor(rawY - padY));
  const ex = Math.min(w, Math.ceil(rawX + rawW + padX));
  const ey = Math.min(h, Math.ceil(rawY + rawH + padY));
  const cw = Math.max(1, ex - sx);
  const ch = Math.max(1, ey - sy);

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(img, sx, sy, cw, ch, 0, 0, cw, ch);
  return canvas.toDataURL('image/png');
}

/**
 * Auto-trims empty transparent margins (ignoring isolated stray speck pixels),
 * centers the garment on a uniform square studio canvas with balanced padding,
 * and returns both the formatted PNG cutout and a crisp thumbnail + dominant hex.
 */
export async function trimAndCenterCutout(
  cutoutDataUrl: string,
  targetSize = 960,
  paddingRatio = 0.07
): Promise<{ cutoutDataUrl: string; thumbDataUrl: string; dominantHex: string }> {
  const img = await loadImage(cutoutDataUrl);
  const srcW = img.width;
  const srcH = img.height;

  const scanCanvas = document.createElement('canvas');
  scanCanvas.width = srcW;
  scanCanvas.height = srcH;
  const sCtx = scanCanvas.getContext('2d');
  if (!sCtx) {
    return {
      cutoutDataUrl,
      thumbDataUrl: await downscaleDataUrl(cutoutDataUrl, 360),
      dominantHex: '#CBB8AC',
    };
  }
  sCtx.drawImage(img, 0, 0);
  const pixels = sCtx.getImageData(0, 0, srcW, srcH).data;

  // Build row/column solid-pixel counts to ignore stray background specks
  const rowCounts = new Int32Array(srcH);
  const colCounts = new Int32Array(srcW);
  let r = 0;
  let g = 0;
  let b = 0;
  let colorCount = 0;

  for (let y = 0; y < srcH; y++) {
    for (let x = 0; x < srcW; x++) {
      const idx = (y * srcW + x) * 4;
      if (pixels[idx + 3] > 60) {
        rowCounts[y]++;
        colCounts[x]++;
        if ((x + y) % 8 === 0) {
          r += pixels[idx];
          g += pixels[idx + 1];
          b += pixels[idx + 2];
          colorCount++;
        }
      }
    }
  }

  const minRowDensity = Math.max(4, Math.floor(srcW * 0.008));
  const minColDensity = Math.max(4, Math.floor(srcH * 0.008));

  let minY = 0;
  while (minY < srcH - 1 && rowCounts[minY] < minRowDensity) minY++;
  let maxY = srcH - 1;
  while (maxY > minY && rowCounts[maxY] < minRowDensity) maxY--;

  let minX = 0;
  while (minX < srcW - 1 && colCounts[minX] < minColDensity) minX++;
  let maxX = srcW - 1;
  while (maxX > minX && colCounts[maxX] < minColDensity) maxX--;

  const hasBounds = maxX - minX > 12 && maxY - minY > 12;
  const cropX = hasBounds ? minX : 0;
  const cropY = hasBounds ? minY : 0;
  const cropW = hasBounds ? maxX - minX + 1 : srcW;
  const cropH = hasBounds ? maxY - minY + 1 : srcH;

  const innerMax = targetSize * (1 - paddingRatio * 2);
  const scale = Math.min(innerMax / cropW, innerMax / cropH);
  const drawW = Math.max(1, Math.round(cropW * scale));
  const drawH = Math.max(1, Math.round(cropH * scale));
  const drawX = Math.round((targetSize - drawW) / 2);
  const drawY = Math.round((targetSize - drawH) / 2);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = targetSize;
  outCanvas.height = targetSize;
  const oCtx = outCanvas.getContext('2d');
  if (!oCtx) {
    return {
      cutoutDataUrl,
      thumbDataUrl: await downscaleDataUrl(cutoutDataUrl, 360),
      dominantHex: '#CBB8AC',
    };
  }
  oCtx.drawImage(scanCanvas, cropX, cropY, cropW, cropH, drawX, drawY, drawW, drawH);

  const thumbSize = 360;
  const tCanvas = document.createElement('canvas');
  tCanvas.width = thumbSize;
  tCanvas.height = thumbSize;
  const tCtx = tCanvas.getContext('2d');
  tCtx?.drawImage(outCanvas, 0, 0, thumbSize, thumbSize);

  const toHex = (n: number) =>
    Math.round(n / Math.max(1, colorCount))
      .toString(16)
      .padStart(2, '0');
  const dominantHex =
    colorCount > 0 ? `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase() : '#CBB8AC';

  return {
    cutoutDataUrl: outCanvas.toDataURL('image/png'),
    thumbDataUrl: tCanvas.toDataURL('image/png'),
    dominantHex,
  };
}

export async function removeBackgroundSafely(
  dataUrl: string,
  onStatus?: (msg: string) => void
): Promise<{ cutoutDataUrl: string; thumbDataUrl: string; dominantHex: string }> {
  onStatus?.('Preparing Safari-safe cutout canvas...');
  const safeInput = await downscaleDataUrl(dataUrl, 768);

  onStatus?.('Loading cutout model (cached offline after first use)...');
  const { removeBackground } = await import('@imgly/background-removal');

  const blob = await removeBackground(safeInput, {
    model: 'isnet_quint8',
    output: { format: 'image/png', quality: 0.92 },
  });

  const rawCutoutUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

  onStatus?.('Auto-cropping & centering studio frame...');
  return trimAndCenterCutout(rawCutoutUrl, 960, 0.08);
}

export async function renderEditorialLookbookPng(
  outfit: CuratedOutfit,
  itemsById: Map<string, WardrobeItem>,
  theme: AtelierTheme,
  atelierTitle: string
): Promise<string> {
  const W = 1080;
  const H = 1620;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // Background paper
  ctx.fillStyle = theme.colors.bg;
  ctx.fillRect(0, 0, W, H);

  // Inner editorial frame
  ctx.strokeStyle = theme.colors.borderStrong;
  ctx.lineWidth = 2;
  ctx.strokeRect(42, 42, W - 84, H - 84);

  // Header metadata
  ctx.fillStyle = theme.colors.inkMuted;
  ctx.font = '500 22px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(atelierTitle.toUpperCase(), 80, 108);

  const dateText = new Date(outfit.createdAt).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  ctx.textAlign = 'right';
  ctx.fillText(dateText.toUpperCase(), W - 80, 108);
  ctx.textAlign = 'left';

  // Serif title
  ctx.fillStyle = theme.colors.ink;
  ctx.font = '500 54px Georgia, "Times New Roman", serif';
  ctx.fillText(outfit.title.slice(0, 34), 80, 184);

  // Occasion pill text
  ctx.fillStyle = theme.colors.accent;
  ctx.font = '500 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Occasion: ${outfit.occasion}`, 80, 232);

  // Collect ordered items for editorial spread
  const slotPositions: Array<{
    item?: WardrobeItem;
    x: number;
    y: number;
    w: number;
    h: number;
    label: string;
  }> = [];

  const top = outfit.items.topId ? itemsById.get(outfit.items.topId) : undefined;
  const bottom = outfit.items.bottomId ? itemsById.get(outfit.items.bottomId) : undefined;
  const dress = outfit.items.dressId ? itemsById.get(outfit.items.dressId) : undefined;
  const outer = outfit.items.outerwearId ? itemsById.get(outfit.items.outerwearId) : undefined;
  const shoes = outfit.items.shoesId ? itemsById.get(outfit.items.shoesId) : undefined;
  const bag = outfit.items.bagId ? itemsById.get(outfit.items.bagId) : undefined;
  const jewel0 = outfit.items.jewelryIds[0]
    ? itemsById.get(outfit.items.jewelryIds[0])
    : undefined;
  const jewel1 = outfit.items.jewelryIds[1]
    ? itemsById.get(outfit.items.jewelryIds[1])
    : undefined;
  const acc0 = outfit.items.accessoryIds[0]
    ? itemsById.get(outfit.items.accessoryIds[0])
    : undefined;

  let renderedHeroTryOn = false;
  if (outfit.tryOnImageUrl) {
    try {
      const heroImg = await loadImage(outfit.tryOnImageUrl);
      const hx = 80;
      const hy = 280;
      const hw = 510;
      const hh = 1190;
      ctx.fillStyle = theme.colors.surface;
      ctx.fillRect(hx, hy, hw, hh);
      ctx.strokeStyle = theme.colors.borderStrong;
      ctx.lineWidth = 2;
      ctx.strokeRect(hx, hy, hw, hh);

      const pad = 20;
      const maxW = hw - pad * 2;
      const maxH = hh - pad * 2 - 32;
      const scale = Math.min(maxW / heroImg.width, maxH / heroImg.height);
      const dw = heroImg.width * scale;
      const dh = heroImg.height * scale;
      const dx = hx + (hw - dw) / 2;
      const dy = hy + (hh - 32 - dh) / 2;
      ctx.drawImage(heroImg, dx, dy, dw, dh);

      ctx.fillStyle = theme.colors.accent;
      ctx.font = '500 16px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText('VISUAL PRESENTATION', hx + 18, hy + hh - 16);
      renderedHeroTryOn = true;
    } catch {
      renderedHeroTryOn = false;
    }
  }

  if (renderedHeroTryOn) {
    const rightItems = [
      { label: 'ONE PIECE', item: dress },
      { label: 'TOP', item: top },
      { label: 'BOTTOM', item: bottom },
      { label: 'LAYER', item: outer },
      { label: 'FOOTWEAR', item: shoes },
      { label: 'BAG', item: bag },
      { label: 'JEWELRY', item: jewel0 },
      { label: 'JEWELRY', item: jewel1 },
      { label: 'FINISH', item: acc0 },
    ].filter((entry) => Boolean(entry.item)) as Array<{ label: string; item: WardrobeItem }>;

    const rx = 618;
    const rw = 382;
    const gap = 16;
    const count = Math.min(rightItems.length, 6);
    const cellH = Math.floor((1190 - gap * Math.max(0, count - 1)) / Math.max(1, count));
    rightItems.slice(0, 6).forEach((entry, i) => {
      slotPositions.push({
        item: entry.item,
        x: rx,
        y: 280 + i * (cellH + gap),
        w: rw,
        h: cellH,
        label: entry.label,
      });
    });
  } else {
    if (dress) {
      slotPositions.push({ item: dress, x: 100, y: 290, w: 480, h: 660, label: 'ONE PIECE' });
    } else {
      if (top) slotPositions.push({ item: top, x: 100, y: 280, w: 440, h: 410, label: 'TOP' });
      if (bottom) slotPositions.push({ item: bottom, x: 120, y: 710, w: 420, h: 440, label: 'BOTTOM' });
    }
    if (outer) slotPositions.push({ item: outer, x: 580, y: 290, w: 400, h: 430, label: 'LAYER' });
    if (bag) slotPositions.push({ item: bag, x: 610, y: 750, w: 340, h: 310, label: 'BAG' });
    if (shoes) slotPositions.push({ item: shoes, x: 120, y: 1180, w: 360, h: 220, label: 'FOOTWEAR' });
    if (jewel0) slotPositions.push({ item: jewel0, x: 540, y: 1100, w: 210, h: 190, label: 'JEWELRY' });
    if (jewel1) slotPositions.push({ item: jewel1, x: 770, y: 1100, w: 210, h: 190, label: 'JEWELRY' });
    if (acc0) slotPositions.push({ item: acc0, x: 640, y: 1295, w: 220, h: 170, label: 'FINISH' });
  }

  for (const slot of slotPositions) {
    if (!slot.item) continue;
    // Subtle card backplate
    ctx.fillStyle = theme.colors.surface;
    ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
    ctx.strokeStyle = theme.colors.border;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(slot.x, slot.y, slot.w, slot.h);

    try {
      const img = await loadImage(slot.item.imageDataUrl);
      const pad = 22;
      const maxW = slot.w - pad * 2;
      const maxH = slot.h - pad * 2 - 24;
      const scale = Math.min(maxW / img.width, maxH / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      const dx = slot.x + (slot.w - dw) / 2;
      const dy = slot.y + (slot.h - 24 - dh) / 2;
      ctx.drawImage(img, dx, dy, dw, dh);
    } catch {
      // Skip unreadable image gracefully
    }

    ctx.fillStyle = theme.colors.inkMuted;
    ctx.font = '500 15px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(slot.label, slot.x + 14, slot.y + slot.h - 12);
  }

  // Footer styling note
  ctx.fillStyle = theme.colors.inkSecondary;
  ctx.font = '400 22px system-ui, -apple-system, sans-serif';
  const snippet = outfit.proportionNotes.slice(0, 92) + (outfit.proportionNotes.length > 92 ? '...' : '');
  ctx.fillText(snippet, 80, H - 72);

  return canvas.toDataURL('image/png');
}
