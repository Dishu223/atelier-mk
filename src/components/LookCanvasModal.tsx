'use client';

import { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  Download,
  Layers,
  RotateCcw,
  X,
} from 'lucide-react';
import type {
  CanvasTransform,
  CuratedOutfit,
  WardrobeItem,
} from '@/types/atelier';

interface LookCanvasModalProps {
  outfit: CuratedOutfit;
  itemsById: Map<string, WardrobeItem>;
  onSaveLayout: (layout: Record<string, CanvasTransform>) => void;
  onClose: () => void;
}

function buildDefaultLayout(items: WardrobeItem[]): Record<string, CanvasTransform> {
  const layout: Record<string, CanvasTransform> = {};
  const spots: Array<{ x: number; y: number; scale: number; rot: number }> = [
    { x: 24, y: 18, scale: 1.1, rot: -2 },
    { x: 26, y: 56, scale: 1.1, rot: 2 },
    { x: 68, y: 24, scale: 1.0, rot: 4 },
    { x: 68, y: 60, scale: 0.9, rot: -3 },
    { x: 48, y: 78, scale: 0.85, rot: 0 },
    { x: 74, y: 42, scale: 0.72, rot: 6 },
    { x: 22, y: 80, scale: 0.72, rot: -5 },
    { x: 50, y: 14, scale: 0.75, rot: 3 },
  ];

  items.forEach((item, idx) => {
    const spot = spots[idx % spots.length];
    layout[item.id] = {
      x: spot.x,
      y: spot.y,
      scale: spot.scale,
      rotation: spot.rot,
      zIndex: idx + 1,
    };
  });
  return layout;
}

