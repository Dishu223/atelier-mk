'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { BookOpen, Cloud, Shirt, Shuffle, SlidersHorizontal, Sparkles } from 'lucide-react';
import { AtelierBrandMark } from '@/components/AtelierBrandMark';
import { BackgroundJobsProvider } from '@/components/BackgroundJobsProvider';
import { ClosetVault } from '@/components/ClosetVault';
import { CuratorSettingsSheet } from '@/components/CuratorSettingsSheet';
import { LookbookJournal } from '@/components/LookbookJournal';
import { RemixCarousel } from '@/components/RemixCarousel';
import { StylistStudio } from '@/components/StylistStudio';
import { WelcomeSplash } from '@/components/WelcomeSplash';
import {
  checkAndAutoPullFromSupabase,
  clearSampleItems,
  DEFAULT_PROFILE,
  deleteItem,
  deleteJournalEntry,
  isCloudSyncConfigured,
  loadAtelierState,
  pushWorkspaceToSupabase,
  restoreSampleItems,
  saveProfile,
  saveRecentOutfits,
  upsertItem,
  upsertItemsBatch,
  upsertJournalEntry,
  upsertOutfit,
} from '@/lib/storage';
import { applyThemeCssVars } from '@/lib/themes';
import type {
  AtelierProfile,
  CuratedOutfit,
  JournalEntry,
  WardrobeItem,
} from '@/types/atelier';

type TabId = 'atelier' | 'remix' | 'closet' | 'lookbook';

