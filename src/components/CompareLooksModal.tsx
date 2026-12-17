'use client';

import { motion } from 'framer-motion';
import { Check, X } from 'lucide-react';
import { getPsychMoodMeta } from '@/lib/fashion-brain';
import type { CuratedOutfit, WardrobeItem } from '@/types/atelier';

interface CompareLooksModalProps {
  lookA: CuratedOutfit;
  lookB: CuratedOutfit;
  itemsById: Map<string, WardrobeItem>;
  onPickLook: (outfit: CuratedOutfit) => void;
  onClose: () => void;
}

export function CompareLooksModal({
  lookA,
  lookB,
  itemsById,
  onPickLook,
  onClose,
}: CompareLooksModalProps) {
  function getLookItems(outfit: CuratedOutfit): WardrobeItem[] {
    const ids = [
      outfit.items.dressId,
      outfit.items.topId,
      outfit.items.bottomId,
      outfit.items.outerwearId,
      outfit.items.shoesId,
      outfit.items.bagId,
      ...outfit.items.jewelryIds,
      ...outfit.items.accessoryIds,
    ].filter(Boolean) as string[];
    return ids.map((id) => itemsById.get(id)).filter(Boolean) as WardrobeItem[];
  }

  const columns = [
    { label: 'Look I', outfit: lookA, items: getLookItems(lookA) },
    { label: 'Look II', outfit: lookB, items: getLookItems(lookB) },
  ];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-5 backdrop-blur-xs"
    >
      <motion.div
        initial={{ y: 36, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 36, opacity: 0 }}
        className="w-full sm:max-w-2xl rounded-t-3xl sm:rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] max-h-[88dvh] overflow-y-auto no-scrollbar space-y-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="font-archive text-[10px] tracking-[0.18em] uppercase text-[var(--at-accent)]">
              Side-by-Side Decision Aid
            </p>
            <h4 className="font-editorial text-2xl font-medium text-[var(--at-ink)]">
              Compare Today&apos;s Looks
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

        <div className="grid grid-cols-2 gap-3">
          {columns.map(({ label, outfit, items }) => (
            <div
              key={outfit.id}
              className="rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)]/70 p-3 flex flex-col justify-between space-y-3"
            >
              <div>
                <span className="font-archive text-[9px] uppercase tracking-[0.16em] text-[var(--at-accent)]">
                  {label} · {getPsychMoodMeta(outfit.psychMood).shortLabel}
                </span>
                <h5 className="font-editorial text-lg sm:text-xl font-medium text-[var(--at-ink)] leading-snug mt-0.5">
                  {outfit.title}
                </h5>

                {/* Palette Swatches */}
                <div className="flex items-center gap-1 mt-2">
                  {items.slice(0, 6).map((item) => (
                    <span
                      key={item.id}
                      className="w-3.5 h-3.5 rounded-full border border-[var(--at-border-strong)]"
                      style={{ backgroundColor: item.primaryHex }}
                      title={item.name}
                    />
                  ))}
                </div>

                {/* Cutouts */}
                <div className="grid grid-cols-2 gap-1.5 mt-3">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-[var(--at-border)] bg-[var(--at-surface)] p-1.5 text-center"
                    >
                      <img
                        src={item.thumbnailDataUrl || item.imageDataUrl}
                        alt={item.name}
                        className="h-14 w-full object-contain"
                      />
                      <p className="text-[10px] text-[var(--at-ink)] line-clamp-1 mt-1">
                        {item.name}
                      </p>
                    </div>
                  ))}
                </div>

                <p className="text-[11px] text-[var(--at-ink-secondary)] leading-relaxed mt-2.5">
                  {outfit.proportionNotes}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  onPickLook(outfit);
                  onClose();
                }}
                className="w-full min-h-[42px] rounded-xl bg-[var(--at-accent)] hover:bg-[var(--at-accent-hover)] text-[var(--at-accent-ink)] text-[12px] font-medium flex items-center justify-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Wear {label}</span>
              </button>
            </div>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}
