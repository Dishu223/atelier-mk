'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bookmark,
  Check,
  ChevronDown,
  Download,
  Eye,
  Heart,
  Loader2,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { getPsychMoodMeta } from '@/lib/fashion-brain';
import { downscaleDataUrl, renderEditorialLookbookPng } from '@/lib/image-utils';
import { ATELIER_THEMES } from '@/lib/themes';
import type { AtelierProfile, CuratedOutfit, WardrobeItem } from '@/types/atelier';

interface OutfitSpreadCardProps {
  outfit: CuratedOutfit;
  itemsById: Map<string, WardrobeItem>;
  profile: AtelierProfile;
  onSaveToggle: (outfit: CuratedOutfit) => void;
  onMarkWorn: (outfit: CuratedOutfit) => void;
  onUpdateOutfit: (outfit: CuratedOutfit) => void;
  onUploadBodyPhotoNeeded?: () => void;
}

export function OutfitSpreadCard({
  outfit,
  itemsById,
  profile,
  onSaveToggle,
  onMarkWorn,
  onUpdateOutfit,
  onUploadBodyPhotoNeeded,
}: OutfitSpreadCardProps) {
  const [showTheory, setShowTheory] = useState(false);
  const [showTryOnModal, setShowTryOnModal] = useState(false);
  const [tryOnSpace, setTryOnSpace] = useState<string>('fashn-ai/fashn-vton-1.5');
  const [tryOnTarget, setTryOnTarget] = useState<'full' | 'top' | 'bottom' | 'outer' | 'dress'>('full');
  const [tryOnStatus, setTryOnStatus] = useState<string | null>(null);
  const [tryOnLoading, setTryOnLoading] = useState(false);
  const [tryOnError, setTryOnError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [wornFeedback, setWornFeedback] = useState(false);

  const moodMeta = getPsychMoodMeta(outfit.psychMood);

  const top = outfit.items.topId ? itemsById.get(outfit.items.topId) : undefined;
  const bottom = outfit.items.bottomId ? itemsById.get(outfit.items.bottomId) : undefined;
  const dress = outfit.items.dressId ? itemsById.get(outfit.items.dressId) : undefined;
  const outer = outfit.items.outerwearId ? itemsById.get(outfit.items.outerwearId) : undefined;
  const shoes = outfit.items.shoesId ? itemsById.get(outfit.items.shoesId) : undefined;
  const bag = outfit.items.bagId ? itemsById.get(outfit.items.bagId) : undefined;
  const jewels = outfit.items.jewelryIds
    .map((id) => itemsById.get(id))
    .filter(Boolean) as WardrobeItem[];
  const accessories = outfit.items.accessoryIds
    .map((id) => itemsById.get(id))
    .filter(Boolean) as WardrobeItem[];

  const hasFullSeparates = Boolean(top && bottom);
  const resolvedTarget =
    tryOnTarget === 'full' && !hasFullSeparates
      ? dress
        ? 'dress'
        : top
          ? 'top'
          : bottom
            ? 'bottom'
            : 'outer'
      : tryOnTarget;

  const primaryGarment =
    resolvedTarget === 'bottom'
      ? bottom || top || dress || outer
      : resolvedTarget === 'outer'
        ? outer || top || dress || bottom
        : resolvedTarget === 'dress'
          ? dress || top || outer || bottom
          : top || dress || outer || bottom;

  const allDisplaySlots: Array<{ label: string; item: WardrobeItem; span?: string }> = [];
  if (dress) {
    allDisplaySlots.push({ label: 'One Piece', item: dress, span: 'col-span-2' });
  } else {
    if (top) allDisplaySlots.push({ label: 'Top', item: top });
    if (bottom) allDisplaySlots.push({ label: 'Bottom', item: bottom });
  }
  if (outer) allDisplaySlots.push({ label: 'Layer', item: outer });
  if (shoes) allDisplaySlots.push({ label: 'Footwear', item: shoes });
  if (bag) allDisplaySlots.push({ label: 'Bag', item: bag });
  jewels.forEach((j) => allDisplaySlots.push({ label: 'Jewelry', item: j }));
  accessories.forEach((a) => allDisplaySlots.push({ label: 'Finish', item: a }));

  async function handleExportLookbook() {
    try {
      setExporting(true);
      const theme = ATELIER_THEMES[profile.themeId] ?? ATELIER_THEMES['buttery-roseclay'];
      const pngUrl = await renderEditorialLookbookPng(
        outfit,
        itemsById,
        theme,
        profile.atelierTitle
      );
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = `${outfit.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
      a.click();
    } finally {
      setExporting(false);
    }
  }

  async function callTryOnWithRetry(payload: {
    personImageDataUrl: string;
    garmentImageDataUrl: string;
    garmentDescription: string;
    garmentCategory: string;
    space: string;
    garments?: Array<{ label: string; description: string; imageDataUrl: string }>;
  }): Promise<string> {
    let lastErr: Error | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        if (attempt > 0) {
          setTryOnStatus('Waking up free Try-On studio, retrying...');
          await new Promise((r) => setTimeout(r, 1400));
        }
        const res = await fetch('/api/tryon', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            hfTokenOverride: profile.hfTokenOverride,
            geminiApiKeyOverride: profile.geminiApiKeyOverride,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.imageUrl) {
          throw new Error(data.error || 'Could not generate try-on preview.');
        }
        return String(data.imageUrl);
      } catch (err) {
        lastErr = err instanceof Error ? err : new Error('Network error during Try-On');
      }
    }
    throw lastErr ?? new Error('Try-On failed.');
  }

  function handleDownloadTryOn() {
    if (!outfit.tryOnImageUrl) return;
    const a = document.createElement('a');
    a.href = outfit.tryOnImageUrl;
    a.download = `${outfit.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-tryon.png`;
    a.click();
  }

  async function handleRunVirtualTryOn() {
    if (!profile.bodyPhotoDataUrl) {
      onUploadBodyPhotoNeeded?.();
      return;
    }
    if (!primaryGarment) {
      setTryOnError('Select an outfit with at least one garment first.');
      return;
    }

    try {
      setTryOnLoading(true);
      setTryOnError(null);
      const basePersonPng = await downscaleDataUrl(profile.bodyPhotoDataUrl, 700);

      // Single-shot multi-garment generation with Nano Banana (Gemini Image)
      if (tryOnSpace === 'gemini-nano-banana') {
        setTryOnStatus('Composing full outfit + accessories with Nano Banana...');
        const chosenItems =
          resolvedTarget === 'full'
            ? [top, bottom, outer, shoes, bag, ...jewels].filter(Boolean) as WardrobeItem[]
            : [primaryGarment];
        const garmentsPayload = await Promise.all(
          chosenItems.map(async (item) => ({
            label: item.category,
            description: `${item.name} (${item.fabric}, ${item.colors.join(' ')})`,
            imageDataUrl: await downscaleDataUrl(item.imageDataUrl, 560),
          }))
        );
        const imageUrl = await callTryOnWithRetry({
          personImageDataUrl: basePersonPng,
          garmentImageDataUrl: garmentsPayload[0]?.imageDataUrl || '',
          garmentDescription: outfit.title,
          garmentCategory: primaryGarment.category,
          space: 'gemini-nano-banana',
          garments: garmentsPayload,
        });
        onUpdateOutfit({
          ...outfit,
          isSaved: true,
          tryOnImageUrl: imageUrl,
        });
        return;
      }

      // Chained 2-step Full Look (Top + Bottom) on free Hugging Face GPUs
      if (resolvedTarget === 'full' && top && bottom) {
        setTryOnStatus(`Step 1/2: Putting on ${top.name}...`);
        const topPng = await downscaleDataUrl(top.imageDataUrl, 700);
        const step1Image = await callTryOnWithRetry({
          personImageDataUrl: basePersonPng,
          garmentImageDataUrl: topPng,
          garmentDescription: `${top.name}, ${top.fabric}, ${top.colors.join(' ')}`,
          garmentCategory: top.category,
          space: tryOnSpace,
        });

        onUpdateOutfit({
          ...outfit,
          isSaved: true,
          tryOnImageUrl: step1Image,
        });

        setTryOnStatus(`Step 2/2: Pairing ${bottom.name}...`);
        const bottomPng = await downscaleDataUrl(bottom.imageDataUrl, 700);
        const step1Compressed = await downscaleDataUrl(step1Image, 700);
        try {
          const lowerEngine =
            tryOnSpace === 'franciszzj/Leffa' || tryOnSpace === 'zhengchong/CatVTON'
              ? tryOnSpace
              : 'fashn-ai/fashn-vton-1.5';
          const finalImage = await callTryOnWithRetry({
            personImageDataUrl: step1Compressed,
            garmentImageDataUrl: bottomPng,
            garmentDescription: `${bottom.name}, ${bottom.fabric}, ${bottom.colors.join(' ')}`,
            garmentCategory: 'bottoms',
            space: lowerEngine,
          });
          onUpdateOutfit({
            ...outfit,
            isSaved: true,
            tryOnImageUrl: finalImage,
          });
        } catch (step2Err) {
          setTryOnError(
            `Top preview saved! Bottom layer (${bottom.name}) couldn't finish because the free GPU queue was busy—tap "Bottom Only" to add the pants next (${
              step2Err instanceof Error ? step2Err.message : 'busy'
            }).`
          );
        }
        return;
      }

      // Single-piece try-on (Top Only, Bottom Only, Dress, or Outerwear)
      const targetItem = primaryGarment;
      const engineForPiece =
        targetItem.category === 'bottoms' &&
        (tryOnSpace === 'yisol/IDM-VTON' || tryOnSpace === 'Kwai-Kolors/Kolors-Virtual-Try-On')
          ? 'fashn-ai/fashn-vton-1.5'
          : tryOnSpace;

      setTryOnStatus(`Trying on ${targetItem.name}...`);
      const garmentPng = await downscaleDataUrl(targetItem.imageDataUrl, 700);
      const imageUrl = await callTryOnWithRetry({
        personImageDataUrl: basePersonPng,
        garmentImageDataUrl: garmentPng,
        garmentDescription: `${targetItem.name}, ${targetItem.fabric}, ${targetItem.colors.join(' ')}`,
        garmentCategory: targetItem.category,
        space: engineForPiece,
      });

      onUpdateOutfit({
        ...outfit,
        isSaved: true,
        tryOnImageUrl: imageUrl,
      });
    } catch (err) {
      setTryOnError(err instanceof Error ? err.message : 'Virtual Try-On busy right now.');
    } finally {
      setTryOnLoading(false);
      setTryOnStatus(null);
    }
  }

  return (
    <motion.article
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] overflow-hidden"
    >
      {/* Editorial Header */}
      <div className="p-5 sm:p-6 border-b border-[var(--at-border)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className="font-archive text-[10px] tracking-[0.18em] uppercase px-2.5 py-1 rounded-full bg-[var(--at-accent-soft)] text-[var(--at-accent)]">
                {moodMeta.label}
              </span>
              <span className="font-archive text-[10px] tracking-[0.14em] uppercase text-[var(--at-ink-muted)]">
                {allDisplaySlots.length} Pieces
              </span>
            </div>
            <h3 className="font-editorial text-2xl sm:text-[28px] font-medium text-[var(--at-ink)] leading-tight">
              {outfit.title}
            </h3>
          </div>

          <button
            type="button"
            onClick={() => onSaveToggle(outfit)}
            aria-label={outfit.isSaved ? 'Remove from Lookbook' : 'Save to Lookbook'}
            className={`min-h-[44px] min-w-[44px] rounded-full border flex items-center justify-center transition-colors duration-200 ${
              outfit.isSaved
                ? 'bg-[var(--at-accent)] border-[var(--at-accent)] text-[var(--at-accent-ink)]'
                : 'border-[var(--at-border)] text-[var(--at-ink-secondary)] hover:border-[var(--at-accent)]'
            }`}
          >
            <Bookmark
              className="w-4 h-4"
              strokeWidth={1.5}
              fill={outfit.isSaved ? 'currentColor' : 'none'}
            />
          </button>
        </div>

        {/* Stylist Greeting */}
        {outfit.stylistGreeting && (
          <p className="mt-3 text-[14px] leading-relaxed text-[var(--at-ink-secondary)]">
            {outfit.stylistGreeting}
          </p>
        )}
      </div>

      {/* Photo Collage of Real Wardrobe Pieces */}
      <div className="p-4 sm:p-5 bg-[var(--at-surface-soft)]/45">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {allDisplaySlots.map(({ label, item, span }, idx) => (
            <div
              key={`${item.id}-${idx}`}
              className={`${span ?? ''} group relative rounded-2xl border border-[var(--at-border)] bg-[var(--at-surface)] p-3 flex flex-col justify-between min-h-[138px]`}
            >
              <div className="flex items-center justify-between gap-1 mb-1.5">
                <span className="font-archive text-[9px] tracking-[0.16em] uppercase text-[var(--at-ink-muted)]">
                  {label}
                </span>
                <span
                  className="w-2.5 h-2.5 rounded-full border border-[var(--at-border-strong)] shrink-0"
                  style={{ backgroundColor: item.primaryHex }}
                  title={item.colors.join(', ')}
                />
              </div>

              <div className="flex-1 flex items-center justify-center py-1">
                <img
                  src={item.thumbnailDataUrl || item.imageDataUrl}
                  alt={item.name}
                  className="max-h-24 w-auto object-contain rounded-lg"
                />
              </div>

              <p className="mt-2 text-[12px] font-medium text-[var(--at-ink)] leading-snug line-clamp-1">
                {item.name}
              </p>
            </div>
          ))}
        </div>

        {/* Try-On Result Banner if Generated */}
        {outfit.tryOnImageUrl && (
          <div className="mt-3 rounded-2xl border border-[var(--at-border-strong)] bg-[var(--at-surface)] p-3 flex items-center gap-3">
            <img
              src={outfit.tryOnImageUrl}
              alt="Virtual try-on preview"
              onError={() => onUpdateOutfit({ ...outfit, tryOnImageUrl: undefined })}
              className="w-16 h-20 object-cover rounded-xl border border-[var(--at-border)]"
            />
            <div className="flex-1 min-w-0">
              <p className="font-archive text-[10px] tracking-[0.16em] uppercase text-[var(--at-accent)]">
                Saved in Lookbook
              </p>
              <p className="text-[13px] text-[var(--at-ink)] font-medium mt-0.5">
                Generated Look Preview
              </p>
              <div className="mt-1 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowTryOnModal(true)}
                  className="text-[12px] underline underline-offset-4 text-[var(--at-ink-secondary)] hover:text-[var(--at-ink)]"
                >
                  Open Full Preview
                </button>
                <button
                  type="button"
                  onClick={handleDownloadTryOn}
                  className="text-[12px] underline underline-offset-4 text-[var(--at-accent)]"
                >
                  Download Photo
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Action Buttons Row */}
      <div className="px-4 sm:px-6 py-3.5 border-t border-[var(--at-border)] flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setShowTryOnModal(true)}
          className="min-h-[44px] flex-1 min-w-[140px] px-3.5 rounded-2xl bg-[var(--at-accent)] hover:bg-[var(--at-accent-hover)] text-[var(--at-accent-ink)] text-[13px] font-medium flex items-center justify-center gap-2 transition-colors"
        >
          <Eye className="w-4 h-4" strokeWidth={1.5} />
          <span>Visualize on Me</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onMarkWorn(outfit);
            setWornFeedback(true);
            setTimeout(() => setWornFeedback(false), 2000);
          }}
          className="min-h-[44px] px-3.5 rounded-2xl border border-[var(--at-border)] bg-[var(--at-surface)] hover:bg-[var(--at-surface-soft)] text-[var(--at-ink)] text-[13px] font-medium flex items-center gap-1.5 transition-colors"
        >
          {wornFeedback ? (
            <>
              <Check className="w-4 h-4 text-[var(--at-accent)]" strokeWidth={1.6} />
              <span>Logged</span>
            </>
          ) : (
            <>
              <Heart className="w-4 h-4 text-[var(--at-accent)]" strokeWidth={1.5} />
              <span>Wear Today</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleExportLookbook}
          disabled={exporting}
          aria-label="Export Lookbook PNG"
          className="min-h-[44px] min-w-[44px] px-3 rounded-2xl border border-[var(--at-border)] bg-[var(--at-surface)] hover:bg-[var(--at-surface-soft)] text-[var(--at-ink-secondary)] text-[13px] flex items-center justify-center gap-1.5 transition-colors"
        >
          {exporting ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Download className="w-4 h-4" strokeWidth={1.5} />
          )}
          <span className="hidden sm:inline">Save Card</span>
        </button>
      </div>

      {/* Expandable Fashion Knowledge Notes */}
      <div className="border-t border-[var(--at-border)]">
        <button
          type="button"
          onClick={() => setShowTheory((v) => !v)}
          className="w-full min-h-[46px] px-5 sm:px-6 flex items-center justify-between text-[13px] font-medium text-[var(--at-ink-secondary)] hover:text-[var(--at-ink)] transition-colors"
        >
          <span>Why {profile.stylistName} paired this look</span>
          <ChevronDown
            className={`w-4 h-4 transition-transform duration-200 ${
              showTheory ? 'rotate-180' : ''
            }`}
            strokeWidth={1.5}
          />
        </button>

        <AnimatePresence initial={false}>
          {showTheory && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22 }}
              className="overflow-hidden"
            >
              <div className="px-5 sm:px-6 pb-5 space-y-3 text-[13px] leading-relaxed">
                <div className="rounded-2xl bg-[var(--at-surface-soft)]/70 p-3.5">
                  <p className="font-archive text-[10px] tracking-[0.16em] uppercase text-[var(--at-accent)] mb-1">
                    Proportion & Silhouette
                  </p>
                  <p className="text-[var(--at-ink-secondary)]">{outfit.proportionNotes}</p>
                </div>

                <div className="rounded-2xl bg-[var(--at-surface-soft)]/70 p-3.5">
                  <p className="font-archive text-[10px] tracking-[0.16em] uppercase text-[var(--at-accent)] mb-1">
                    Color & Texture Dialog
                  </p>
                  <p className="text-[var(--at-ink-secondary)]">{outfit.colorNotes}</p>
                </div>

                <div className="rounded-2xl bg-[var(--at-surface-soft)]/70 p-3.5">
                  <p className="font-archive text-[10px] tracking-[0.16em] uppercase text-[var(--at-gold)] mb-1">
                    Jewelry, Shoes & Bag
                  </p>
                  <p className="text-[var(--at-ink-secondary)]">{outfit.jewelryNotes}</p>
                </div>

                {outfit.careReminder && (
                  <p className="text-[12px] italic text-[var(--at-ink-muted)] pt-1">
                    {outfit.careReminder}
                  </p>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Virtual Try-On Modal */}
      <AnimatePresence>
        {showTryOnModal && (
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
              className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-6 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between mb-4">
                <div>
                  <p className="font-archive text-[10px] tracking-[0.18em] uppercase text-[var(--at-accent)]">
                    Visual Presentation
                  </p>
                  <h4 className="font-editorial text-2xl font-medium text-[var(--at-ink)]">
                    How You Will Look
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTryOnModal(false)}
                  className="min-h-[44px] min-w-[44px] rounded-full border border-[var(--at-border)] flex items-center justify-center text-[var(--at-ink-secondary)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {!profile.bodyPhotoDataUrl ? (
                <div className="rounded-2xl border border-dashed border-[var(--at-border-strong)] bg-[var(--at-surface-soft)]/55 p-6 text-center">
                  <UserRound
                    className="w-8 h-8 mx-auto text-[var(--at-accent)] mb-2"
                    strokeWidth={1.3}
                  />
                  <p className="text-[14px] font-medium text-[var(--at-ink)] mb-1">
                    Add a mirror or full-body photo once
                  </p>
                  <p className="text-[13px] text-[var(--at-ink-secondary)] mb-4">
                    Your photo stays private on your device and lets our free Virtual Try-On
                    engine preview garments directly on you.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setShowTryOnModal(false);
                      onUploadBodyPhotoNeeded?.();
                    }}
                    className="min-h-[44px] px-5 rounded-2xl bg-[var(--at-accent)] text-[var(--at-accent-ink)] text-[13px] font-medium"
                  >
                    Upload My Reference Photo
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Piece Selector Pills */}
                  <div className="flex flex-wrap gap-1.5">
                    {hasFullSeparates && (
                      <button
                        type="button"
                        onClick={() => setTryOnTarget('full')}
                        className={`min-h-[36px] px-3 rounded-full border text-[11px] font-medium transition-colors ${
                          resolvedTarget === 'full'
                            ? 'bg-[var(--at-accent)] border-[var(--at-accent)] text-[var(--at-accent-ink)]'
                            : 'border-[var(--at-border)] text-[var(--at-ink-secondary)]'
                        }`}
                      >
                        Full Look (Top + Bottom)
                      </button>
                    )}
                    {top && (
                      <button
                        type="button"
                        onClick={() => setTryOnTarget('top')}
                        className={`min-h-[36px] px-3 rounded-full border text-[11px] font-medium transition-colors ${
                          resolvedTarget === 'top'
                            ? 'bg-[var(--at-accent)] border-[var(--at-accent)] text-[var(--at-accent-ink)]'
                            : 'border-[var(--at-border)] text-[var(--at-ink-secondary)]'
                        }`}
                      >
                        Top Only
                      </button>
                    )}
                    {bottom && (
                      <button
                        type="button"
                        onClick={() => setTryOnTarget('bottom')}
                        className={`min-h-[36px] px-3 rounded-full border text-[11px] font-medium transition-colors ${
                          resolvedTarget === 'bottom'
                            ? 'bg-[var(--at-accent)] border-[var(--at-accent)] text-[var(--at-accent-ink)]'
                            : 'border-[var(--at-border)] text-[var(--at-ink-secondary)]'
                        }`}
                      >
                        Bottom Only
                      </button>
                    )}
                    {dress && (
                      <button
                        type="button"
                        onClick={() => setTryOnTarget('dress')}
                        className={`min-h-[36px] px-3 rounded-full border text-[11px] font-medium transition-colors ${
                          resolvedTarget === 'dress'
                            ? 'bg-[var(--at-accent)] border-[var(--at-accent)] text-[var(--at-accent-ink)]'
                            : 'border-[var(--at-border)] text-[var(--at-ink-secondary)]'
                        }`}
                      >
                        Dress
                      </button>
                    )}
                    {outer && (
                      <button
                        type="button"
                        onClick={() => setTryOnTarget('outer')}
                        className={`min-h-[36px] px-3 rounded-full border text-[11px] font-medium transition-colors ${
                          resolvedTarget === 'outer'
                            ? 'bg-[var(--at-accent)] border-[var(--at-accent)] text-[var(--at-accent-ink)]'
                            : 'border-[var(--at-border)] text-[var(--at-ink-secondary)]'
                        }`}
                      >
                        Layer
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)] p-2.5 text-center">
                      <p className="font-archive text-[9px] uppercase tracking-[0.16em] text-[var(--at-ink-muted)] mb-1.5">
                        Your Photo
                      </p>
                      <img
                        src={profile.bodyPhotoDataUrl}
                        alt="Your reference"
                        className="h-44 w-full object-cover rounded-xl"
                      />
                    </div>
                    <div className="rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)] p-2.5 text-center">
                      <p className="font-archive text-[9px] uppercase tracking-[0.16em] text-[var(--at-ink-muted)] mb-1.5">
                        {resolvedTarget === 'full' ? 'Top + Bottom' : 'Featured Piece'}
                      </p>
                      {resolvedTarget === 'full' && top && bottom ? (
                        <div className="h-44 grid grid-cols-2 gap-1.5 items-center">
                          <img
                            src={top.imageDataUrl}
                            alt={top.name}
                            className="max-h-40 w-full object-contain rounded-lg"
                          />
                          <img
                            src={bottom.imageDataUrl}
                            alt={bottom.name}
                            className="max-h-40 w-full object-contain rounded-lg"
                          />
                        </div>
                      ) : (
                        primaryGarment && (
                          <img
                            src={primaryGarment.imageDataUrl}
                            alt={primaryGarment.name}
                            className="h-44 w-full object-contain rounded-xl"
                          />
                        )
                      )}
                    </div>
                  </div>

                  {outfit.tryOnImageUrl && (
                    <div className="rounded-2xl border border-[var(--at-border-strong)] bg-[var(--at-bg)] p-3 text-center space-y-2.5">
                      <div className="flex items-center justify-between px-1">
                        <p className="font-archive text-[10px] uppercase tracking-[0.16em] text-[var(--at-accent)]">
                          Generated Try-On · Saved
                        </p>
                        <button
                          type="button"
                          onClick={handleDownloadTryOn}
                          className="min-h-[34px] px-3 rounded-full border border-[var(--at-border)] bg-[var(--at-surface)] hover:border-[var(--at-accent)] text-[12px] font-medium text-[var(--at-ink)] flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5 text-[var(--at-accent)]" />
                          <span>Download Photo</span>
                        </button>
                      </div>
                      <img
                        src={outfit.tryOnImageUrl}
                        alt="Generated try-on"
                        onError={() => {
                          onUpdateOutfit({ ...outfit, tryOnImageUrl: undefined });
                          setTryOnError(
                            'Previous preview link expired. Tap Generate Try-On Image to create a permanent preview.'
                          );
                        }}
                        className="max-h-80 mx-auto rounded-xl object-contain"
                      />
                    </div>
                  )}

                  <div className="flex flex-col gap-2">
                    <label className="font-archive text-[10px] uppercase tracking-[0.16em] text-[var(--at-ink-muted)]">
                      Free Try-On Engine (Hugging Face Space)
                    </label>
                    <select
                      value={tryOnSpace}
                      onChange={(e) => setTryOnSpace(e.target.value)}
                      className="min-h-[44px] rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)] px-3.5 text-[13px] text-[var(--at-ink)]"
                    >
                      <option value="fashn-ai/fashn-vton-1.5">
                        FASHN VTON 1.5 (Fast &amp; Free · Tops + Bottoms)
                      </option>
                      <option value="gemini-nano-banana">
                        Nano Banana (5s Full Outfit · Uses AI Studio Credits)
                      </option>
                      <option value="franciszzj/Leffa">Leffa (Free · Texture &amp; Pose)</option>
                      <option value="yisol/IDM-VTON">IDM-VTON (Free · Tops &amp; Dresses)</option>
                      <option value="Kwai-Kolors/Kolors-Virtual-Try-On">
                        Kolors Virtual Try-On (Free)
                      </option>
                      <option value="zhengchong/CatVTON">CatVTON (Free · Lightweight)</option>
                    </select>
                  </div>

                  {tryOnError && (
                    <p className="rounded-2xl bg-[var(--at-accent-soft)] p-3 text-[12px] text-[var(--at-danger)] leading-relaxed">
                      {tryOnError}
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={tryOnLoading}
                    onClick={handleRunVirtualTryOn}
                    className="w-full min-h-[48px] rounded-2xl bg-[var(--at-accent)] hover:bg-[var(--at-accent-hover)] text-[var(--at-accent-ink)] text-[14px] font-medium flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {tryOnLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{tryOnStatus || 'Developing Preview (~20-40s on free GPU)...'}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" strokeWidth={1.5} />
                        <span>
                          {outfit.tryOnImageUrl ? 'Regenerate Preview' : 'Generate Try-On Image'}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.article>
  );
}
