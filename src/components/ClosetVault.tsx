'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Camera,
  Droplets,
  Heart,
  Images,
  LayoutGrid,
  Link2,
  Loader2,
  Palette,
  Plus,
  Scissors,
  Search,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useBackgroundJobs } from '@/components/BackgroundJobsProvider';
import { BatchImportModal } from '@/components/BatchImportModal';
import { CATEGORY_LABELS, sortItemsByColorSpectrum } from '@/lib/fashion-brain';
import {
  cropToNormalizedBox,
  downscaleDataUrl,
  processUploadedImage,
  removeBackgroundSafely,
} from '@/lib/image-utils';
import type {
  AtelierProfile,
  ClothingCategory,
  FormalityLevel,
  MetalTone,
  WardrobeItem,
} from '@/types/atelier';

interface ClosetVaultProps {
  profile: AtelierProfile;
  items: WardrobeItem[];
  openReviewSignal?: number;
  onRequestOpenCloset?: () => void;
  onSaveItem: (item: WardrobeItem) => void;
  onSaveItemsBatch: (items: WardrobeItem[]) => Promise<void>;
  onDeleteItem: (id: string) => void;
  onClearSamples: () => void;
  onStyleAroundItem: (itemId: string) => void;
}

interface PendingDraftSnapshot {
  image: string;
  thumb: string;
  hex: string;
  name: string;
  category: ClothingCategory;
  subCategory: string;
  colors: string;
  fabric: string;
  metal: MetalTone;
  formality: FormalityLevel;
  warmth: 1 | 2 | 3 | 4 | 5;
  fitNotes: string;
  bagCapacity: 'mini' | 'everyday' | 'laptop' | '';
  walkable: boolean;
  statusMessage: string | null;
}

let cachedScanDraft: PendingDraftSnapshot | null = null;

const CATEGORIES: Array<'all' | ClothingCategory> = [
  'all',
  'tops',
  'bottoms',
  'dresses',
  'outerwear',
  'shoes',
  'bags',
  'jewelry',
  'accessories',
];

