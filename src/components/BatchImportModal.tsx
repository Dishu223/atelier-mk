'use client';

import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  Images,
  Link2,
  Loader2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { CATEGORY_LABELS } from '@/lib/fashion-brain';
import { downscaleDataUrl, processUploadedImage } from '@/lib/image-utils';
import type {
  AtelierProfile,
  ClothingCategory,
  FormalityLevel,
  MetalTone,
  SeasonTag,
  WardrobeItem,
} from '@/types/atelier';

interface BatchImportModalProps {
  profile: AtelierProfile;
  existingCount: number;
  onSaveBatch: (newItems: WardrobeItem[]) => Promise<void>;
  onClose: () => void;
}

interface DraftQueueItem {
  tempId: string;
  imageDataUrl: string;
  thumbnailDataUrl: string;
  primaryHex: string;
  name: string;
  category: ClothingCategory;
  subCategory: string;
  colors: string[];
  fabric: string;
  metalTone: MetalTone;
  formality: FormalityLevel;
  seasons: SeasonTag[];
  warmth: 1 | 2 | 3 | 4 | 5;
  fitNotes: string;
  tagged: boolean;
}

export function BatchImportModal({
  profile,
  existingCount,
  onSaveBatch,
  onClose,
}: BatchImportModalProps) {
  const [mode, setMode] = useState<'photos' | 'urls'>('photos');
  const [queue, setQueue] = useState<DraftQueueItem[]>([]);
  const [urlText, setUrlText] = useState('');
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const multiFileRef = useRef<HTMLInputElement>(null);

  async function handleMultiFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).slice(0, 20);
    if (!files.length) return;
    setErrors([]);
    const added: DraftQueueItem[] = [];

    for (let i = 0; i < files.length; i++) {
      setBusyMsg(`Preparing photo ${i + 1} of ${files.length}...`);
      try {
        const res = await processUploadedImage(files[i], 1024);
        const cleanBaseName = files[i].name
          .replace(/\.[^.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .trim();
        added.push({
          tempId: `draft_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`,
          imageDataUrl: res.fullDataUrl,
          thumbnailDataUrl: res.thumbDataUrl,
          primaryHex: res.dominantHex,
          name: cleanBaseName || `Wardrobe Piece ${queue.length + added.length + 1}`,
          category: 'tops',
          subCategory: 'Piece',
          colors: ['Neutral'],
          fabric: 'Cotton',
          metalTone: 'none',
          formality: 'smart-casual',
          seasons: ['all-season'],
          warmth: 2,
          fitNotes: '',
          tagged: false,
        });
      } catch {
        setErrors((prev) => [...prev, `Skipped ${files[i].name} (unsupported format).`]);
      }
    }

    setQueue((prev) => [...prev, ...added]);
    setBusyMsg(null);
    e.target.value = '';
  }

  async function handleAutoTagQueue() {
    if (!queue.length) return;
    setErrors([]);
    const updated = [...queue];

    for (let i = 0; i < updated.length; i++) {
      if (updated[i].tagged) continue;
      setBusyMsg(`${profile.stylistName} is tagging ${i + 1} of ${updated.length}...`);
      try {
        const res = await fetch('/api/tag-item', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageDataUrl: updated[i].thumbnailDataUrl || updated[i].imageDataUrl,
            apiKeyOverride: profile.geminiApiKeyOverride,
          }),
        });
        const data = await res.json();
        if (!data.fallback && data.tags) {
          const t = data.tags;
          updated[i] = {
            ...updated[i],
            name: String(t.name || updated[i].name),
            category: (t.category as ClothingCategory) || updated[i].category,
            subCategory: String(t.subCategory || updated[i].subCategory),
            colors: Array.isArray(t.colors) && t.colors.length ? t.colors : updated[i].colors,
            primaryHex: String(t.primaryHex || updated[i].primaryHex),
            fabric: String(t.fabric || updated[i].fabric),
            metalTone: (t.metalTone as MetalTone) || updated[i].metalTone,
            formality: (t.formality as FormalityLevel) || updated[i].formality,
            seasons: Array.isArray(t.seasons) ? t.seasons : updated[i].seasons,
            warmth: t.warmth
              ? (Math.min(5, Math.max(1, Number(t.warmth))) as 1 | 2 | 3 | 4 | 5)
              : updated[i].warmth,
            fitNotes: String(t.fitNotes || ''),
            tagged: true,
          };
          setQueue([...updated]);
        }
      } catch {
        setErrors((prev) => [...prev, `Could not auto-tag "${updated[i].name}".`]);
      }
    }

    setBusyMsg(null);
  }

  async function handleFetchUrls() {
    const urls = urlText
      .split(/\r?\n/)
      .map((u) => u.trim())
      .filter((u) => u.startsWith('http://') || u.startsWith('https://'))
      .slice(0, 15);

    if (!urls.length) {
      setErrors(['Paste at least one valid https:// product or image URL.']);
      return;
    }

    setErrors([]);
    const imported: DraftQueueItem[] = [];

    for (let i = 0; i < urls.length; i++) {
      setBusyMsg(`Fetching & tagging URL ${i + 1} of ${urls.length}...`);
      try {
        const res = await fetch('/api/import-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: urls[i],
            apiKeyOverride: profile.geminiApiKeyOverride,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.imageDataUrl) {
          setErrors((prev) => [
            ...prev,
            `${urls[i].slice(0, 48)}...: ${data.error || 'Import failed'}`,
          ]);
          continue;
        }

        const thumb = await downscaleDataUrl(data.imageDataUrl, 360);
        const full = await downscaleDataUrl(data.imageDataUrl, 1024);
        const t = data.tags ?? {};

        imported.push({
          tempId: `url_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`,
          imageDataUrl: full,
          thumbnailDataUrl: thumb,
          primaryHex: String(t.primaryHex || '#CBB8AC'),
          name: String(t.name || 'Imported Piece'),
          category: (t.category as ClothingCategory) || 'tops',
          subCategory: String(t.subCategory || 'Piece'),
          colors: Array.isArray(t.colors) && t.colors.length ? t.colors : ['Neutral'],
          fabric: String(t.fabric || 'Cotton'),
          metalTone: (t.metalTone as MetalTone) || 'none',
          formality: (t.formality as FormalityLevel) || 'smart-casual',
          seasons: Array.isArray(t.seasons) ? t.seasons : ['all-season'],
          warmth: t.warmth
            ? (Math.min(5, Math.max(1, Number(t.warmth))) as 1 | 2 | 3 | 4 | 5)
            : 2,
          fitNotes: String(t.fitNotes || ''),
          tagged: true,
        });
      } catch {
        setErrors((prev) => [...prev, `Failed to import ${urls[i].slice(0, 48)}...`]);
      }
    }

    if (imported.length) {
      setQueue((prev) => [...prev, ...imported]);
      setUrlText('');
    }
    setBusyMsg(null);
  }

  async function handleSaveAll() {
    if (!queue.length) return;
    setSaving(true);
    const now = new Date().toISOString();
    const ready: WardrobeItem[] = queue.map((q, idx) => ({
      id: `item_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      name: q.name.trim() || 'Untitled Piece',
      category: q.category,
      subCategory: q.subCategory,
      colors: q.colors,
      primaryHex: q.primaryHex,
      fabric: q.fabric,
      metalTone: q.metalTone,
      formality: q.formality,
      seasons: q.seasons,
      warmth: q.warmth,
      fitNotes: q.fitNotes,
      imageDataUrl: q.imageDataUrl,
      thumbnailDataUrl: q.thumbnailDataUrl,
      wearCount: 0,
      favorite: false,
      isSample: false,
      archiveCode: `MK-${String(existingCount + idx + 1).padStart(3, '0')}`,
      createdAt: now,
    }));

    await onSaveBatch(ready);
    setSaving(false);
    onClose();
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-5 backdrop-blur-xs"
    >
      <motion.div
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 40, opacity: 0 }}
        className="w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] max-h-[88dvh] overflow-y-auto no-scrollbar space-y-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="font-archive text-[10px] tracking-[0.18em] uppercase text-[var(--at-accent)]">
              Batch Wardrobe Studio
            </p>
            <h3 className="font-editorial text-2xl font-medium text-[var(--at-ink)]">
              Bulk Photos &amp; URL Import
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-full border border-[var(--at-border)] flex items-center justify-center text-[var(--at-ink-secondary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switch */}
        <div className="flex gap-1.5 rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)] p-1.5">
          <button
            type="button"
            onClick={() => setMode('photos')}
            className={`flex-1 min-h-[40px] rounded-xl text-[12px] font-medium flex items-center justify-center gap-1.5 ${
              mode === 'photos'
                ? 'bg-[var(--at-accent)] text-[var(--at-accent-ink)]'
                : 'text-[var(--at-ink-secondary)]'
            }`}
          >
            <Images className="w-3.5 h-3.5" />
            <span>Bulk Photos</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('urls')}
            className={`flex-1 min-h-[40px] rounded-xl text-[12px] font-medium flex items-center justify-center gap-1.5 ${
              mode === 'urls'
                ? 'bg-[var(--at-accent)] text-[var(--at-accent-ink)]'
                : 'text-[var(--at-ink-secondary)]'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Import from URLs</span>
          </button>
        </div>

        {mode === 'photos' ? (
          <div className="space-y-3">
            <input
              ref={multiFileRef}
              type="file"
              multiple
              accept="image/*"
              onChange={handleMultiFiles}
              className="hidden"
            />
            <button
              type="button"
              disabled={Boolean(busyMsg)}
              onClick={() => multiFileRef.current?.click()}
              className="w-full py-7 rounded-2xl border border-dashed border-[var(--at-border-strong)] bg-[var(--at-bg)]/80 hover:border-[var(--at-accent)] flex flex-col items-center justify-center gap-1.5 transition-colors"
            >
              <Images className="w-7 h-7 text-[var(--at-accent)]" strokeWidth={1.4} />
              <span className="text-[13px] font-medium text-[var(--at-ink)]">
                Select Multiple Photos (up to 20 at once)
              </span>
              <span className="text-[11px] text-[var(--at-ink-muted)]">
                Automatically optimized for fast iPhone storage
              </span>
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            <label className="block font-archive text-[10px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)]">
              Paste 1 or Multiple Product / Image URLs (one per line)
            </label>
            <textarea
              rows={4}
              value={urlText}
              onChange={(e) => setUrlText(e.target.value)}
              placeholder={`https://example.com/linen-blazer\nhttps://images.example.com/pearl-earrings.jpg`}
              className="w-full rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)] p-3.5 text-[12px] text-[var(--at-ink)] placeholder:text-[var(--at-ink-muted)] focus:outline-none focus:border-[var(--at-accent)]"
            />
            <button
              type="button"
              disabled={Boolean(busyMsg) || !urlText.trim()}
              onClick={handleFetchUrls}
              className="w-full min-h-[44px] rounded-2xl border border-[var(--at-border)] bg-[var(--at-accent-soft)]/80 hover:border-[var(--at-accent)] text-[13px] font-medium text-[var(--at-ink)] flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {busyMsg ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Link2 className="w-4 h-4 text-[var(--at-accent)]" />
              )}
              <span>Fetch Photos &amp; Info from URLs</span>
            </button>
          </div>
        )}

        {busyMsg && (
          <div className="rounded-2xl bg-[var(--at-surface-soft)] px-4 py-2.5 text-[12px] text-[var(--at-ink)] flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[var(--at-accent)] shrink-0" />
            <span>{busyMsg}</span>
          </div>
        )}

        {errors.length > 0 && (
          <div className="rounded-2xl bg-[var(--at-accent-soft)] p-3 space-y-1 text-[12px] text-[var(--at-danger)]">
            {errors.map((err, idx) => (
              <p key={idx}>{err}</p>
            ))}
          </div>
        )}

        {/* Queue Preview */}
        {queue.length > 0 && (
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-archive text-[10px] uppercase tracking-[0.16em] text-[var(--at-ink-muted)]">
                Ready Queue ({queue.length})
              </span>
              {queue.some((q) => !q.tagged) && (
                <button
                  type="button"
                  disabled={Boolean(busyMsg)}
                  onClick={handleAutoTagQueue}
                  className="min-h-[36px] px-3 rounded-full bg-[var(--at-accent-soft)] text-[12px] font-medium text-[var(--at-ink)] flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[var(--at-accent)]" />
                  <span>Auto-Tag All ({profile.stylistName})</span>
                </button>
              )}
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {queue.map((item) => (
                <div
                  key={item.tempId}
                  className="rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)]/70 p-2.5 flex items-center gap-3"
                >
                  <img
                    src={item.thumbnailDataUrl || item.imageDataUrl}
                    alt={item.name}
                    className="w-12 h-14 object-contain rounded-xl bg-[var(--at-surface)] border border-[var(--at-border)] shrink-0"
                  />
                  <div className="flex-1 min-w-0 space-y-1">
                    <input
                      value={item.name}
                      onChange={(e) =>
                        setQueue((prev) =>
                          prev.map((p) =>
                            p.tempId === item.tempId ? { ...p, name: e.target.value } : p
                          )
                        )
                      }
                      className="w-full bg-transparent text-[13px] font-medium text-[var(--at-ink)] border-b border-transparent focus:border-[var(--at-accent)] focus:outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <select
                        value={item.category}
                        onChange={(e) =>
                          setQueue((prev) =>
                            prev.map((p) =>
                              p.tempId === item.tempId
                                ? { ...p, category: e.target.value as ClothingCategory }
                                : p
                            )
                          )
                        }
                        className="rounded-lg border border-[var(--at-border)] bg-[var(--at-surface)] px-2 py-0.5 text-[11px] text-[var(--at-ink-secondary)]"
                      >
                        {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                      <span className="text-[11px] text-[var(--at-ink-muted)] truncate">
                        {item.fabric}
                      </span>
                      {item.tagged && (
                        <Check className="w-3.5 h-3.5 text-[var(--at-accent)] shrink-0" />
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setQueue((prev) => prev.filter((p) => p.tempId !== item.tempId))
                    }
                    aria-label="Remove from queue"
                    className="p-2 text-[var(--at-ink-muted)] hover:text-[var(--at-danger)]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              disabled={saving || Boolean(busyMsg)}
              onClick={handleSaveAll}
              className="w-full min-h-[48px] rounded-2xl bg-[var(--at-accent)] hover:bg-[var(--at-accent-hover)] text-[var(--at-accent-ink)] text-[14px] font-medium flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              <span>Add {queue.length} Pieces to Closet</span>
            </button>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