export function LookCanvasModal({
  outfit,
  itemsById,
  onSaveLayout,
  onClose,
}: LookCanvasModalProps) {
  const canvasItems = useMemo(() => {
    const ids = [
      outfit.items.dressId,
      outfit.items.topId,
      outfit.items.bottomId,
      outfit.items.outerwearId,
      outfit.items.bagId,
      outfit.items.shoesId,
      ...outfit.items.jewelryIds,
      ...outfit.items.accessoryIds,
    ].filter(Boolean) as string[];
    const unique = Array.from(new Set(ids));
    return unique.map((id) => itemsById.get(id)).filter(Boolean) as WardrobeItem[];
  }, [outfit, itemsById]);

  const [layout, setLayout] = useState<Record<string, CanvasTransform>>(() => ({
    ...buildDefaultLayout(canvasItems),
    ...(outfit.canvasLayout ?? {}),
  }));
  const [selectedId, setSelectedId] = useState<string | null>(
    canvasItems[0]?.id ?? null
  );
  const [savedFlag, setSavedFlag] = useState(false);

  const boardRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const selectedTransform = selectedId ? layout[selectedId] : undefined;
  const selectedItem = selectedId ? itemsById.get(selectedId) : undefined;

  function handlePointerDown(e: React.PointerEvent, id: string) {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setSelectedId(id);
    const cur = layout[id] ?? { x: 50, y: 50, scale: 1, rotation: 0, zIndex: 1 };
    dragRef.current = {
      id,
      startX: e.clientX,
      startY: e.clientY,
      origX: cur.x,
      origY: cur.y,
    };
  }

  function handlePointerMove(e: React.PointerEvent) {
    const drag = dragRef.current;
    const board = boardRef.current;
    if (!drag || !board) return;
    const rect = board.getBoundingClientRect();
    const dxPct = ((e.clientX - drag.startX) / rect.width) * 100;
    const dyPct = ((e.clientY - drag.startY) / rect.height) * 100;
    const nx = Math.min(92, Math.max(8, drag.origX + dxPct));
    const ny = Math.min(92, Math.max(8, drag.origY + dyPct));

    setLayout((prev) => ({
      ...prev,
      [drag.id]: {
        ...(prev[drag.id] ?? { x: 50, y: 50, scale: 1, rotation: 0, zIndex: 1 }),
        x: nx,
        y: ny,
      },
    }));
  }

  function handlePointerUp() {
    dragRef.current = null;
  }

  function bringForward() {
    if (!selectedId) return;
    const maxZ = Math.max(1, ...Object.values(layout).map((t) => t.zIndex));
    setLayout((prev) => ({
      ...prev,
      [selectedId]: { ...prev[selectedId], zIndex: maxZ + 1 },
    }));
  }

  async function handleExportCanvasPng() {
    const board = boardRef.current;
    if (!board) return;
    const W = 900;
    const H = 1200;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bg = getComputedStyle(document.documentElement)
      .getPropertyValue('--at-bg')
      .trim() || '#FAF5EE';
    const border = getComputedStyle(document.documentElement)
      .getPropertyValue('--at-border-strong')
      .trim() || '#D3C1B2';
    const ink = getComputedStyle(document.documentElement)
      .getPropertyValue('--at-ink')
      .trim() || '#241D1A';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = border;
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, W - 48, H - 48);

    const sorted = [...canvasItems].sort(
      (a, b) => (layout[a.id]?.zIndex ?? 1) - (layout[b.id]?.zIndex ?? 1)
    );

    for (const item of sorted) {
      const t = layout[item.id];
      if (!t) continue;
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const i = new Image();
          i.crossOrigin = 'anonymous';
          i.onload = () => resolve(i);
          i.onerror = reject;
          i.src = item.imageDataUrl;
        });
        const boxSize = 230 * t.scale;
        const ratio = Math.min(boxSize / img.width, boxSize / img.height);
        const dw = img.width * ratio;
        const dh = img.height * ratio;
        const cx = (t.x / 100) * W;
        const cy = (t.y / 100) * H;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((t.rotation * Math.PI) / 180);
        ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
        ctx.restore();
      } catch {
        // Ignore image load issue
      }
    }

    ctx.fillStyle = ink;
    ctx.font = '500 28px Georgia, serif';
    ctx.fillText(outfit.title, 44, H - 48);

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${outfit.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-canvas.png`;
    a.click();
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-5 backdrop-blur-xs"
    >
      <motion.div
        initial={{ y: 36, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 36, opacity: 0 }}
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] max-h-[90dvh] overflow-y-auto no-scrollbar space-y-3.5"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="font-archive text-[10px] tracking-[0.18em] uppercase text-[var(--at-accent)]">
              Freeform Look Canvas
            </p>
            <h4 className="font-editorial text-2xl font-medium text-[var(--at-ink)]">
              Drag &amp; Layer Pieces
            </h4>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-full border border-[var(--at-border)] flex items-center justify-center text-[var(--at-ink-secondary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Board */}
        <div
          ref={boardRef}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="relative w-full aspect-[3/4] rounded-2xl border border-[var(--at-border-strong)] bg-[var(--at-bg)] atelier-grain overflow-hidden select-none"
        >
          {canvasItems.map((item) => {
            const t = layout[item.id] ?? {
              x: 50,
              y: 50,
              scale: 1,
              rotation: 0,
              zIndex: 1,
            };
            const isSelected = selectedId === item.id;

            return (
              <div
                key={item.id}
                onPointerDown={(e) => handlePointerDown(e, item.id)}
                style={{
                  left: `${t.x}%`,
                  top: `${t.y}%`,
                  zIndex: t.zIndex,
                  transform: `translate(-50%, -50%) scale(${t.scale}) rotate(${t.rotation}deg)`,
                }}
                className={`absolute touch-none cursor-grab active:cursor-grabbing p-1.5 rounded-xl transition-shadow ${
                  isSelected
                    ? 'ring-1 ring-[var(--at-accent)] bg-[var(--at-surface)]/45'
                    : ''
                }`}
              >
                <img
                  src={item.imageDataUrl}
                  alt={item.name}
                  draggable={false}
                  className="w-24 sm:w-28 h-24 sm:h-28 object-contain pointer-events-none drop-shadow-sm"
                />
              </div>
            );
          })}
        </div>

        {/* Selected Piece Controls */}
        {selectedId && selectedTransform && selectedItem && (
          <div className="rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)]/80 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-[var(--at-ink)] truncate">
                {selectedItem.name}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={bringForward}
                  className="min-h-[32px] px-2.5 rounded-full border border-[var(--at-border)] bg-[var(--at-surface)] text-[11px] flex items-center gap-1"
                >
                  <Layers className="w-3 h-3 text-[var(--at-accent)]" />
                  <span>Front</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLayout(buildDefaultLayout(canvasItems))}
                  className="min-h-[32px] px-2.5 rounded-full border border-[var(--at-border)] bg-[var(--at-surface)] text-[11px] flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-[11px] text-[var(--at-ink-secondary)]">
              <label className="flex flex-col gap-1">
                <span>Size ({selectedTransform.scale.toFixed(1)}×)</span>
                <input
                  type="range"
                  min={0.5}
                  max={1.8}
                  step={0.05}
                  value={selectedTransform.scale}
                  onChange={(e) =>
                    setLayout((prev) => ({
                      ...prev,
                      [selectedId]: {
                        ...prev[selectedId],
                        scale: Number(e.target.value),
                      },
                    }))
                  }
                  className="accent-[var(--at-accent)]"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span>Tilt ({selectedTransform.rotation}°)</span>
                <input
                  type="range"
                  min={-30}
                  max={30}
                  step={1}
                  value={selectedTransform.rotation}
                  onChange={(e) =>
                    setLayout((prev) => ({
                      ...prev,
                      [selectedId]: {
                        ...prev[selectedId],
                        rotation: Number(e.target.value),
                      },
                    }))
                  }
                  className="accent-[var(--at-accent)]"
                />
              </label>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onSaveLayout(layout);
              setSavedFlag(true);
              setTimeout(() => setSavedFlag(false), 1800);
            }}
            className="flex-1 min-h-[46px] rounded-2xl bg-[var(--at-accent)] hover:bg-[var(--at-accent-hover)] text-[var(--at-accent-ink)] text-[13px] font-medium flex items-center justify-center gap-1.5"
          >
            <Check className="w-4 h-4" />
            <span>{savedFlag ? 'Layout Saved!' : 'Save Layout'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCanvasPng}
            className="min-h-[46px] px-4 rounded-2xl border border-[var(--at-border)] bg-[var(--at-surface-soft)]/70 text-[13px] font-medium text-[var(--at-ink)] flex items-center gap-1.5"
          >
            <Download className="w-4 h-4 text-[var(--at-accent)]" />
            <span>Export PNG</span>
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