export function AtelierShell() {
  const [ready, setReady] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('atelier');
  const [showSettings, setShowSettings] = useState(false);
  const [anchorItemId, setAnchorItemId] = useState<string | null>(null);
  const [closetOpenRequest, setClosetOpenRequest] = useState(0);
  const [syncState, setSyncState] = useState<'idle' | 'syncing' | 'synced'>('idle');
  const [undoToast, setUndoToast] = useState<{
    message: string;
    onUndo: () => Promise<void>;
  } | null>(null);
  const pushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function showUndo(message: string, onUndo: () => Promise<void>) {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoToast({ message, onUndo });
    undoTimerRef.current = setTimeout(() => setUndoToast(null), 6000);
  }

  function handleStyleAroundItem(itemId: string) {
    setAnchorItemId(itemId);
    setActiveTab('atelier');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  const [profile, setProfile] = useState<AtelierProfile>(DEFAULT_PROFILE);
  const [items, setItems] = useState<WardrobeItem[]>([]);
  const [outfits, setOutfits] = useState<CuratedOutfit[]>([]);
  const [generatedOutfits, setGeneratedOutfits] = useState<CuratedOutfit[]>([]);
  const [journal, setJournal] = useState<JournalEntry[]>([]);

  const scheduleCloudPush = useCallback((latestProfile: AtelierProfile) => {
    if (!isCloudSyncConfigured(latestProfile)) return;
    if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
    setSyncState('syncing');
    pushTimerRef.current = setTimeout(async () => {
      try {
        const ts = await pushWorkspaceToSupabase(latestProfile);
        const stamped = { ...latestProfile, lastSyncedAt: ts };
        await saveProfile(stamped);
        setSyncState('synced');
      } catch {
        setSyncState('idle');
      }
    }, 1200);
  }, []);

  const reloadAll = useCallback(async () => {
    const state = await loadAtelierState();
    setProfile(state.profile);
    setItems(state.items);
    setOutfits(state.outfits);
    setGeneratedOutfits(state.recentOutfits);
    setJournal(state.journal);
    applyThemeCssVars(state.profile.themeId);
    setReady(true);
  }, []);

  useEffect(() => {
    let active = true;
    loadAtelierState().then(async (state) => {
      if (!active) return;
      setProfile(state.profile);
      setItems(state.items);
      setOutfits(state.outfits);
      setGeneratedOutfits(state.recentOutfits);
      setJournal(state.journal);
      applyThemeCssVars(state.profile.themeId);
      setReady(true);

      if (isCloudSyncConfigured(state.profile)) {
        setSyncState('syncing');
        const pullStatus = await checkAndAutoPullFromSupabase(state.profile);
        if (pullStatus === 'pulled' && active) {
          const fresh = await loadAtelierState();
          if (!active) return;
          setProfile(fresh.profile);
          setItems(fresh.items);
          setOutfits(fresh.outfits);
          setGeneratedOutfits(fresh.recentOutfits);
          setJournal(fresh.journal);
          applyThemeCssVars(fresh.profile.themeId);
        }
        if (active) {
          setSyncState(pullStatus === 'error' ? 'idle' : 'synced');
        }
      }
    });
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => null);
    }
    return () => {
      active = false;
      if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    };
  }, []);

  const itemsById = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items]
  );

  const savedOutfits = useMemo(
    () => outfits.filter((o) => o.isSaved),
    [outfits]
  );

  function handleUpdateProfile(next: AtelierProfile) {
    setProfile(next);
    applyThemeCssVars(next.themeId);
    saveProfile(next);
    scheduleCloudPush(next);
  }

  async function handleSaveItem(item: WardrobeItem) {
    setItems((prev) => {
      const exists = prev.some((p) => p.id === item.id);
      return exists ? prev.map((p) => (p.id === item.id ? item : p)) : [item, ...prev];
    });
    await upsertItem(item);
    scheduleCloudPush(profile);
  }

  async function handleSaveItemsBatch(batch: WardrobeItem[]) {
    if (!batch.length) return;
    setItems((prev) => [...batch, ...prev]);
    await upsertItemsBatch(batch);
    scheduleCloudPush(profile);
  }

  async function handleDeleteItem(id: string) {
    const removed = itemsById.get(id);
    setItems((prev) => prev.filter((p) => p.id !== id));
    await deleteItem(id);
    scheduleCloudPush(profile);
    if (removed) {
      showUndo(`Removed "${removed.name}"`, async () => {
        setItems((prev) => [removed, ...prev]);
        await upsertItem(removed);
        scheduleCloudPush(profile);
      });
    }
  }

  async function handleClearSamples() {
    setItems((prev) => prev.filter((i) => !i.isSample));
    await clearSampleItems();
    scheduleCloudPush(profile);
  }

  async function handleRestoreSamples() {
    const restored = await restoreSampleItems();
    setItems((prev) => {
      const existingIds = new Set(prev.map((i) => i.id));
      const added = restored.filter((r) => !existingIds.has(r.id));
      return [...prev, ...added];
    });
  }

  async function handleSaveToggle(outfit: CuratedOutfit) {
    const updated: CuratedOutfit = { ...outfit, isSaved: !outfit.isSaved };
    setOutfits((prev) => {
      const exists = prev.some((o) => o.id === updated.id);
      return exists ? prev.map((o) => (o.id === updated.id ? updated : o)) : [updated, ...prev];
    });
    setGeneratedOutfits((prev) => {
      const next = prev.map((o) => (o.id === updated.id ? updated : o));
      saveRecentOutfits(next);
      return next;
    });
    await upsertOutfit(updated);
    scheduleCloudPush(profile);
  }

  async function handleUpdateOutfit(outfit: CuratedOutfit) {
    setOutfits((prev) => {
      const exists = prev.some((o) => o.id === outfit.id);
      return exists ? prev.map((o) => (o.id === outfit.id ? outfit : o)) : [outfit, ...prev];
    });
    setGeneratedOutfits((prev) => {
      const next = prev.map((o) => (o.id === outfit.id ? outfit : o));
      saveRecentOutfits(next);
      return next;
    });
    await upsertOutfit(outfit);
    scheduleCloudPush(profile);
  }

  function handleSetGeneratedOutfits(nextOutfits: CuratedOutfit[]) {
    setGeneratedOutfits(nextOutfits);
    saveRecentOutfits(nextOutfits);
  }

  async function handleMarkWorn(outfit: CuratedOutfit) {
    const today = new Date().toISOString().slice(0, 10);
    const updatedOutfit: CuratedOutfit = {
      ...outfit,
      isSaved: true,
      wornDates: Array.from(new Set([today, ...outfit.wornDates])),
    };
    await handleUpdateOutfit(updatedOutfit);

    const slotIds = [
      outfit.items.topId,
      outfit.items.bottomId,
      outfit.items.dressId,
      outfit.items.outerwearId,
      outfit.items.shoesId,
      outfit.items.bagId,
      ...outfit.items.jewelryIds,
      ...outfit.items.accessoryIds,
    ].filter(Boolean) as string[];

    const updatedItems: WardrobeItem[] = [];
    for (const id of slotIds) {
      const item = itemsById.get(id);
      if (item) {
        updatedItems.push({
          ...item,
          wearCount: item.wearCount + 1,
          lastWornAt: today,
        });
      }
    }
    if (updatedItems.length > 0) {
      const updatedById = new Map(updatedItems.map((i) => [i.id, i]));
      setItems((prev) => prev.map((p) => updatedById.get(p.id) ?? p));
      await upsertItemsBatch(updatedItems);
      scheduleCloudPush(profile);
    }
  }

  async function handleSaveRemixCombo(outfit: CuratedOutfit) {
    setOutfits((prev) => [outfit, ...prev]);
    await upsertOutfit(outfit);
    scheduleCloudPush(profile);
  }

  async function handleAddJournal(entry: JournalEntry) {
    setJournal((prev) => [entry, ...prev]);
    await upsertJournalEntry(entry);
    scheduleCloudPush(profile);
  }

  async function handleDeleteJournal(id: string) {
    const removed = journal.find((e) => e.id === id);
    setJournal((prev) => prev.filter((e) => e.id !== id));
    await deleteJournalEntry(id);
    scheduleCloudPush(profile);
    if (removed) {
      showUndo(`Deleted journal note`, async () => {
        setJournal((prev) => [removed, ...prev]);
        await upsertJournalEntry(removed);
        scheduleCloudPush(profile);
      });
    }
  }

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--at-bg)] text-[var(--at-ink-muted)]">
        <div className="flex flex-col items-center gap-3">
          <AtelierBrandMark size={34} />
          <span className="font-archive text-[11px] tracking-[0.2em] uppercase">
            Opening Atelier MK
          </span>
        </div>
      </div>
    );
  }

  return (
    <BackgroundJobsProvider>
    <div className="min-h-screen bg-[var(--at-bg)] atelier-grain pb-32 overflow-x-hidden">
      {!profile.hasSeenWelcome && (
        <WelcomeSplash
          profile={profile}
          onEnter={() => handleUpdateProfile({ ...profile, hasSeenWelcome: true })}
        />
      )}

      {/* Top Editorial Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--at-border)] bg-[var(--at-bg)]/88 backdrop-blur-md">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-[var(--at-ink)]">
            <AtelierBrandMark size={26} />
            <div>
              <h1 className="font-editorial text-xl sm:text-2xl font-medium tracking-tight leading-none">
                {profile.atelierTitle}
              </h1>
              <p className="font-archive text-[9px] tracking-[0.18em] uppercase text-[var(--at-ink-muted)] mt-0.5">
                Personal Wardrobe Studio
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {syncState !== 'idle' && (
              <span className="font-archive text-[9px] tracking-[0.14em] uppercase text-[var(--at-ink-muted)] flex items-center gap-1">
                <Cloud className="w-3.5 h-3.5 text-[var(--at-accent)]" strokeWidth={1.6} />
                <span className="hidden sm:inline">
                  {syncState === 'syncing' ? 'Syncing' : 'Synced'}
                </span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              aria-label="Personalize and Curator Settings"
              className="min-h-[44px] px-3.5 rounded-full border border-[var(--at-border)] bg-[var(--at-surface)] hover:border-[var(--at-accent)] text-[var(--at-ink-secondary)] text-[12px] font-medium flex items-center gap-1.5 transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--at-accent)]" strokeWidth={1.6} />
              <span>Personalize</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-4 sm:px-6 pt-5">
        {activeTab === 'atelier' && (
          <StylistStudio
            profile={profile}
            items={items}
            itemsById={itemsById}
            generatedOutfits={generatedOutfits}
            anchorItemId={anchorItemId}
            onClearAnchor={() => setAnchorItemId(null)}
            onUpdateProfile={handleUpdateProfile}
            onSetGeneratedOutfits={handleSetGeneratedOutfits}
            onSaveToggle={handleSaveToggle}
            onMarkWorn={handleMarkWorn}
            onUpdateOutfit={handleUpdateOutfit}
            onOpenSettings={() => setShowSettings(true)}
          />
        )}

        {activeTab === 'remix' && (
          <RemixCarousel
            profile={profile}
            items={items}
            onSaveCombo={handleSaveRemixCombo}
          />
        )}

        {activeTab === 'closet' && (
          <ClosetVault
            profile={profile}
            items={items}
            openReviewSignal={closetOpenRequest}
            onRequestOpenCloset={() => {
              setActiveTab('closet');
              setClosetOpenRequest((n) => n + 1);
            }}
            onSaveItem={handleSaveItem}
            onSaveItemsBatch={handleSaveItemsBatch}
            onDeleteItem={handleDeleteItem}
            onClearSamples={handleClearSamples}
            onStyleAroundItem={handleStyleAroundItem}
          />
        )}

        {activeTab === 'lookbook' && (
          <LookbookJournal
            profile={profile}
            items={items}
            itemsById={itemsById}
            savedOutfits={savedOutfits}
            journal={journal}
            onSaveToggle={handleSaveToggle}
            onMarkWorn={handleMarkWorn}
            onUpdateOutfit={handleUpdateOutfit}
            onAddJournal={handleAddJournal}
            onDeleteJournal={handleDeleteJournal}
            onStyleAroundItem={handleStyleAroundItem}
            onOpenSettings={() => setShowSettings(true)}
          />
        )}
      </main>

      {/* Undo Soft-Delete Toast */}
      {undoToast && (
        <div className="fixed bottom-24 left-4 right-4 z-50 flex justify-center pointer-events-none">
          <div className="pointer-events-auto rounded-full border border-[var(--at-border-strong)] bg-[var(--at-ink)] text-[var(--at-surface)] px-4 py-2.5 shadow-lg flex items-center gap-3 text-[12px]">
            <span>{undoToast.message}</span>
            <button
              type="button"
              onClick={async () => {
                const fn = undoToast.onUndo;
                setUndoToast(null);
                await fn();
              }}
              className="font-semibold underline underline-offset-2 text-[var(--at-accent-soft)]"
            >
              Undo
            </button>
          </div>
        </div>
      )}

      {/* Floating Bottom Thumb-Zone Navigation Bar (iOS safe-area aware) */}
      <nav
        aria-label="Primary Navigation"
        className="fixed bottom-4 left-4 right-4 z-40 flex justify-center pointer-events-none"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="pointer-events-auto w-full max-w-md rounded-full border border-[var(--at-border-strong)] bg-[var(--at-surface)]/92 backdrop-blur-md shadow-[0_12px_36px_rgba(36,29,26,0.10)] p-1.5 grid grid-cols-4 gap-1">
          {[
            { id: 'atelier', label: 'Atelier', icon: Sparkles },
            { id: 'remix', label: 'Remix', icon: Shuffle },
            { id: 'closet', label: 'Closet', icon: Shirt },
            { id: 'lookbook', label: 'Lookbook', icon: BookOpen },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as TabId)}
                className={`min-h-[48px] rounded-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors duration-200 ${
                  active
                    ? 'bg-[var(--at-accent)] text-[var(--at-accent-ink)]'
                    : 'text-[var(--at-ink-secondary)] hover:text-[var(--at-ink)]'
                }`}
              >
                <Icon className="w-4 h-4" strokeWidth={1.6} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Settings & Brother's Curator Console */}
      <AnimatePresence>
        {showSettings && (
          <CuratorSettingsSheet
            profile={profile}
            onUpdateProfile={handleUpdateProfile}
            onRestoreBackup={reloadAll}
            onRestoreSamples={handleRestoreSamples}
            onClose={() => setShowSettings(false)}
          />
        )}
      </AnimatePresence>
    </div>
    </BackgroundJobsProvider>
  );
}
