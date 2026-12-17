'use client';

import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Lock,
  Luggage,
  Shuffle,
  Unlock,
} from 'lucide-react';
import type {
  AtelierProfile,
  ClothingCategory,
  CuratedOutfit,
  OutfitSlotMap,
  WardrobeItem,
} from '@/types/atelier';

interface RemixCarouselProps {
  profile: AtelierProfile;
  items: WardrobeItem[];
  onSaveCombo: (outfit: CuratedOutfit) => void;
}

type SlotKey =
  | 'top'
  | 'bottom'
  | 'dress'
  | 'outerwear'
  | 'shoes'
  | 'bag'
  | 'jewelry'
  | 'accessories';

const SLOT_CONFIG: Array<{ key: SlotKey; label: string; category: ClothingCategory }> = [
  { key: 'top', label: 'Top', category: 'tops' },
  { key: 'bottom', label: 'Bottom', category: 'bottoms' },
  { key: 'outerwear', label: 'Outer Layer', category: 'outerwear' },
  { key: 'shoes', label: 'Footwear', category: 'shoes' },
  { key: 'bag', label: 'Bag', category: 'bags' },
  { key: 'jewelry', label: 'Jewelry', category: 'jewelry' },
  { key: 'accessories', label: 'Finishing', category: 'accessories' },
];