export function ClosetVault({
  profile,
  items,
  openReviewSignal = 0,
  onRequestOpenCloset,
  onSaveItem,
  onSaveItemsBatch,
  onDeleteItem,
  onClearSamples,
  onStyleAroundItem,
}: ClosetVaultProps) {
  const [activeCategory, setActiveCategory] = useState<'all' | ClothingCategory>('all');
  const [search, setSearch] = useState('');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [onlyLaundry, setOnlyLaundry] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'spectrum'>('grid');

  const [showAddModal, setShowAddModal] = useState(false);
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [editingItem, setEditingItem] = useState<WardrobeItem | null>(null);
  const [quickUrl, setQuickUrl] = useState('');
  const [urlImportBusy, setUrlImportBusy] = useState(false);

  // Add/Edit form states
  const [draftImage, setDraftImage] = useState('');
  const [draftThumb, setDraftThumb] = useState('');
  const [draftHex, setDraftHex] = useState('#D6C4B8');
  const [draftName, setDraftName] = useState('');
  const [draftCategory, setDraftCategory] = useState<ClothingCategory>('tops');
  const [draftSubCategory, setDraftSubCategory] = useState('Blouse');
  const [draftColors, setDraftColors] = useState('Cream');
  const [draftFabric, setDraftFabric] = useState('Cotton');
  const [draftMetal, setDraftMetal] = useState<MetalTone>('none');
  const [draftFormality, setDraftFormality] = useState<FormalityLevel>('smart-casual');
  const [draftWarmth, setDraftWarmth] = useState<1 | 2 | 3 | 4 | 5>(2);
  const [draftFitNotes, setDraftFitNotes] = useState('');
  const [draftInLaundry, setDraftInLaundry] = useState(false);
  const [draftPrice, setDraftPrice] = useState('');
  const [draftBagCapacity, setDraftBagCapacity] = useState<'mini' | 'everyday' | 'laptop' | ''>('');
  const [draftWalkable, setDraftWalkable] = useState<boolean>(true);
  const [cutoutBusy, setCutoutBusy] = useState<string | null>(null);
  const [flatLayBusy, setFlatLayBusy] = useState(false);
  const [tagBusy, setTagBusy] = useState(false);
  const [originalUploadUrl, setOriginalUploadUrl] = useState('');
  const [autoMagic, setAutoMagic] = useState(true);
  const [scanStage, setScanStage] = useState<{
    vision: 'idle' | 'running' | 'done' | 'fallback';
    cutout: 'idle' | 'running' | 'done' | 'skipped';
  }>({ vision: 'idle', cutout: 'idle' });
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const { startJob, finishJob, failJob } = useBackgroundJobs();

  // Keep modal + draft working even if user switches tabs and clicks "Review" on the toast
  useEffect(() => {
    if (openReviewSignal <= 0) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      if (cachedScanDraft) {
        const d = cachedScanDraft;
        setDraftImage(d.image);
        setDraftThumb(d.thumb);
        setDraftHex(d.hex);
        setDraftName(d.name);
        setDraftCategory(d.category);
        setDraftSubCategory(d.subCategory);
        setDraftColors(d.colors);
        setDraftFabric(d.fabric);
        setDraftMetal(d.metal);
        setDraftFormality(d.formality);
        setDraftWarmth(d.warmth);
        setDraftFitNotes(d.fitNotes);
        setDraftBagCapacity(d.bagCapacity);
        setDraftWalkable(d.walkable);
        setStatusMessage(d.statusMessage);
      }
      setEditingItem(null);
      setShowAddModal(true);
    });
    return () => {
      active = false;
    };
  }, [openReviewSignal]);

  const hasSamples = useMemo(() => items.some((i) => i.isSample), [items]);

  const filteredItems = useMemo(() => {
    const base = items.filter((item) => {
      if (activeCategory !== 'all' && item.category !== activeCategory) return false;
      if (onlyFavorites && !item.favorite) return false;
      if (onlyLaundry && !item.inLaundry) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${item.name} ${item.subCategory} ${item.fabric} ${item.colors.join(' ')} ${item.archiveCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return viewMode === 'spectrum' ? sortItemsByColorSpectrum(base) : base;
  }, [items, activeCategory, onlyFavorites, onlyLaundry, search, viewMode]);

  function openNewModal() {
    setEditingItem(null);
    setDraftImage('');
    setDraftThumb('');
    setDraftHex('#C9A89C');
    setDraftName('');
    setDraftCategory(activeCategory === 'all' ? 'tops' : activeCategory);
    setDraftSubCategory('Blouse');
    setDraftColors('Warm Cream');
    setDraftFabric('Cotton');
    setDraftMetal('none');
    setDraftFormality('smart-casual');
    setDraftWarmth(2);
    setDraftFitNotes('');
    setDraftInLaundry(false);
    setDraftPrice('');
    setDraftBagCapacity('');
    setDraftWalkable(true);
    setScanStage({ vision: 'idle', cutout: 'idle' });
    setStatusMessage(null);
    setShowAddModal(true);
  }

  function openEditModal(item: WardrobeItem) {
    setEditingItem(item);
    setDraftImage(item.imageDataUrl);
    setDraftThumb(item.thumbnailDataUrl);
    setDraftHex(item.primaryHex);
    setDraftName(item.name);
    setDraftCategory(item.category);
    setDraftSubCategory(item.subCategory);
    setDraftColors(item.colors.join(', '));
    setDraftFabric(item.fabric);
    setDraftMetal(item.metalTone);
    setDraftFormality(item.formality);
    setDraftWarmth(item.warmth);
    setDraftFitNotes(item.fitNotes);
    setDraftInLaundry(Boolean(item.inLaundry));
    setDraftPrice(item.price !== undefined ? String(item.price) : '');
    setDraftBagCapacity(item.bagCapacity ?? '');
    setDraftWalkable(item.walkable ?? true);
    setScanStage({ vision: 'idle', cutout: 'idle' });
    setStatusMessage(null);
    setShowAddModal(true);
  }

  function applyVisionTags(t: Record<string, unknown>) {
    if (t.name) setDraftName(String(t.name));
    if (t.category) setDraftCategory(t.category as ClothingCategory);
    if (t.subCategory) setDraftSubCategory(String(t.subCategory));
    if (Array.isArray(t.colors) && t.colors.length) setDraftColors(t.colors.join(', '));
    if (t.primaryHex) setDraftHex(String(t.primaryHex));
    if (t.fabric) setDraftFabric(String(t.fabric));
    if (t.metalTone) setDraftMetal(t.metalTone as MetalTone);
    if (t.formality) setDraftFormality(t.formality as FormalityLevel);
    if (t.warmth) setDraftWarmth(Math.min(5, Math.max(1, Number(t.warmth))) as 1 | 2 | 3 | 4 | 5);
    if (t.fitNotes) setDraftFitNotes(String(t.fitNotes));
    if (
      t.bagCapacity === 'mini' ||
      t.bagCapacity === 'everyday' ||
      t.bagCapacity === 'laptop'
    ) {
      setDraftBagCapacity(t.bagCapacity);
    }
    if (typeof t.walkable === 'boolean') setDraftWalkable(t.walkable);
  }

  async function runAutoTagForImage(imageForScan: string): Promise<{
    status: 'done' | 'fallback';
    tags?: Record<string, unknown>;
  }> {
    try {
      setTagBusy(true);
      const scanInput = await downscaleDataUrl(imageForScan, 768);
      const res = await fetch('/api/tag-item', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: scanInput,
          apiKeyOverride: profile.geminiApiKeyOverride,
        }),
      });
      const data = await res.json();
      if (data.fallback || !data.tags) {
        return { status: 'fallback' };
      }
      const tags = data.tags as Record<string, unknown>;
      applyVisionTags(tags);
      return { status: 'done', tags };
    } catch {
      return { status: 'fallback' };
    } finally {
      setTagBusy(false);
    }
  }

  async function runCutoutForImage(
    sourceUrl: string
  ): Promise<{ status: 'done' | 'skipped'; cutoutDataUrl?: string; thumbDataUrl?: string; dominantHex?: string }> {
    try {
      setCutoutBusy('Removing background...');
      const res = await removeBackgroundSafely(sourceUrl, (msg) => setCutoutBusy(msg));
      setDraftImage(res.cutoutDataUrl);
      setDraftThumb(res.thumbDataUrl);
      if (res.dominantHex && res.dominantHex !== '#CBB8AC') {
        setDraftHex((prev) => (prev === '#C9A89C' ? res.dominantHex : prev));
      }
      return { status: 'done', ...res };
    } catch {
      return { status: 'skipped' };
    } finally {
      setCutoutBusy(null);
    }
  }

  async function handleGenerateFlatLay() {
    const source = originalUploadUrl || draftImage;
    if (!source) return;
    const jobId = 'closet_flatlay';
    try {
      setFlatLayBusy(true);
      setStatusMessage('Creating clean flat-lay product shot...');
      startJob({
        id: jobId,
        label: 'Generating flat-lay garment shot',
        sublabel: 'Extracting clothes laying flat (no person)',
        actionLabel: 'Review',
        onAction: () => onRequestOpenCloset?.(),
      });
      const res = await fetch('/api/flatlay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: await downscaleDataUrl(source, 900),
          garmentName: draftName || draftSubCategory || 'garment',
          apiKeyOverride: profile.geminiApiKeyOverride,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.imageDataUrl) {
        const msg = data.error || 'Flat-Lay Studio unavailable right now.';
        setStatusMessage(msg);
        failJob(jobId, msg);
        return;
      }
      // Cleanly remove white backdrop & center the flat-lay garment
      const cutout = await runCutoutForImage(data.imageDataUrl);
      if (cutout.status !== 'done') {
        const full = await downscaleDataUrl(data.imageDataUrl, 960);
        const thumb = await downscaleDataUrl(data.imageDataUrl, 360);
        setDraftImage(full);
        setDraftThumb(thumb);
      }
      const doneMsg = 'Flat-lay studio shot ready — laying flat with no person!';
      setStatusMessage(doneMsg);
      finishJob(jobId, {
        label: 'Flat-lay ready',
        sublabel: 'Tap Review to save to closet',
        actionLabel: 'Review',
        onAction: () => onRequestOpenCloset?.(),
      });
    } catch {
      setStatusMessage('Flat-Lay Studio unavailable right now.');
      failJob(jobId, 'Could not generate flat-lay');
    } finally {
      setFlatLayBusy(false);
    }
  }

  async function handleFileSelect(
    e: React.ChangeEvent<HTMLInputElement>,
    openModalFirst = false
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    if (openModalFirst) {
      setEditingItem(null);
      setDraftName('');
      setDraftColors('Warm Cream');
      setDraftFitNotes('');
      setDraftInLaundry(false);
      setDraftPrice('');
      setDraftBagCapacity('');
      setDraftWalkable(true);
      setShowAddModal(true);
    }

    try {
      setStatusMessage('Optimizing & scanning garment...');
      const processed = await processUploadedImage(file, 1024);
      setOriginalUploadUrl(processed.fullDataUrl);
      setDraftImage(processed.fullDataUrl);
      setDraftThumb(processed.thumbDataUrl);
      setDraftHex(processed.dominantHex);

      if (!autoMagic) {
        setScanStage({ vision: 'idle', cutout: 'idle' });
        setStatusMessage('Photo ready. Tap Auto-Tag or Remove Background below.');
        return;
      }

      setScanStage({ vision: 'running', cutout: 'running' });
      setStatusMessage('Scanning garment & auto-cropping out background...');
      const scanJobId = 'closet_snap_scan';
      startJob({
        id: scanJobId,
        label: 'Scanning & cutting out garment',
        sublabel: 'You can keep browsing — tap Review when ready',
        actionLabel: 'Open',
        onAction: () => onRequestOpenCloset?.(),
      });

      // Step 1: Run fast Gemini Vision first to detect garmentBox + hasPerson
      const visionOut = await runAutoTagForImage(processed.fullDataUrl);
      setScanStage((prev) => ({ ...prev, vision: visionOut.status }));

      let cutoutSource = processed.fullDataUrl;
      let autoCroppedPerson = false;
      const t = visionOut.tags;
      if (
        t &&
        t.hasPerson === true &&
        Array.isArray(t.garmentBox) &&
        t.garmentBox.length === 4 &&
        t.garmentBox.every((n) => typeof n === 'number')
      ) {
        setStatusMessage('Person detected — cropping to just the garment...');
        cutoutSource = await cropToNormalizedBox(
          processed.fullDataUrl,
          t.garmentBox as [number, number, number, number],
          0.04
        );
        autoCroppedPerson = true;
      }

      // Step 2: Run background removal + speck-filtered tight centering
      const cutoutOut = await runCutoutForImage(cutoutSource);
      setScanStage((prev) => ({ ...prev, cutout: cutoutOut.status }));

      const finalImage = cutoutOut.cutoutDataUrl ?? cutoutSource;
      const finalThumb = cutoutOut.thumbDataUrl ?? processed.thumbDataUrl;
      const finalHex =
        (typeof t?.primaryHex === 'string' && t.primaryHex) ||
        cutoutOut.dominantHex ||
        processed.dominantHex;

      let finalMsg = 'Photo ready. Fill in quick details below or retry Auto-Tag.';
      if (visionOut.status === 'done' && cutoutOut.status === 'done') {
        finalMsg = autoCroppedPerson
          ? 'Garment cropped, background removed & centered! Tap Flat-Lay Studio for a full laying-flat shot.'
          : 'All set — scanned, background removed, centered & formatted. Ready to save!';
      } else if (visionOut.status === 'done') {
        finalMsg = 'Details scanned! Cutout paused on this device (you can retry or save as-is).';
      } else if (cutoutOut.status === 'done') {
        finalMsg = 'Clean studio cutout ready! Add a name and save.';
      }
      setStatusMessage(finalMsg);

      // Persist snapshot so clicking "Review" from ANY tab opens the modal with data intact
      cachedScanDraft = {
        image: finalImage,
        thumb: finalThumb,
        hex: finalHex,
        name: typeof t?.name === 'string' ? t.name : '',
        category: (t?.category as ClothingCategory) || 'tops',
        subCategory: typeof t?.subCategory === 'string' ? t.subCategory : 'Top',
        colors:
          Array.isArray(t?.colors) && t.colors.length
            ? (t.colors as string[]).join(', ')
            : 'Warm Cream',
        fabric: typeof t?.fabric === 'string' ? t.fabric : 'Cotton',
        metal: (t?.metalTone as MetalTone) || 'none',
        formality: (t?.formality as FormalityLevel) || 'smart-casual',
        warmth: t?.warmth
          ? (Math.min(5, Math.max(1, Number(t.warmth))) as 1 | 2 | 3 | 4 | 5)
          : 2,
        fitNotes: typeof t?.fitNotes === 'string' ? t.fitNotes : '',
        bagCapacity:
          t?.bagCapacity === 'mini' ||
          t?.bagCapacity === 'everyday' ||
          t?.bagCapacity === 'laptop'
            ? t.bagCapacity
            : '',
        walkable: typeof t?.walkable === 'boolean' ? t.walkable : true,
        statusMessage: finalMsg,
      };

      if (visionOut.status === 'done' || cutoutOut.status === 'done') {
        finishJob(scanJobId, {
          label: typeof t?.name === 'string' ? `Ready · ${t.name}` : 'Garment ready to save',
          sublabel: autoCroppedPerson
            ? 'Cropped to garment & BG removed'
            : 'Scanned & studio centered',
          actionLabel: 'Review',
          onAction: () => onRequestOpenCloset?.(),
        });
      } else {
        failJob(scanJobId, 'Manual details needed');
      }
    } catch {
      setScanStage({ vision: 'idle', cutout: 'idle' });
      setStatusMessage('Could not read this image format. Try JPEG or PNG.');
    }
  }

  async function handleRemoveBackground() {
    if (!draftImage) return;
    setScanStage((prev) => ({ ...prev, cutout: 'running' }));
    const result = await runCutoutForImage(draftImage);
    setScanStage((prev) => ({ ...prev, cutout: result.status }));
    setStatusMessage(
      result.status === 'done'
        ? 'Clean centered studio cutout ready.'
        : 'In-browser cutout paused on this device. Tip: In iPhone Photos, long-press the item -> Copy -> upload PNG!'
    );
  }

  async function handleAutoTag() {
    if (!draftImage) return;
    setScanStage((prev) => ({ ...prev, vision: 'running' }));
    setStatusMessage(`${profile.stylistName} is inspecting texture & silhouette...`);
    const result = await runAutoTagForImage(draftImage);
    setScanStage((prev) => ({ ...prev, vision: result.status }));
    setStatusMessage(
      result.status === 'done'
        ? `${profile.stylistName} tagged this piece automatically.`
        : 'Auto-tag unavailable offline or no key set; fill in quick details below.'
    );
  }

  function handleSaveForm(e: React.FormEvent) {
    e.preventDefault();
    if (!draftImage || !draftName.trim()) return;

    const nextNumber = items.length + 1;
    const item: WardrobeItem = {
      id: editingItem?.id ?? `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: draftName.trim(),
      category: draftCategory,
      subCategory: draftSubCategory.trim() || CATEGORY_LABELS[draftCategory],
      colors: draftColors
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
      primaryHex: draftHex,
      fabric: draftFabric.trim() || 'Cotton',
      metalTone: draftMetal,
      formality: draftFormality,
      seasons: editingItem?.seasons ?? ['all-season'],
      warmth: draftWarmth,
      fitNotes: draftFitNotes.trim(),
      imageDataUrl: draftImage,
      thumbnailDataUrl: draftThumb || draftImage,
      wearCount: editingItem?.wearCount ?? 0,
      lastWornAt: editingItem?.lastWornAt,
      favorite: editingItem?.favorite ?? false,
      inLaundry: draftInLaundry,
      price:
        draftPrice.trim() && !Number.isNaN(Number(draftPrice))
          ? Math.max(0, Number(draftPrice))
          : undefined,
      bagCapacity: draftCategory === 'bags' && draftBagCapacity ? draftBagCapacity : undefined,
      walkable: draftCategory === 'shoes' ? draftWalkable : undefined,
      isSample: false,
      archiveCode:
        editingItem?.archiveCode ?? `MK-${String(nextNumber).padStart(3, '0')}`,
      createdAt: editingItem?.createdAt ?? new Date().toISOString(),
    };

    onSaveItem(item);
    cachedScanDraft = null;
    setOriginalUploadUrl('');
    setShowAddModal(false);
  }

  return (
    <div className="space-y-4">
      {/* Header + Upload CTA */}
      <div className="rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-5 flex items-center justify-between gap-3">
        <div>
          <p className="font-archive text-[10px] tracking-[0.18em] uppercase text-[var(--at-accent)]">
            Wardrobe &amp; Jewelry Vault
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl font-medium text-[var(--at-ink)]">
            {items.length} Archived Pieces
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => handleFileSelect(e, true)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            title="Snap garment photo — auto-scan, remove BG & format"
            className="min-h-[46px] px-3.5 rounded-2xl border border-[var(--at-accent)]/50 bg-[var(--at-accent-soft)]/70 hover:border-[var(--at-accent)] text-[var(--at-ink)] text-[12px] font-medium flex items-center gap-1.5 transition-colors"
          >
            <Camera className="w-4 h-4 text-[var(--at-accent)]" strokeWidth={1.6} />
            <span className="hidden sm:inline">Snap &amp; Scan</span>
          </button>

          <button
            type="button"
            onClick={() => setShowBatchModal(true)}
            className="min-h-[46px] px-3.5 rounded-2xl border border-[var(--at-border)] bg-[var(--at-surface-soft)]/70 hover:border-[var(--at-accent)] text-[var(--at-ink)] text-[12px] font-medium flex items-center gap-1.5 transition-colors"
          >
            <Images className="w-4 h-4 text-[var(--at-accent)]" strokeWidth={1.6} />
            <span>Bulk / URLs</span>
          </button>

          <button
            type="button"
            onClick={openNewModal}
            className="min-h-[46px] px-4 rounded-2xl bg-[var(--at-accent)] hover:bg-[var(--at-accent-hover)] text-[var(--at-accent-ink)] text-[13px] font-medium flex items-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4" strokeWidth={1.6} />
            <span>Add Piece</span>
          </button>
        </div>
      </div>

      {/* Optional Sample Notice */}
      {hasSamples && (
        <div className="rounded-2xl border border-[var(--at-border)] bg-[var(--at-surface-soft)]/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[12px] text-[var(--at-ink-secondary)]">
            Starter illustrated pieces are loaded so you can try everything right away.
          </p>
          <button
            type="button"
            onClick={onClearSamples}
            className="text-[12px] font-medium underline underline-offset-4 text-[var(--at-accent)]"
          >
            Clear starter pieces
          </button>
        </div>
      )}

      {/* Search + Favorites */}
      <div className="flex items-center gap-2">
        <div className="flex-1 relative">
          <Search
            className="w-4 h-4 text-[var(--at-ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
            strokeWidth={1.5}
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search linen, pearls, loafers, roseclay..."
            className="w-full min-h-[44px] rounded-2xl border border-[var(--at-border)] bg-[var(--at-surface)] pl-10 pr-4 text-[13px] text-[var(--at-ink)] placeholder:text-[var(--at-ink-muted)] focus:outline-none focus:border-[var(--at-accent)]"
          />
        </div>
        <button
          type="button"
          onClick={() => setOnlyFavorites((v) => !v)}
          aria-label="Filter favorites"
          title="Favorites"
          className={`min-h-[44px] min-w-[44px] px-3 rounded-2xl border flex items-center justify-center gap-1.5 text-[13px] transition-colors ${
            onlyFavorites
              ? 'bg-[var(--at-accent)] border-[var(--at-accent)] text-[var(--at-accent-ink)]'
              : 'border-[var(--at-border)] bg-[var(--at-surface)] text-[var(--at-ink-secondary)]'
          }`}
        >
          <Heart className="w-4 h-4" strokeWidth={1.5} fill={onlyFavorites ? 'currentColor' : 'none'} />
        </button>

        <button
          type="button"
          onClick={() => setOnlyLaundry((v) => !v)}
          aria-label="Filter in laundry"
          title="In Laundry"
          className={`min-h-[44px] min-w-[44px] px-3 rounded-2xl border flex items-center justify-center gap-1.5 text-[13px] transition-colors ${
            onlyLaundry
              ? 'bg-[var(--at-accent)] border-[var(--at-accent)] text-[var(--at-accent-ink)]'
              : 'border-[var(--at-border)] bg-[var(--at-surface)] text-[var(--at-ink-secondary)]'
          }`}
        >
          <Droplets className="w-4 h-4" strokeWidth={1.5} />
        </button>

        <button
          type="button"
          onClick={() => setViewMode((v) => (v === 'grid' ? 'spectrum' : 'grid'))}
          aria-label="Toggle Color Spectrum view"
          title={viewMode === 'spectrum' ? 'Grid View' : 'Color Spectrum View'}
          className={`min-h-[44px] min-w-[44px] px-3 rounded-2xl border flex items-center justify-center gap-1.5 text-[12px] font-medium transition-colors ${
            viewMode === 'spectrum'
              ? 'bg-[var(--at-ink)] border-[var(--at-ink)] text-[var(--at-surface)]'
              : 'border-[var(--at-border)] bg-[var(--at-surface)] text-[var(--at-ink-secondary)]'
          }`}
        >
          {viewMode === 'spectrum' ? (
            <LayoutGrid className="w-4 h-4" strokeWidth={1.5} />
          ) : (
            <Palette className="w-4 h-4" strokeWidth={1.5} />
          )}
        </button>
      </div>

      {/* Color Spectrum Strip when Spectrum View is Active */}
      {viewMode === 'spectrum' && filteredItems.length > 0 && (
        <div className="rounded-2xl border border-[var(--at-border)] bg-[var(--at-surface)] p-3.5 space-y-2">
          <p className="font-archive text-[9px] uppercase tracking-[0.16em] text-[var(--at-ink-muted)]">
            Wardrobe Color Spectrum ({filteredItems.length} pieces sorted by tone &amp; hue)
          </p>
          <div className="flex h-5 rounded-full overflow-hidden border border-[var(--at-border)]">
            {filteredItems.map((i) => (
              <div
                key={i.id}
                style={{ backgroundColor: i.primaryHex }}
                title={`${i.name} (${i.colors.join(', ')})`}
                className="flex-1 min-w-[4px]"
              />
            ))}
          </div>
        </div>
      )}

      {/* Category Filter Strip */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {CATEGORIES.map((cat) => {
          const active = activeCategory === cat;
          const label = cat === 'all' ? 'All' : CATEGORY_LABELS[cat];
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`shrink-0 min-h-[40px] px-4 rounded-full border text-[12px] font-medium transition-colors ${
                active
                  ? 'bg-[var(--at-ink)] border-[var(--at-ink)] text-[var(--at-surface)]'
                  : 'border-[var(--at-border)] bg-[var(--at-surface)] text-[var(--at-ink-secondary)] hover:border-[var(--at-border-strong)]'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Editorial Grid */}
      {filteredItems.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[var(--at-border-strong)] bg-[var(--at-surface)] p-8 text-center">
          <p className="font-editorial text-2xl text-[var(--at-ink)] mb-1">
            Nothing here yet
          </p>
          <p className="text-[13px] text-[var(--at-ink-secondary)] mb-4">
            Photograph a piece from your closet, jewelry box, or shoe rack to archive it.
          </p>
          <button
            type="button"
            onClick={openNewModal}
            className="min-h-[44px] px-5 rounded-2xl bg-[var(--at-accent)] text-[var(--at-accent-ink)] text-[13px] font-medium"
          >
            Upload Your First Piece
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {filteredItems.map((item) => (
            <div
              key={item.id}
              onClick={() => openEditModal(item)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') openEditModal(item);
              }}
              className="group rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] hover:border-[var(--at-accent)] p-3.5 flex flex-col justify-between transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-1 mb-2">
                <span className="font-archive text-[9px] tracking-[0.14em] uppercase text-[var(--at-ink-muted)]">
                  {item.archiveCode}
                </span>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    aria-label="Toggle laundry"
                    title={item.inLaundry ? 'Mark Clean' : 'Mark In Laundry'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSaveItem({ ...item, inLaundry: !item.inLaundry });
                    }}
                    className={`p-1.5 rounded-full transition-colors ${
                      item.inLaundry
                        ? 'text-[var(--at-accent)] bg-[var(--at-accent-soft)]'
                        : 'text-[var(--at-ink-muted)] hover:text-[var(--at-ink)]'
                    }`}
                  >
                    <Droplets className="w-3.5 h-3.5" strokeWidth={1.6} />
                  </button>
                  <button
                    type="button"
                    aria-label="Toggle favorite"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSaveItem({ ...item, favorite: !item.favorite });
                    }}
                    className="p-1.5 -mr-1.5 text-[var(--at-accent)]"
                  >
                    <Heart
                      className="w-3.5 h-3.5"
                      strokeWidth={1.6}
                      fill={item.favorite ? 'currentColor' : 'none'}
                    />
                  </button>
                </div>
              </div>

              <div className="relative h-32 sm:h-36 flex items-center justify-center rounded-2xl bg-[var(--at-bg)]/70 p-2 mb-2.5">
                <img
                  src={item.thumbnailDataUrl || item.imageDataUrl}
                  alt={item.name}
                  loading="lazy"
                  decoding="async"
                  className={`max-h-28 w-auto object-contain transition-opacity ${
                    item.inLaundry ? 'opacity-45' : ''
                  }`}
                />
                {item.inLaundry && (
                  <span className="absolute bottom-1.5 left-1.5 font-archive text-[8px] uppercase tracking-[0.12em] px-2 py-0.5 rounded-full bg-[var(--at-surface)] border border-[var(--at-border)] text-[var(--at-accent)]">
                    In Laundry
                  </span>
                )}
              </div>

              <div>
                <p className="text-[13px] font-medium text-[var(--at-ink)] line-clamp-1">
                  {item.name}
                </p>
                <div className="flex items-center justify-between gap-2 mt-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onStyleAroundItem(item.id);
                    }}
                    className="text-[11px] font-medium text-[var(--at-accent)] hover:underline underline-offset-2 flex items-center gap-1"
                  >
                    <Wand2 className="w-3 h-3" />
                    <span>Style Around</span>
                  </button>
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-[var(--at-border-strong)] shrink-0"
                    style={{ backgroundColor: item.primaryHex }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Item Drawer Modal */}
      <AnimatePresence>
        {showAddModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-5 backdrop-blur-xs"
          >
            <motion.form
              onSubmit={handleSaveForm}
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] max-h-[88dvh] overflow-y-auto no-scrollbar space-y-4"
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-archive text-[10px] tracking-[0.18em] uppercase text-[var(--at-accent)]">
                    {editingItem ? `Edit ${editingItem.archiveCode}` : 'New Archive Entry'}
                  </p>
                  <h3 className="font-editorial text-2xl font-medium text-[var(--at-ink)]">
                    {editingItem ? 'Refine Piece' : 'Add to Closet'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="min-h-[44px] min-w-[44px] rounded-full border border-[var(--at-border)] flex items-center justify-center text-[var(--at-ink-secondary)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Photo Area */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => handleFileSelect(e, false)}
                className="hidden"
              />

              {!draftImage ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="h-36 rounded-2xl border border-dashed border-[var(--at-accent)]/60 bg-[var(--at-accent-soft)]/35 flex flex-col items-center justify-center gap-1.5 text-[var(--at-ink)] hover:border-[var(--at-accent)] transition-colors px-3 text-center"
                    >
                      <Camera className="w-6 h-6 text-[var(--at-accent)]" strokeWidth={1.5} />
                      <span className="text-[13px] font-medium leading-tight">
                        Snap Photo
                      </span>
                      <span className="text-[10px] text-[var(--at-ink-muted)] leading-tight">
                        Rear camera · auto-scan &amp; cutout
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-36 rounded-2xl border border-dashed border-[var(--at-border-strong)] bg-[var(--at-bg)]/80 flex flex-col items-center justify-center gap-1.5 text-[var(--at-ink-secondary)] hover:border-[var(--at-accent)] transition-colors px-3 text-center"
                    >
                      <Images className="w-6 h-6 text-[var(--at-accent)]" strokeWidth={1.5} />
                      <span className="text-[13px] font-medium text-[var(--at-ink)] leading-tight">
                        Choose Photo
                      </span>
                      <span className="text-[10px] text-[var(--at-ink-muted)] leading-tight">
                        Library or iOS cutout PNG
                      </span>
                    </button>
                  </div>

                  <label className="flex items-center justify-between gap-2 rounded-xl border border-[var(--at-border)] bg-[var(--at-surface-soft)]/50 px-3 py-2 text-[11px] text-[var(--at-ink-secondary)] cursor-pointer">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[var(--at-accent)]" />
                      <span>Auto-scan details, remove background &amp; center frame</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={autoMagic}
                      onChange={(e) => setAutoMagic(e.target.checked)}
                      className="accent-[var(--at-accent)] h-4 w-4"
                    />
                  </label>

                  <div className="flex items-center gap-2">
                    <div className="flex-1 relative">
                      <Link2 className="w-3.5 h-3.5 text-[var(--at-ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="url"
                        value={quickUrl}
                        onChange={(e) => setQuickUrl(e.target.value)}
                        placeholder="Or paste product / image URL..."
                        className="w-full min-h-[42px] rounded-xl border border-[var(--at-border)] bg-[var(--at-bg)] pl-9 pr-3 text-[12px] text-[var(--at-ink)]"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={urlImportBusy || !quickUrl.trim()}
                      onClick={async () => {
                        try {
                          setUrlImportBusy(true);
                          setStatusMessage('Fetching product photo & details...');
                          const res = await fetch('/api/import-url', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              url: quickUrl.trim(),
                              apiKeyOverride: profile.geminiApiKeyOverride,
                            }),
                          });
                          const data = await res.json();
                          if (!res.ok || !data.imageDataUrl) {
                            setStatusMessage(data.error || 'Could not import URL.');
                            return;
                          }
                          const full = await downscaleDataUrl(data.imageDataUrl, 1024);
                          const thumb = await downscaleDataUrl(data.imageDataUrl, 360);
                          setDraftImage(full);
                          setDraftThumb(thumb);
                          const t = data.tags ?? {};
                          if (t.name) setDraftName(String(t.name));
                          if (t.category) setDraftCategory(t.category);
                          if (t.subCategory) setDraftSubCategory(String(t.subCategory));
                          if (Array.isArray(t.colors) && t.colors.length) {
                            setDraftColors(t.colors.join(', '));
                          }
                          if (t.primaryHex) setDraftHex(String(t.primaryHex));
                          if (t.fabric) setDraftFabric(String(t.fabric));
                          if (t.metalTone) setDraftMetal(t.metalTone);
                          if (t.formality) setDraftFormality(t.formality);
                          if (t.warmth) {
                            setDraftWarmth(
                              Math.min(5, Math.max(1, Number(t.warmth))) as 1 | 2 | 3 | 4 | 5
                            );
                          }
                          if (t.fitNotes) setDraftFitNotes(String(t.fitNotes));
                          if (typeof t.price === 'number' && t.price > 0) {
                            setDraftPrice(String(t.price));
                          }
                          if (
                            t.bagCapacity === 'mini' ||
                            t.bagCapacity === 'everyday' ||
                            t.bagCapacity === 'laptop'
                          ) {
                            setDraftBagCapacity(t.bagCapacity);
                          }
                          if (typeof t.walkable === 'boolean') {
                            setDraftWalkable(t.walkable);
                          }
                          setQuickUrl('');
                          setStatusMessage('Imported verified photo & details from website!');
                        } catch {
                          setStatusMessage('Could not fetch this URL.');
                        } finally {
                          setUrlImportBusy(false);
                        }
                      }}
                      className="min-h-[42px] px-3.5 rounded-xl border border-[var(--at-border)] bg-[var(--at-accent-soft)] text-[12px] font-medium text-[var(--at-ink)] disabled:opacity-50"
                    >
                      {urlImportBusy ? 'Fetching...' : 'Fetch URL'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="relative h-48 rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)] flex items-center justify-center p-3">
                    <img
                      src={draftImage}
                      alt="Preview"
                      className="max-h-40 w-auto object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="absolute bottom-2.5 right-2.5 min-h-[36px] px-3 rounded-full border border-[var(--at-border)] bg-[var(--at-surface)] text-[11px] font-medium text-[var(--at-ink)]"
                    >
                      Change Photo
                    </button>
                  </div>

                  {(scanStage.vision !== 'idle' || scanStage.cutout !== 'idle') && (
                    <div className="grid grid-cols-2 gap-2">
                      <div
                        className={`rounded-xl border px-3 py-1.5 text-[11px] flex items-center gap-1.5 ${
                          scanStage.vision === 'done'
                            ? 'border-[var(--at-accent)]/50 bg-[var(--at-accent-soft)]/50 text-[var(--at-ink)]'
                            : 'border-[var(--at-border)] bg-[var(--at-bg)] text-[var(--at-ink-muted)]'
                        }`}
                      >
                        {scanStage.vision === 'running' ? (
                          <Loader2 className="w-3 h-3 animate-spin text-[var(--at-accent)]" />
                        ) : (
                          <Sparkles className="w-3 h-3 text-[var(--at-accent)]" />
                        )}
                        <span>
                          {scanStage.vision === 'running'
                            ? 'Scanning details...'
                            : scanStage.vision === 'done'
                              ? 'Details scanned'
                              : 'Manual details'}
                        </span>
                      </div>
                      <div
                        className={`rounded-xl border px-3 py-1.5 text-[11px] flex items-center gap-1.5 ${
                          scanStage.cutout === 'done'
                            ? 'border-[var(--at-accent)]/50 bg-[var(--at-accent-soft)]/50 text-[var(--at-ink)]'
                            : 'border-[var(--at-border)] bg-[var(--at-bg)] text-[var(--at-ink-muted)]'
                        }`}
                      >
                        {scanStage.cutout === 'running' ? (
                          <Loader2 className="w-3 h-3 animate-spin text-[var(--at-accent)]" />
                        ) : (
                          <Scissors className="w-3 h-3 text-[var(--at-accent)]" />
                        )}
                        <span>
                          {scanStage.cutout === 'running'
                            ? 'Removing BG & framing...'
                            : scanStage.cutout === 'done'
                              ? 'BG removed & centered'
                              : 'Original photo kept'}
                        </span>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={flatLayBusy || Boolean(cutoutBusy)}
                    onClick={handleGenerateFlatLay}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[var(--at-accent)]/50 bg-[var(--at-accent-soft)]/55 hover:border-[var(--at-accent)] text-[12px] font-medium text-[var(--at-ink)] flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {flatLayBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--at-accent)]" />
                    ) : (
                      <Wand2 className="w-3.5 h-3.5 text-[var(--at-accent)]" />
                    )}
                    <span>
                      {flatLayBusy
                        ? 'Generating Flat-Lay...'
                        : 'Make Flat-Lay Product Shot (Remove Person)'}
                    </span>
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={Boolean(cutoutBusy)}
                      onClick={handleRemoveBackground}
                      className="min-h-[42px] px-3 rounded-xl border border-[var(--at-border)] bg-[var(--at-surface-soft)]/70 text-[12px] font-medium text-[var(--at-ink)] flex items-center justify-center gap-1.5"
                    >
                      {cutoutBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Scissors className="w-3.5 h-3.5 text-[var(--at-accent)]" />
                      )}
                      <span>{cutoutBusy ? 'Formatting...' : 'Re-Cutout & Center'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={tagBusy}
                      onClick={handleAutoTag}
                      className="min-h-[42px] px-3 rounded-xl border border-[var(--at-border)] bg-[var(--at-accent-soft)]/70 text-[12px] font-medium text-[var(--at-ink)] flex items-center justify-center gap-1.5"
                    >
                      {tagBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-[var(--at-accent)]" />
                      )}
                      <span>{tagBusy ? 'Reading...' : `Re-Scan (${profile.stylistName})`}</span>
                    </button>
                  </div>
                </div>
              )}

              {statusMessage && (
                <p className="text-[12px] text-[var(--at-ink-secondary)] bg-[var(--at-surface-soft)]/80 rounded-xl px-3 py-2">
                  {statusMessage}
                </p>
              )}

              {/* Metadata Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-archive text-[10px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)] mb-1">
                    Piece Name
                  </label>
                  <input
                    required
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="e.g. Buttercream Linen Blazer"
                    className="w-full min-h-[44px] rounded-xl border border-[var(--at-border)] bg-[var(--at-bg)] px-3.5 text-[13px] text-[var(--at-ink)]"
                  />
                </div>

                <div>
                  <label className="block font-archive text-[10px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)] mb-1">
                    Category
                  </label>
                  <select
                    value={draftCategory}
                    onChange={(e) => setDraftCategory(e.target.value as ClothingCategory)}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--at-border)] bg-[var(--at-bg)] px-3 text-[13px] text-[var(--at-ink)]"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-archive text-[10px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)] mb-1">
                    Sub-Type
                  </label>
                  <input
                    value={draftSubCategory}
                    onChange={(e) => setDraftSubCategory(e.target.value)}
                    placeholder="Blouse, Loafers, Earrings..."
                    className="w-full min-h-[44px] rounded-xl border border-[var(--at-border)] bg-[var(--at-bg)] px-3.5 text-[13px] text-[var(--at-ink)]"
                  />
                </div>

                <div>
                  <label className="block font-archive text-[10px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)] mb-1">
                    Fabric / Material
                  </label>
                  <input
                    value={draftFabric}
                    onChange={(e) => setDraftFabric(e.target.value)}
                    placeholder="Silk, Ribbed Knit, Pearl..."
                    className="w-full min-h-[44px] rounded-xl border border-[var(--at-border)] bg-[var(--at-bg)] px-3.5 text-[13px] text-[var(--at-ink)]"
                  />
                </div>

                <div>
                  <label className="block font-archive text-[10px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)] mb-1">
                    Color &amp; Swatch
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={draftHex}
                      onChange={(e) => setDraftHex(e.target.value)}
                      className="h-11 w-11 rounded-xl border border-[var(--at-border)] bg-[var(--at-bg)] p-1 shrink-0"
                    />
                    <input
                      value={draftColors}
                      onChange={(e) => setDraftColors(e.target.value)}
                      placeholder="Dusty Rose"
                      className="w-full min-h-[44px] rounded-xl border border-[var(--at-border)] bg-[var(--at-bg)] px-3 text-[13px] text-[var(--at-ink)]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-archive text-[10px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)] mb-1">
                    Formality
                  </label>
                  <select
                    value={draftFormality}
                    onChange={(e) => setDraftFormality(e.target.value as FormalityLevel)}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--at-border)] bg-[var(--at-bg)] px-3 text-[13px] text-[var(--at-ink)]"
                  >
                    <option value="lounge">Lounge</option>
                    <option value="casual">Casual</option>
                    <option value="smart-casual">Smart Casual</option>
                    <option value="tailored">Tailored</option>
                    <option value="evening">Evening</option>
                  </select>
                </div>

                <div>
                  <label className="block font-archive text-[10px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)] mb-1">
                    Metal / Hardware
                  </label>
                  <select
                    value={draftMetal}
                    onChange={(e) => setDraftMetal(e.target.value as MetalTone)}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--at-border)] bg-[var(--at-bg)] px-3 text-[13px] text-[var(--at-ink)]"
                  >
                    <option value="none">None</option>
                    <option value="gold">Warm Gold</option>
                    <option value="pearl">Pearl</option>
                    <option value="silver">Cool Silver</option>
                    <option value="rose-gold">Rose Gold</option>
                    <option value="mixed">Mixed</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-archive text-[10px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)] mb-1">
                    Warmth Level ({draftWarmth}/5)
                  </label>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    value={draftWarmth}
                    onChange={(e) =>
                      setDraftWarmth(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)
                    }
                    className="w-full accent-[var(--at-accent)]"
                  />
                </div>

                <div>
                  <label className="block font-archive text-[10px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)] mb-1">
                    Price (Optional, for Cost-Per-Wear)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={draftPrice}
                    onChange={(e) => setDraftPrice(e.target.value)}
                    placeholder="e.g. 48"
                    className="w-full min-h-[44px] rounded-xl border border-[var(--at-border)] bg-[var(--at-bg)] px-3.5 text-[13px] text-[var(--at-ink)]"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => setDraftInLaundry((v) => !v)}
                    className={`w-full min-h-[44px] rounded-xl border px-3 text-[12px] font-medium flex items-center justify-center gap-1.5 transition-colors ${
                      draftInLaundry
                        ? 'bg-[var(--at-accent-soft)] border-[var(--at-accent)] text-[var(--at-ink)]'
                        : 'border-[var(--at-border)] bg-[var(--at-bg)] text-[var(--at-ink-secondary)]'
                    }`}
                  >
                    <Droplets className="w-3.5 h-3.5 text-[var(--at-accent)]" />
                    <span>{draftInLaundry ? 'Currently In Laundry' : 'Clean & Ready'}</span>
                  </button>
                </div>

                {draftCategory === 'bags' && (
                  <div className="sm:col-span-2">
                    <label className="block font-archive text-[10px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)] mb-1">
                      Bag Capacity (Used for Campus / Lecture Days)
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'mini', label: 'Mini' },
                          { id: 'everyday', label: 'Everyday' },
                          { id: 'laptop', label: 'Fits Laptop' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setDraftBagCapacity((cur) => (cur === opt.id ? '' : opt.id))
                          }
                          className={`min-h-[42px] rounded-xl border text-[12px] font-medium transition-colors ${
                            draftBagCapacity === opt.id
                              ? 'bg-[var(--at-accent-soft)] border-[var(--at-accent)] text-[var(--at-ink)]'
                              : 'border-[var(--at-border)] bg-[var(--at-bg)] text-[var(--at-ink-secondary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {draftCategory === 'shoes' && (
                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      onClick={() => setDraftWalkable((v) => !v)}
                      className={`w-full min-h-[42px] rounded-xl border px-3 text-[12px] font-medium flex items-center justify-center gap-2 transition-colors ${
                        draftWalkable
                          ? 'bg-[var(--at-accent-soft)] border-[var(--at-accent)] text-[var(--at-ink)]'
                          : 'border-[var(--at-border)] bg-[var(--at-bg)] text-[var(--at-ink-secondary)]'
                      }`}
                    >
                      <span>
                        {draftWalkable
                          ? 'Campus Walkable (All-Day Comfort)'
                          : 'Occasion / Short Walk Only'}
                      </span>
                    </button>
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className="block font-archive text-[10px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)] mb-1">
                    Personal Fit / Styling Note
                  </label>
                  <input
                    value={draftFitNotes}
                    onChange={(e) => setDraftFitNotes(e.target.value)}
                    placeholder="e.g. Great tucked into high-rise trousers"
                    className="w-full min-h-[44px] rounded-xl border border-[var(--at-border)] bg-[var(--at-bg)] px-3.5 text-[13px] text-[var(--at-ink)]"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2.5 pt-2">
                {editingItem && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteItem(editingItem.id);
                        setShowAddModal(false);
                      }}
                      aria-label="Delete piece"
                      className="min-h-[48px] px-4 rounded-2xl border border-[var(--at-border)] text-[var(--at-danger)] hover:bg-[var(--at-accent-soft)] flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const id = editingItem.id;
                        setShowAddModal(false);
                        onStyleAroundItem(id);
                      }}
                      className="min-h-[48px] px-4 rounded-2xl border border-[var(--at-border)] bg-[var(--at-surface-soft)] text-[var(--at-ink)] text-[12px] font-medium flex items-center gap-1.5"
                    >
                      <Wand2 className="w-3.5 h-3.5 text-[var(--at-accent)]" />
                      <span>Style</span>
                    </button>
                  </>
                )}

                <button
                  type="submit"
                  disabled={!draftImage || !draftName.trim()}
                  className="flex-1 min-h-[48px] rounded-2xl bg-[var(--at-accent)] hover:bg-[var(--at-accent-hover)] text-[var(--at-accent-ink)] text-[14px] font-medium disabled:opacity-45"
                >
                  {editingItem ? 'Save Changes' : 'Save to Closet'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showBatchModal && (
          <BatchImportModal
            profile={profile}
            existingCount={items.length}
            onSaveBatch={onSaveItemsBatch}
            onClose={() => setShowBatchModal(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
