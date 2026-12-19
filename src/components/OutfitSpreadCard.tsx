'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bookmark,
  Calendar,
  Check,
  ChevronDown,
  Download,
  Eye,
  Heart,
  Layers,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { useBackgroundJobs } from '@/components/BackgroundJobsProvider';
import { DotsWaveLoader } from '@/components/DotsWaveLoader';
import { LookCanvasModal } from '@/components/LookCanvasModal';
import { getPsychMoodMeta } from '@/lib/fashion-brain';
import { downscaleDataUrl, renderEditorialLookbookPng } from '@/lib/image-utils';
import { ATELIER_THEMES } from '@/lib/themes';
import type { AtelierProfile, CuratedOutfit, WardrobeItem } from '@/types/atelier';

interface OutfitSpreadCardProps {
  outfit: CuratedOutfit;
  itemsById: Map<string, WardrobeItem>;
  allItems?: WardrobeItem[];
  profile: AtelierProfile;
  onSaveToggle: (outfit: CuratedOutfit) => void;
  onMarkWorn: (outfit: CuratedOutfit) => void;
  onUpdateOutfit: (outfit: CuratedOutfit) => void;
  onUploadBodyPhotoNeeded?: () => void;
}

export function OutfitSpreadCard({
  outfit,
  itemsById,
  allItems = [],
  profile,
  onSaveToggle,
  onMarkWorn,
  onUpdateOutfit,
  onUploadBodyPhotoNeeded,
}: OutfitSpreadCardProps) {
  const [showTheory, setShowTheory] = useState(false);
  const [showTryOnModal, setShowTryOnModal] = useState(false);
  const [showCanvasModal, setShowCanvasModal] = useState(false);
  const [showPlanBar, setShowPlanBar] = useState(false);
  const [swapTarget, setSwapTarget] = useState<{
    slotKey: 'topId' | 'bottomId' | 'dressId' | 'outerwearId' | 'shoesId' | 'bagId' | 'jewelryIds' | 'accessoryIds';
    currentId: string;
    label: string;
  } | null>(null);
  const [selectedRefPhotoUrl, setSelectedRefPhotoUrl] = useState<string>(
    () => profile.referencePhotos?.[0]?.dataUrl || profile.bodyPhotoDataUrl || ''
  );
  const [tryOnSpace, setTryOnSpace] = useState<string>('fashn-ai/fashn-vton-1.5');
  const [tryOnStatus, setTryOnStatus] = useState<string | null>(null);
  const [tryOnLoading, setTryOnLoading] = useState(false);
  const [tryOnError, setTryOnError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [wornFeedback, setWornFeedback] = useState(false);
  const [promptCopied, setPromptCopied] = useState(false);
  const { startJob, updateJob, finishJob, failJob } = useBackgroundJobs();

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

  const [selectedPieceIds, setSelectedPieceIds] = useState<string[]>(() =>
    allDisplaySlots.map((s) => s.item.id)
  );

  function toggleTryOnPiece(id: string) {
    setSelectedPieceIds((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  }

  const tickedSlots = allDisplaySlots.filter((s) =>
    selectedPieceIds.includes(s.item.id)
  );
  const tickedGarments = tickedSlots
    .map((s) => s.item)
    .filter((i) =>
      i.category === 'dresses' ||
      i.category === 'tops' ||
      i.category === 'bottoms' ||
      i.category === 'outerwear'
    );
  const tickedStyledWith = tickedSlots.filter(
    (s) =>
      s.item.category === 'shoes' ||
      s.item.category === 'bags' ||
      s.item.category === 'jewelry' ||
      s.item.category === 'accessories'
  );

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

  function handleCopyFlowPrompt() {
    const list = tickedSlots
      .map(({ label, item }) => `- ${label}: ${item.name} (${item.fabric}, ${item.colors.join(' ')})`)
      .join('\n');
    const promptText = `Keep the exact person, face, hair, and room aesthetic from my reference photo. Dress me in this complete outfit:\n${list}\nAdjust my arm/hand pose slightly if needed so any bag/purse is naturally held or worn, and frame full-body if shoes are included.`;
    navigator.clipboard?.writeText(promptText).catch(() => null);
    setPromptCopied(true);
    setTimeout(() => setPromptCopied(false), 2200);
  }

  function handleDownloadTryOn() {
    if (!outfit.tryOnImageUrl) return;
    const a = document.createElement('a');
    a.href = outfit.tryOnImageUrl;
    a.download = `${outfit.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-tryon.png`;
    a.click();
  }

  const activePersonPhoto =
    selectedRefPhotoUrl ||
    profile.referencePhotos?.[0]?.dataUrl ||
    profile.bodyPhotoDataUrl ||
    '';

  const next7Days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    return {
      iso: d.toISOString().slice(0, 10),
      label:
        i === 0
          ? 'Today'
          : i === 1
            ? 'Tomorrow'
            : d.toLocaleDateString('en-US', { weekday: 'short' }),
    };
  });

  function getSlotKeyForItem(item: WardrobeItem): 'topId' | 'bottomId' | 'dressId' | 'outerwearId' | 'shoesId' | 'bagId' | 'jewelryIds' | 'accessoryIds' {
    if (item.id === outfit.items.topId) return 'topId';
    if (item.id === outfit.items.bottomId) return 'bottomId';
    if (item.id === outfit.items.dressId) return 'dressId';
    if (item.id === outfit.items.outerwearId) return 'outerwearId';
    if (item.id === outfit.items.shoesId) return 'shoesId';
    if (item.id === outfit.items.bagId) return 'bagId';
    if (outfit.items.jewelryIds.includes(item.id)) return 'jewelryIds';
    return 'accessoryIds';
  }

  function handleSwapPiece(newItem: WardrobeItem) {
    if (!swapTarget) return;
    const nextSlots = { ...outfit.items };
    if (swapTarget.slotKey === 'jewelryIds') {
      nextSlots.jewelryIds = nextSlots.jewelryIds.map((id) =>
        id === swapTarget.currentId ? newItem.id : id
      );
    } else if (swapTarget.slotKey === 'accessoryIds') {
      nextSlots.accessoryIds = nextSlots.accessoryIds.map((id) =>
        id === swapTarget.currentId ? newItem.id : id
      );
    } else {
      nextSlots[swapTarget.slotKey] = newItem.id;
    }
    onUpdateOutfit({ ...outfit, items: nextSlots });
    setSelectedPieceIds((prev) =>
      prev.map((id) => (id === swapTarget.currentId ? newItem.id : id))
    );
    setSwapTarget(null);
  }

  const swapAlternatives = swapTarget
    ? allItems.filter((candidate) => {
        const current = itemsById.get(swapTarget.currentId);
        return current && candidate.category === current.category && candidate.id !== current.id;
      })
    : [];

  async function handleRunVirtualTryOn() {
    if (!activePersonPhoto) {
      onUploadBodyPhotoNeeded?.();
      return;
    }
    if (tickedSlots.length === 0) {
      setTryOnError('Tick at least one piece to preview.');
      return;
    }

    const jobId = `tryon_${outfit.id}`;
    try {
      setTryOnLoading(true);
      setTryOnError(null);
      startJob({
        id: jobId,
        label: `Developing "${outfit.title}"`,
        sublabel: 'Keep browsing — we will let you know when ready',
        actionLabel: 'View',
        onAction: () => setShowTryOnModal(true),
      });
      let currentPersonPng = await downscaleDataUrl(activePersonPhoto, 700);

      // Single-shot multi-item generation with Nano Banana (clothes + shoes + bag + jewelry)
      if (tryOnSpace === 'gemini-nano-banana') {
        const msg = `Composing ${tickedSlots.length} ticked pieces with Nano Banana...`;
        setTryOnStatus(msg);
        updateJob(jobId, { sublabel: msg });
        const garmentsPayload = await Promise.all(
          tickedSlots.map(async ({ label, item }) => ({
            label,
            description: `${item.name} (${item.fabric}, ${item.colors.join(' ')})`,
            imageDataUrl: await downscaleDataUrl(item.imageDataUrl, 560),
          }))
        );
        const imageUrl = await callTryOnWithRetry({
          personImageDataUrl: currentPersonPng,
          garmentImageDataUrl: garmentsPayload[0]?.imageDataUrl || '',
          garmentDescription: outfit.title,
          garmentCategory: garmentsPayload[0]?.label || 'tops',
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

      if (tickedGarments.length === 0) {
        setTryOnError(
          'Free Hugging Face VTON requires at least 1 ticked garment (Top, Bottom, Dress, or Layer) — or switch engine to Nano Banana to render accessories alone.'
        );
        return;
      }

      // Chained multi-garment Try-On for all ticked garments (e.g. Top -> Bottom -> Layer)
      for (let idx = 0; idx < tickedGarments.length; idx++) {
        const piece = tickedGarments[idx];
        setTryOnStatus(
          tickedGarments.length > 1
            ? `Step ${idx + 1}/${tickedGarments.length}: Putting on ${piece.name}...`
            : `Trying on ${piece.name}...`
        );

        const isLower = piece.category === 'bottoms';
        const engineForPiece =
          isLower &&
          (tryOnSpace === 'yisol/IDM-VTON' || tryOnSpace === 'Kwai-Kolors/Kolors-Virtual-Try-On')
            ? 'fashn-ai/fashn-vton-1.5'
            : tryOnSpace;

        const garmentPng = await downscaleDataUrl(piece.imageDataUrl, 700);
        try {
          const stepResult = await callTryOnWithRetry({
            personImageDataUrl: currentPersonPng,
            garmentImageDataUrl: garmentPng,
            garmentDescription: `${piece.name}, ${piece.fabric}, ${piece.colors.join(' ')}`,
            garmentCategory: piece.category,
            space: engineForPiece,
          });
          currentPersonPng = await downscaleDataUrl(stepResult, 700);
          onUpdateOutfit({
            ...outfit,
            isSaved: true,
            tryOnImageUrl: stepResult,
          });
          finishJob(jobId, {
            label: `Preview ready · ${outfit.title}`,
            sublabel: 'Saved to your Lookbook',
            actionLabel: 'Open',
            onAction: () => setShowTryOnModal(true),
          });
        } catch (stepErr) {
          if (idx > 0) {
            const msg = `Saved progress so far! Could not layer ${piece.name} (${
              stepErr instanceof Error ? stepErr.message : 'queue busy'
            }).`;
            setTryOnError(msg);
            failJob(jobId, msg);
            return;
          }
          throw stepErr;
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Virtual Try-On busy right now.';
      setTryOnError(msg);
      failJob(jobId, msg);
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
              {outfit.isAnchor && (
                <span className="font-archive text-[10px] tracking-[0.14em] uppercase px-2.5 py-1 rounded-full border border-[var(--at-accent)]/40 bg-[var(--at-surface-soft)] text-[var(--at-ink)] flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-[var(--at-accent)]" strokeWidth={1.6} />
                  <span>Anchor Look</span>
                </span>
              )}
              <span className="font-archive text-[10px] tracking-[0.14em] uppercase text-[var(--at-ink-muted)]">
                {allDisplaySlots.length} Pieces
              </span>
            </div>
            <h3 className="font-editorial text-2xl sm:text-[28px] font-medium text-[var(--at-ink)] leading-tight">
              {outfit.title}
            </h3>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                onUpdateOutfit({
                  ...outfit,
                  isSaved: outfit.isAnchor ? outfit.isSaved : true,
                  isAnchor: !outfit.isAnchor,
                })
              }
              title={
                outfit.isAnchor
                  ? 'Remove Anchor Look tag'
                  : 'Bookmark as Exam / Presentation Anchor Look'
              }
              aria-label={outfit.isAnchor ? 'Remove Anchor Look' : 'Set as Anchor Look'}
              className={`min-h-[44px] min-w-[44px] rounded-full border flex items-center justify-center transition-colors duration-200 ${
                outfit.isAnchor
                  ? 'bg-[var(--at-accent-soft)] border-[var(--at-accent)] text-[var(--at-accent)]'
                  : 'border-[var(--at-border)] text-[var(--at-ink-muted)] hover:border-[var(--at-accent)] hover:text-[var(--at-ink)]'
              }`}
            >
              <ShieldCheck className="w-4 h-4" strokeWidth={1.5} />
            </button>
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
                <div className="flex items-center gap-1.5">
                  {allItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSwapTarget({
                          slotKey: getSlotKeyForItem(item),
                          currentId: item.id,
                          label,
                        })
                      }
                      aria-label={`Swap ${label}`}
                      title={`Swap ${label}`}
                      className="p-1 rounded-full text-[var(--at-ink-muted)] hover:text-[var(--at-accent)] hover:bg-[var(--at-accent-soft)]/50 transition-colors"
                    >
                      <RefreshCw className="w-3 h-3" strokeWidth={1.6} />
                    </button>
                  )}
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-[var(--at-border-strong)] shrink-0"
                    style={{ backgroundColor: item.primaryHex }}
                    title={item.colors.join(', ')}
                  />
                </div>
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
          onClick={() => setShowCanvasModal(true)}
          aria-label="Open Freeform Canvas"
          className="min-h-[44px] min-w-[44px] px-3 rounded-2xl border border-[var(--at-border)] bg-[var(--at-surface)] hover:bg-[var(--at-surface-soft)] text-[var(--at-ink-secondary)] text-[13px] flex items-center justify-center gap-1.5 transition-colors"
        >
          <Layers className="w-4 h-4 text-[var(--at-accent)]" strokeWidth={1.5} />
          <span className="hidden sm:inline">Canvas</span>
        </button>

        <button
          type="button"
          onClick={() => setShowPlanBar((v) => !v)}
          aria-label="Plan for day"
          className={`min-h-[44px] min-w-[44px] px-3 rounded-2xl border text-[13px] flex items-center justify-center gap-1.5 transition-colors ${
            outfit.plannedDate
              ? 'border-[var(--at-accent)] bg-[var(--at-accent-soft)]/50 text-[var(--at-ink)]'
              : 'border-[var(--at-border)] bg-[var(--at-surface)] hover:bg-[var(--at-surface-soft)] text-[var(--at-ink-secondary)]'
          }`}
        >
          <Calendar className="w-4 h-4 text-[var(--at-accent)]" strokeWidth={1.5} />
          <span className="hidden sm:inline">
            {outfit.plannedDate ? outfit.plannedDate.slice(5) : 'Plan'}
          </span>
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

      {showPlanBar && (
        <div className="px-4 sm:px-6 py-3 border-t border-[var(--at-border)] bg-[var(--at-surface-soft)]/45 flex items-center gap-2 overflow-x-auto no-scrollbar">
          <span className="font-archive text-[9px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)] shrink-0">
            Plan For:
          </span>
          {next7Days.map((day) => {
            const active = outfit.plannedDate === day.iso;
            return (
              <button
                key={day.iso}
                type="button"
                onClick={() => {
                  onUpdateOutfit({
                    ...outfit,
                    isSaved: true,
                    plannedDate: active ? undefined : day.iso,
                  });
                  setShowPlanBar(false);
                }}
                className={`shrink-0 min-h-[34px] px-3 rounded-full border text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-[var(--at-accent)] border-[var(--at-accent)] text-[var(--at-accent-ink)]'
                    : 'border-[var(--at-border)] bg-[var(--at-surface)] text-[var(--at-ink-secondary)]'
                }`}
              >
                {day.label}
              </button>
            );
          })}
        </div>
      )}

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
              className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] max-h-[88dvh] overflow-y-auto no-scrollbar"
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

              {!activePersonPhoto ? (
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
                  {/* Your Reference Photo Strip + Multi-Pose Switcher */}
                  <div className="rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)] p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={activePersonPhoto}
                          alt="Your reference"
                          className="w-14 h-16 object-cover rounded-xl border border-[var(--at-border)] shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-archive text-[9px] uppercase tracking-[0.16em] text-[var(--at-accent)]">
                            Your Reference Photo
                          </p>
                          <p className="text-[12px] text-[var(--at-ink-secondary)] leading-snug mt-0.5">
                            Tip: Full-body mirror shot gives the cleanest shoes + purse framing.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setShowTryOnModal(false);
                          onUploadBodyPhotoNeeded?.();
                        }}
                        className="shrink-0 min-h-[36px] px-3 rounded-full border border-[var(--at-border)] bg-[var(--at-surface)] text-[11px] font-medium text-[var(--at-ink)]"
                      >
                        Manage
                      </button>
                    </div>

                    {profile.referencePhotos && profile.referencePhotos.length > 1 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
                        {profile.referencePhotos.map((refP) => {
                          const isCurrent = activePersonPhoto === refP.dataUrl;
                          return (
                            <button
                              key={refP.id}
                              type="button"
                              onClick={() => setSelectedRefPhotoUrl(refP.dataUrl)}
                              className={`shrink-0 min-h-[32px] px-3 rounded-full border text-[11px] font-medium transition-colors ${
                                isCurrent
                                  ? 'bg-[var(--at-accent)] border-[var(--at-accent)] text-[var(--at-accent-ink)]'
                                  : 'border-[var(--at-border)] bg-[var(--at-surface)] text-[var(--at-ink-secondary)]'
                              }`}
                            >
                              {refP.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Tick Pieces to Include in Visual Presentation */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <p className="font-archive text-[10px] uppercase tracking-[0.16em] text-[var(--at-ink-muted)]">
                        Tick Pieces to Preview ({tickedSlots.length}/{allDisplaySlots.length})
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedPieceIds(
                            tickedSlots.length === allDisplaySlots.length
                              ? []
                              : allDisplaySlots.map((s) => s.item.id)
                          )
                        }
                        className="text-[11px] font-medium text-[var(--at-accent)] underline underline-offset-4"
                      >
                        {tickedSlots.length === allDisplaySlots.length ? 'Clear All' : 'Tick All'}
                      </button>
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                      {allDisplaySlots.map(({ label, item }) => {
                        const checked = selectedPieceIds.includes(item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => toggleTryOnPiece(item.id)}
                            className={`relative rounded-2xl border p-2 text-center transition-colors ${
                              checked
                                ? 'border-[var(--at-accent)] bg-[var(--at-accent-soft)]/50'
                                : 'border-[var(--at-border)] bg-[var(--at-bg)]/50 opacity-60'
                            }`}
                          >
                            <span
                              className={`absolute top-1.5 right-1.5 w-4 h-4 rounded-full border flex items-center justify-center ${
                                checked
                                  ? 'bg-[var(--at-accent)] border-[var(--at-accent)] text-[var(--at-accent-ink)]'
                                  : 'border-[var(--at-border-strong)] bg-[var(--at-surface)]'
                              }`}
                            >
                              {checked && <Check className="w-2.5 h-2.5" strokeWidth={2.4} />}
                            </span>
                            <img
                              src={item.thumbnailDataUrl || item.imageDataUrl}
                              alt={item.name}
                              className="h-12 w-full object-contain mb-1"
                            />
                            <span className="block font-archive text-[8px] uppercase tracking-[0.12em] text-[var(--at-ink-muted)]">
                              {label}
                            </span>
                            <span className="block text-[10px] font-medium text-[var(--at-ink)] line-clamp-1">
                              {item.name}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {tryOnLoading && (
                    <div className="rounded-3xl border border-[var(--at-border)] bg-[var(--at-bg)]/90 overflow-hidden">
                      <DotsWaveLoader
                        variant="stage"
                        label={tryOnStatus || 'Developing your virtual try-on...'}
                        sublabel="Free GPU queue takes ~20–40s. You can safely close this popup and keep browsing!"
                      />
                    </div>
                  )}

                  {outfit.tryOnImageUrl && !tryOnLoading && (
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

                      {tickedStyledWith.length > 0 && tryOnSpace !== 'gemini-nano-banana' && (
                        <div className="pt-2 border-t border-[var(--at-border)] text-left">
                          <p className="font-archive text-[9px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)] mb-1.5">
                            Styled With (Shoes, Bag &amp; Jewelry)
                          </p>
                          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                            {tickedStyledWith.map(({ label, item }) => (
                              <div
                                key={item.id}
                                className="shrink-0 w-20 rounded-xl border border-[var(--at-border)] bg-[var(--at-surface)] p-1.5 text-center"
                              >
                                <img
                                  src={item.thumbnailDataUrl || item.imageDataUrl}
                                  alt={item.name}
                                  className="h-10 w-full object-contain mb-1"
                                />
                                <p className="text-[9px] text-[var(--at-ink)] line-clamp-1">
                                  {item.name}
                                </p>
                                <p className="font-archive text-[8px] text-[var(--at-ink-muted)] uppercase">
                                  {label}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {tickedStyledWith.length > 0 && tryOnSpace !== 'gemini-nano-banana' && (
                    <p className="text-[11px] text-[var(--at-ink-muted)] leading-relaxed">
                      Free VTON puts clothes onto your photo and pairs your ticked shoes, bags
                      &amp; jewelry below. Switch engine to <strong>Nano Banana</strong> to
                      render accessories directly onto the photo.
                    </p>
                  )}

                  <div className="flex flex-col gap-2">
                    <label className="font-archive text-[10px] uppercase tracking-[0.16em] text-[var(--at-ink-muted)]">
                      Free Try-On Engine (Hugging Face Space)
                    </label>
                    <select
                      value={tryOnSpace}
                      onChange={(e) => setTryOnSpace(e.target.value)}
                      className="min-h-[44px] rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)] px-3.5 text-[16px] sm:text-[13px] text-[var(--at-ink)]"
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

                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      disabled={tryOnLoading}
                      onClick={handleRunVirtualTryOn}
                      className="flex-1 min-h-[48px] rounded-2xl bg-[var(--at-accent)] hover:bg-[var(--at-accent-hover)] text-[var(--at-accent-ink)] text-[14px] font-medium flex items-center justify-center gap-2 disabled:opacity-60"
                    >
                      {tryOnLoading ? (
                        <>
                          <DotsWaveLoader variant="compact" />
                          <span>{tryOnStatus || 'Developing Preview...'}</span>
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

                    {tryOnLoading && (
                      <button
                        type="button"
                        onClick={() => setShowTryOnModal(false)}
                        className="min-h-[48px] px-4 rounded-2xl border border-[var(--at-accent)]/50 bg-[var(--at-accent-soft)]/70 text-[12px] font-medium text-[var(--at-ink)] flex items-center justify-center gap-1.5"
                      >
                        <span>Browse in Background</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleCopyFlowPrompt}
                      className="min-h-[48px] px-4 rounded-2xl border border-[var(--at-border)] bg-[var(--at-surface-soft)]/70 hover:border-[var(--at-accent)] text-[12px] font-medium text-[var(--at-ink)] flex items-center justify-center gap-1.5"
                    >
                      <span>{promptCopied ? 'Copied!' : 'Copy Flow Prompt'}</span>
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Freeform Canvas Modal */}
      <AnimatePresence>
        {showCanvasModal && (
          <LookCanvasModal
            outfit={outfit}
            itemsById={itemsById}
            onSaveLayout={(canvasLayout) =>
              onUpdateOutfit({ ...outfit, isSaved: true, canvasLayout })
            }
            onClose={() => setShowCanvasModal(false)}
          />
        )}
      </AnimatePresence>

      {/* Inline Swap One Piece Modal */}
      <AnimatePresence>
        {swapTarget && (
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
              className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] max-h-[82dvh] overflow-y-auto no-scrollbar space-y-3"
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-archive text-[10px] tracking-[0.18em] uppercase text-[var(--at-accent)]">
                    Quick Swap
                  </p>
                  <h4 className="font-editorial text-2xl font-medium text-[var(--at-ink)]">
                    Swap {swapTarget.label}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setSwapTarget(null)}
                  className="min-h-[44px] min-w-[44px] rounded-full border border-[var(--at-border)] flex items-center justify-center text-[var(--at-ink-secondary)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {swapAlternatives.length === 0 ? (
                <p className="text-[13px] text-[var(--at-ink-secondary)] py-4 text-center">
                  No other pieces in this category yet. Add another piece in Closet to swap!
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  {swapAlternatives.map((alt) => (
                    <button
                      key={alt.id}
                      type="button"
                      onClick={() => handleSwapPiece(alt)}
                      className="rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)]/70 hover:border-[var(--at-accent)] p-3 text-center space-y-1.5 transition-colors"
                    >
                      <img
                        src={alt.thumbnailDataUrl || alt.imageDataUrl}
                        alt={alt.name}
                        className="h-24 w-full object-contain"
                      />
                      <p className="text-[12px] font-medium text-[var(--at-ink)] line-clamp-1">
                        {alt.name}
                      </p>
                      {alt.inLaundry && (
                        <span className="inline-block font-archive text-[9px] uppercase px-2 py-0.5 rounded-full bg-[var(--at-accent-soft)] text-[var(--at-accent)]">
                          In Laundry
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.article>
  );
}