export function RemixCarousel({ profile, items, onSaveCombo }: RemixCarouselProps) {
  const [mode, setMode] = useState<'slot' | 'capsule'>('slot');
  const [useDressMode, setUseDressMode] = useState(false);
  const [indices, setIndices] = useState<Record<SlotKey, number>>({
    top: 0,
    bottom: 0,
    dress: 0,
    outerwear: 0,
    shoes: 0,
    bag: 0,
    jewelry: 0,
    accessories: 0,
  });
  const [locks, setLocks] = useState<Record<SlotKey, boolean>>({
    top: false,
    bottom: false,
    dress: false,
    outerwear: false,
    shoes: false,
    bag: false,
    jewelry: false,
    accessories: false,
  });
  const [savedToast, setSavedToast] = useState(false);
  const [capsulePreset, setCapsulePreset] = useState<'finals' | 'conference' | 'weekend'>(
    'finals'
  );

  const pools = useMemo(() => {
    const map: Record<SlotKey, WardrobeItem[]> = {
      top: items.filter((i) => i.category === 'tops'),
      bottom: items.filter((i) => i.category === 'bottoms'),
      dress: items.filter((i) => i.category === 'dresses'),
      outerwear: items.filter((i) => i.category === 'outerwear'),
      shoes: items.filter((i) => i.category === 'shoes'),
      bag: items.filter((i) => i.category === 'bags'),
      jewelry: items.filter((i) => i.category === 'jewelry'),
      accessories: items.filter((i) => i.category === 'accessories'),
    };
    return map;
  }, [items]);

  const activeSlots = useMemo(() => {
    if (!useDressMode) return SLOT_CONFIG;
    return [
      { key: 'dress' as SlotKey, label: 'Dress / One-Piece', category: 'dresses' as ClothingCategory },
      ...SLOT_CONFIG.filter((s) => s.key !== 'top' && s.key !== 'bottom'),
    ];
  }, [useDressMode]);

  function getItem(slot: SlotKey): WardrobeItem | undefined {
    const pool = pools[slot];
    if (!pool.length) return undefined;
    return pool[indices[slot] % pool.length];
  }

  function stepSlot(slot: SlotKey, dir: 1 | -1) {
    const len = pools[slot].length;
    if (len <= 1) return;
    setIndices((prev) => ({
      ...prev,
      [slot]: (prev[slot] + dir + len) % len,
    }));
  }

  function spinUnlocked() {
    setIndices((prev) => {
      const next = { ...prev };
      for (const s of activeSlots) {
        if (!locks[s.key] && pools[s.key].length > 1) {
          let candidate = Math.floor(Math.random() * pools[s.key].length);
          if (candidate === prev[s.key]) {
            candidate = (candidate + 1) % pools[s.key].length;
          }
          next[s.key] = candidate;
        }
      }
      return next;
    });
  }

  function handleSaveCurrentCombo() {
    const slotMap: OutfitSlotMap = {
      topId: useDressMode ? undefined : getItem('top')?.id,
      bottomId: useDressMode ? undefined : getItem('bottom')?.id,
      dressId: useDressMode ? getItem('dress')?.id : undefined,
      outerwearId: getItem('outerwear')?.id,
      shoesId: getItem('shoes')?.id,
      bagId: getItem('bag')?.id,
      jewelryIds: getItem('jewelry') ? [getItem('jewelry')!.id] : [],
      accessoryIds: getItem('accessories') ? [getItem('accessories')!.id] : [],
    };

    const anchor = useDressMode ? getItem('dress') : getItem('top');
    const outfit: CuratedOutfit = {
      id: `remix_${Date.now()}`,
      title: `Remix · ${anchor?.name ?? 'Custom Spread'}`,
      occasion: 'Atelier Remix',
      psychMood: 'warm-approachable',
      stylistGreeting: `${profile.stylistName} saved your hand-mixed combination directly to your Lookbook.`,
      stylingRationale: 'Created interactively in Remix Studio.',
      proportionNotes: 'Balanced directly by your eye using the layer carousel.',
      colorNotes: 'Custom color pairing mixed from your wardrobe.',
      jewelryNotes: `Finished with ${getItem('jewelry')?.name ?? 'your chosen jewelry'} and ${getItem('bag')?.name ?? 'bag'}.`,
      items: slotMap,
      isSaved: true,
      wornDates: [],
      createdAt: new Date().toISOString(),
    };

    onSaveCombo(outfit);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2200);
  }

  const capsuleItems = useMemo(() => {
    const pick = (cat: ClothingCategory, n: number) =>
      items
        .filter((i) => i.category === cat)
        .filter((i) => {
          if (capsulePreset === 'conference') {
            return i.formality === 'tailored' || i.formality === 'smart-casual';
          }
          if (capsulePreset === 'weekend') {
            return i.formality === 'casual' || i.formality === 'lounge' || i.formality === 'smart-casual';
          }
          return true;
        })
        .slice(0, n);

    const picked = [
      ...pick('tops', 2),
      ...pick('bottoms', 2),
      ...pick('outerwear', 1),
      ...pick('shoes', 1),
      ...pick('bags', 1),
      ...pick('jewelry', 2),
    ];
    return picked.length ? picked : items.slice(0, 8);
  }, [items, capsulePreset]);

  return (
    <div className="space-y-5">
      {/* Sub-mode Switch */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--at-border)] bg-[var(--at-surface)] p-1.5">
        <button
          type="button"
          onClick={() => setMode('slot')}
          className={`flex-1 min-h-[42px] rounded-xl text-[13px] font-medium flex items-center justify-center gap-2 transition-colors ${
            mode === 'slot'
              ? 'bg-[var(--at-accent)] text-[var(--at-accent-ink)]'
              : 'text-[var(--at-ink-secondary)]'
          }`}
        >
          <Shuffle className="w-4 h-4" strokeWidth={1.5} />
          <span>Clueless Slot Remix</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('capsule')}
          className={`flex-1 min-h-[42px] rounded-xl text-[13px] font-medium flex items-center justify-center gap-2 transition-colors ${
            mode === 'capsule'
              ? 'bg-[var(--at-accent)] text-[var(--at-accent-ink)]'
              : 'text-[var(--at-ink-secondary)]'
          }`}
        >
          <Luggage className="w-4 h-4" strokeWidth={1.5} />
          <span>Capsule Packer</span>
        </button>
      </div>

      {mode === 'slot' ? (
        <div className="space-y-4">
          {/* Controls Header */}
          <div className="rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-editorial text-2xl font-medium text-[var(--at-ink)]">
                Pin &amp; Spin Outfit Mixer
              </h2>
              <p className="text-[12px] text-[var(--at-ink-secondary)]">
                Lock pieces you want to wear, then spin the rest.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setUseDressMode((v) => !v)}
                className="min-h-[40px] px-3.5 rounded-full border border-[var(--at-border)] bg-[var(--at-surface-soft)]/70 text-[12px] font-medium text-[var(--at-ink)]"
              >
                {useDressMode ? 'Switch to Separates' : 'Switch to Dresses'}
              </button>
            </div>
          </div>

          {/* Slot Rows */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {activeSlots.map((slot) => {
              const current = getItem(slot.key);
              const isLocked = locks[slot.key];
              const count = pools[slot.key].length;

              return (
                <motion.div
                  layout
                  key={slot.key}
                  className={`rounded-3xl border p-4 transition-colors ${
                    isLocked
                      ? 'border-[var(--at-accent)] bg-[var(--at-accent-soft)]/35'
                      : 'border-[var(--at-border)] bg-[var(--at-surface)]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-archive text-[10px] tracking-[0.16em] uppercase text-[var(--at-ink-muted)]">
                      {slot.label} {count > 0 ? `(${(indices[slot.key] % count) + 1}/${count})` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setLocks((prev) => ({ ...prev, [slot.key]: !prev[slot.key] }))
                      }
                      aria-label={isLocked ? `Unlock ${slot.label}` : `Lock ${slot.label}`}
                      className={`min-h-[36px] min-w-[36px] px-2.5 rounded-full border flex items-center gap-1 text-[11px] font-medium transition-colors ${
                        isLocked
                          ? 'bg-[var(--at-accent)] border-[var(--at-accent)] text-[var(--at-accent-ink)]'
                          : 'border-[var(--at-border)] text-[var(--at-ink-secondary)]'
                      }`}
                    >
                      {isLocked ? (
                        <>
                          <Lock className="w-3 h-3" strokeWidth={1.6} />
                          <span>Pinned</span>
                        </>
                      ) : (
                        <>
                          <Unlock className="w-3 h-3" strokeWidth={1.5} />
                          <span>Pin</span>
                        </>
                      )}
                    </button>
                  </div>

                  {current ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => stepSlot(slot.key, -1)}
                        disabled={count <= 1}
                        aria-label={`Previous ${slot.label}`}
                        className="min-h-[44px] min-w-[44px] rounded-full border border-[var(--at-border)] bg-[var(--at-bg)] flex items-center justify-center text-[var(--at-ink-secondary)] disabled:opacity-35"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>

                      <div className="flex-1 flex flex-col items-center text-center min-w-0">
                        <div className="h-28 w-full flex items-center justify-center rounded-2xl bg-[var(--at-bg)]/70 p-2 mb-2">
                          <img
                            src={current.thumbnailDataUrl || current.imageDataUrl}
                            alt={current.name}
                            className="max-h-24 w-auto object-contain"
                          />
                        </div>
                        <p className="text-[13px] font-medium text-[var(--at-ink)] line-clamp-1">
                          {current.name}
                        </p>
                        <p className="text-[11px] text-[var(--at-ink-muted)] line-clamp-1">
                          {current.fabric}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => stepSlot(slot.key, 1)}
                        disabled={count <= 1}
                        aria-label={`Next ${slot.label}`}
                        className="min-h-[44px] min-w-[44px] rounded-full border border-[var(--at-border)] bg-[var(--at-bg)] flex items-center justify-center text-[var(--at-ink-secondary)] disabled:opacity-35"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="h-32 flex items-center justify-center text-[12px] text-[var(--at-ink-muted)]">
                      No {slot.label.toLowerCase()} pieces uploaded yet
                    </div>
                  )}
                </motion.div>
              );
            })}
          </div>

          {/* Sticky Action Bar */}
          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={spinUnlocked}
              className="flex-1 min-h-[50px] rounded-2xl bg-[var(--at-accent)] hover:bg-[var(--at-accent-hover)] text-[var(--at-accent-ink)] text-[14px] font-medium flex items-center justify-center gap-2 transition-colors"
            >
              <Shuffle className="w-4 h-4" strokeWidth={1.5} />
              <span>Spin Unlocked Pieces</span>
            </button>

            <button
              type="button"
              onClick={handleSaveCurrentCombo}
              className="min-h-[50px] px-4 rounded-2xl border border-[var(--at-border)] bg-[var(--at-surface)] hover:border-[var(--at-accent)] text-[var(--at-ink)] text-[13px] font-medium flex items-center gap-2 transition-colors"
            >
              <Bookmark className="w-4 h-4 text-[var(--at-accent)]" strokeWidth={1.5} />
              <span>{savedToast ? 'Saved!' : 'Save Look'}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="font-editorial text-2xl font-medium text-[var(--at-ink)]">
              Mini Capsule Packer
            </h2>
            <p className="text-[13px] text-[var(--at-ink-secondary)] mt-0.5">
              Zero decision fatigue—a compact mix-and-match edit from your wardrobe.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              { id: 'finals', label: 'Finals & Library Week' },
              { id: 'conference', label: '3-Day Psych Conference' },
              { id: 'weekend', label: 'Slow Weekend Away' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setCapsulePreset(p.id as typeof capsulePreset)}
                className={`min-h-[40px] px-4 rounded-full border text-[12px] font-medium transition-colors ${
                  capsulePreset === p.id
                    ? 'bg-[var(--at-accent)] border-[var(--at-accent)] text-[var(--at-accent-ink)]'
                    : 'border-[var(--at-border)] text-[var(--at-ink-secondary)]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
            {capsuleItems.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)]/65 p-3 flex flex-col items-center text-center"
              >
                <span className="font-archive text-[9px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)] mb-1">
                  {item.category}
                </span>
                <img
                  src={item.thumbnailDataUrl || item.imageDataUrl}
                  alt={item.name}
                  className="h-24 w-auto object-contain my-1"
                />
                <p className="text-[12px] font-medium text-[var(--at-ink)] line-clamp-1">
                  {item.name}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
