'use client';

import { useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CalendarHeart,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { OutfitSpreadCard } from '@/components/OutfitSpreadCard';
import { getPsychMoodMeta, PSYCH_MOODS } from '@/lib/fashion-brain';
import type {
  AtelierProfile,
  CuratedOutfit,
  JournalEntry,
  PsychMoodId,
  WardrobeItem,
} from '@/types/atelier';

interface LookbookJournalProps {
  profile: AtelierProfile;
  items: WardrobeItem[];
  itemsById: Map<string, WardrobeItem>;
  savedOutfits: CuratedOutfit[];
  journal: JournalEntry[];
  onSaveToggle: (outfit: CuratedOutfit) => void;
  onMarkWorn: (outfit: CuratedOutfit) => void;
  onUpdateOutfit: (outfit: CuratedOutfit) => void;
  onAddJournal: (entry: JournalEntry) => void;
  onDeleteJournal: (id: string) => void;
  onStyleAroundItem: (itemId: string) => void;
  onOpenSettings: () => void;
}

export function LookbookJournal({
  profile,
  items,
  itemsById,
  savedOutfits,
  journal,
  onSaveToggle,
  onMarkWorn,
  onUpdateOutfit,
  onAddJournal,
  onDeleteJournal,
  onStyleAroundItem,
  onOpenSettings,
}: LookbookJournalProps) {
  const [subTab, setSubTab] = useState<'looks' | 'planner' | 'journal' | 'insights'>('looks');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteMood, setNoteMood] = useState<PsychMoodId>('quiet-focus');
  const [noteReflection, setNoteReflection] = useState('');
  const [feelingScore, setFeelingScore] = useState<1 | 2 | 3 | 4 | 5>(4);

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() + i);
      const iso = d.toISOString().slice(0, 10);
      return {
        iso,
        dayName:
          i === 0
            ? 'Today'
            : i === 1
              ? 'Tomorrow'
              : d.toLocaleDateString('en-US', { weekday: 'long' }),
        dateLabel: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      };
    });
  }, []);

  const insights = useMemo(() => {
    const sortedByWear = [...items].sort((a, b) => b.wearCount - a.wearCount);
    const mostLoved = sortedByWear.slice(0, 4);
    const unwornGems = items.filter((i) => i.wearCount === 0 && !i.inLaundry).slice(0, 4);
    const pricedItems = items
      .filter((i) => typeof i.price === 'number' && i.price > 0)
      .map((i) => ({
        item: i,
        cpw: (i.price ?? 0) / Math.max(1, i.wearCount),
      }))
      .sort((a, b) => a.cpw - b.cpw)
      .slice(0, 4);

    const moodBuckets = new Map<PsychMoodId, { sum: number; count: number }>();
    for (const entry of journal) {
      const prev = moodBuckets.get(entry.psychMood) ?? { sum: 0, count: 0 };
      moodBuckets.set(entry.psychMood, {
        sum: prev.sum + entry.feelingScore,
        count: prev.count + 1,
      });
    }
    const moodCorrelations = Array.from(moodBuckets.entries())
      .map(([moodId, data]) => ({
        moodId,
        label: getPsychMoodMeta(moodId).label,
        avg: data.sum / data.count,
        count: data.count,
      }))
      .sort((a, b) => b.avg - a.avg);

    const anchorCount = savedOutfits.filter((o) => o.isAnchor).length;
    return { mostLoved, unwornGems, pricedItems, moodCorrelations, anchorCount };
  }, [items, journal, savedOutfits]);

  function handleLogReflection(e: React.FormEvent) {
    e.preventDefault();
    if (!noteReflection.trim()) return;
    const entry: JournalEntry = {
      id: `j_${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      outfitTitle: noteTitle.trim() || 'Daily Look',
      psychMood: noteMood,
      feelingScore,
      reflection: noteReflection.trim(),
      createdAt: new Date().toISOString(),
    };
    onAddJournal(entry);
    setNoteTitle('');
    setNoteReflection('');
  }

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="grid grid-cols-4 gap-1 rounded-2xl border border-[var(--at-border)] bg-[var(--at-surface)] p-1.5">
        {[
          { id: 'looks', label: `Saved (${savedOutfits.length})`, icon: BookOpen },
          { id: 'planner', label: 'Week', icon: Calendar },
          { id: 'journal', label: 'Journal', icon: CalendarHeart },
          { id: 'insights', label: 'Insights', icon: Sparkles },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as typeof subTab)}
              className={`min-h-[42px] rounded-xl text-[11px] sm:text-[12px] font-medium flex items-center justify-center gap-1 transition-colors ${
                active
                  ? 'bg-[var(--at-accent)] text-[var(--at-accent-ink)]'
                  : 'text-[var(--at-ink-secondary)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {subTab === 'looks' && (
        <div className="space-y-5">
          {savedOutfits.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[var(--at-border-strong)] bg-[var(--at-surface)] p-8 text-center">
              <p className="font-editorial text-2xl text-[var(--at-ink)] mb-1">
                Your Lookbook is waiting
              </p>
              <p className="text-[13px] text-[var(--at-ink-secondary)]">
                Bookmark any curated look from {profile.stylistName} or save a Remix combo to
                build your personal magazine archive.
              </p>
            </div>
          ) : (
            savedOutfits.map((outfit) => (
              <OutfitSpreadCard
                key={outfit.id}
                outfit={outfit}
                itemsById={itemsById}
                allItems={items}
                profile={profile}
                onSaveToggle={onSaveToggle}
                onMarkWorn={onMarkWorn}
                onUpdateOutfit={onUpdateOutfit}
                onUploadBodyPhotoNeeded={onOpenSettings}
              />
            ))
          )}
        </div>
      )}

      {subTab === 'planner' && (
        <div className="space-y-3">
          <div className="rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-5">
            <p className="font-archive text-[10px] tracking-[0.18em] uppercase text-[var(--at-accent)] mb-1">
              7-Day Outfit Calendar
            </p>
            <h3 className="font-editorial text-2xl text-[var(--at-ink)]">
              Week Ahead Planner
            </h3>
            <p className="text-[12px] text-[var(--at-ink-secondary)] mt-0.5">
              Plan outfits for lectures, presentations, or dates so mornings take zero effort.
            </p>
          </div>

          {weekDays.map((day) => {
            const assigned = savedOutfits.find((o) => o.plannedDate === day.iso);
            const previewImgs = assigned
              ? [
                  assigned.items.dressId,
                  assigned.items.topId,
                  assigned.items.bottomId,
                  assigned.items.shoesId,
                ]
                  .filter(Boolean)
                  .map((id) => itemsById.get(id!))
                  .filter(Boolean) as WardrobeItem[]
              : [];

            return (
              <div
                key={day.iso}
                className="rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <span className="font-archive text-[10px] uppercase tracking-[0.14em] text-[var(--at-accent)]">
                    {day.dateLabel}
                  </span>
                  <h4 className="font-editorial text-xl text-[var(--at-ink)]">
                    {day.dayName}
                  </h4>
                  {assigned && (
                    <p className="text-[13px] text-[var(--at-ink-secondary)] mt-0.5">
                      {assigned.title}
                    </p>
                  )}
                </div>

                {assigned ? (
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      {previewImgs.slice(0, 3).map((item) => (
                        <img
                          key={item.id}
                          src={item.thumbnailDataUrl || item.imageDataUrl}
                          alt={item.name}
                          className="w-11 h-11 object-contain rounded-xl border border-[var(--at-border)] bg-[var(--at-bg)] p-1"
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => onUpdateOutfit({ ...assigned, plannedDate: undefined })}
                      aria-label="Clear planned outfit"
                      className="min-h-[38px] min-w-[38px] rounded-full border border-[var(--at-border)] flex items-center justify-center text-[var(--at-ink-muted)] hover:text-[var(--at-danger)]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : savedOutfits.length > 0 ? (
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const picked = savedOutfits.find((o) => o.id === e.target.value);
                      if (picked) {
                        onUpdateOutfit({ ...picked, plannedDate: day.iso });
                      }
                    }}
                    className="min-h-[42px] rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)] px-3 text-[12px] text-[var(--at-ink)]"
                  >
                    <option value="" disabled>
                      Assign saved look...
                    </option>
                    {savedOutfits.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.title}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="text-[12px] text-[var(--at-ink-muted)]">
                    Bookmark a look first to plan
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {subTab === 'journal' && (
        <div className="space-y-5">
          <form
            onSubmit={handleLogReflection}
            className="rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-5 space-y-3.5"
          >
            <div>
              <p className="font-archive text-[10px] tracking-[0.18em] uppercase text-[var(--at-accent)]">
                Enclothed Reflection
              </p>
              <h3 className="font-editorial text-2xl font-medium text-[var(--at-ink)]">
                How did your outfit make you feel today?
              </h3>
            </div>

            <input
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="What you wore (e.g. Roseclay cardigan + espresso trousers)"
              className="w-full min-h-[44px] rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)] px-3.5 text-[13px] text-[var(--at-ink)]"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={noteMood}
                onChange={(e) => setNoteMood(e.target.value as PsychMoodId)}
                className="min-h-[44px] rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)] px-3 text-[13px] text-[var(--at-ink)]"
              >
                {PSYCH_MOODS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>

              <div className="flex items-center justify-between rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)] px-3.5 min-h-[44px]">
                <span className="text-[12px] text-[var(--at-ink-secondary)]">Ease &amp; Poise</span>
                <div className="flex items-center gap-1">
                  {([1, 2, 3, 4, 5] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setFeelingScore(n)}
                      className={`w-7 h-7 rounded-full text-[11px] font-medium transition-colors ${
                        feelingScore >= n
                          ? 'bg-[var(--at-accent)] text-[var(--at-accent-ink)]'
                          : 'bg-[var(--at-surface-soft)] text-[var(--at-ink-muted)]'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {['Grounded & calm', 'Confident presence', 'Cozy armor', 'Distracted by fit'].map(
                (chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() =>
                      setNoteReflection((prev) =>
                        prev.includes(chip) ? prev : prev ? `${prev} · ${chip}` : chip
                      )
                    }
                    className="min-h-[32px] px-3 rounded-full border border-[var(--at-border)] bg-[var(--at-surface-soft)]/60 hover:border-[var(--at-accent)] text-[11px] text-[var(--at-ink-secondary)]"
                  >
                    + {chip}
                  </button>
                )
              )}
            </div>

            <textarea
              rows={2}
              required
              value={noteReflection}
              onChange={(e) => setNoteReflection(e.target.value)}
              placeholder="e.g. Felt grounded and unhurried during my seminar..."
              className="w-full rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)] px-3.5 py-2.5 text-[13px] text-[var(--at-ink)] resize-none"
            />

            <button
              type="submit"
              className="w-full min-h-[46px] rounded-2xl bg-[var(--at-accent)] hover:bg-[var(--at-accent-hover)] text-[var(--at-accent-ink)] text-[13px] font-medium"
            >
              Save Reflection
            </button>
          </form>

          <div className="space-y-3">
            {journal.map((entry) => (
              <div
                key={entry.id}
                className="rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-4 flex items-start justify-between gap-3"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="font-archive text-[10px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)]">
                      {entry.date}
                    </span>
                    <span className="font-archive text-[10px] uppercase tracking-[0.14em] px-2 py-0.5 rounded-full bg-[var(--at-accent-soft)] text-[var(--at-accent)]">
                      {getPsychMoodMeta(entry.psychMood).shortLabel} · {entry.feelingScore}/5
                    </span>
                  </div>
                  <p className="font-editorial text-xl text-[var(--at-ink)]">
                    {entry.outfitTitle}
                  </p>
                  <p className="text-[13px] text-[var(--at-ink-secondary)] mt-1 leading-relaxed">
                    {entry.reflection}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onDeleteJournal(entry.id)}
                  aria-label="Delete reflection"
                  className="p-2 text-[var(--at-ink-muted)] hover:text-[var(--at-danger)]"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'insights' && (
        <div className="space-y-4">
          <div className="rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-5">
            <p className="font-archive text-[10px] tracking-[0.18em] uppercase text-[var(--at-accent)] mb-1">
              Signature Rotation
            </p>
            <h3 className="font-editorial text-2xl text-[var(--at-ink)] mb-3">
              Most Reached-For Pieces
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {insights.mostLoved.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)]/60 p-3 text-center"
                >
                  <img
                    src={item.thumbnailDataUrl || item.imageDataUrl}
                    alt={item.name}
                    loading="lazy"
                    decoding="async"
                    className="h-20 mx-auto object-contain mb-2"
                  />
                  <p className="text-[12px] font-medium text-[var(--at-ink)] line-clamp-1">
                    {item.name}
                  </p>
                  <p className="font-archive text-[10px] text-[var(--at-ink-muted)] mt-0.5">
                    Worn {item.wearCount}x
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-5">
            <p className="font-archive text-[10px] tracking-[0.18em] uppercase text-[var(--at-gold)] mb-1">
              Waiting To Be Styled
            </p>
            <h3 className="font-editorial text-2xl text-[var(--at-ink)] mb-3">
              Unworn Gems in Your Archive
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {insights.unwornGems.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)]/60 p-3 text-center flex flex-col justify-between"
                >
                  <div>
                    <img
                      src={item.thumbnailDataUrl || item.imageDataUrl}
                      alt={item.name}
                      loading="lazy"
                      decoding="async"
                      className="h-20 mx-auto object-contain mb-2"
                    />
                    <p className="text-[12px] font-medium text-[var(--at-ink)] line-clamp-1">
                      {item.name}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStyleAroundItem(item.id)}
                    className="mt-2 min-h-[32px] w-full rounded-xl bg-[var(--at-accent-soft)] text-[11px] font-medium text-[var(--at-ink)] flex items-center justify-center gap-1"
                  >
                    <Wand2 className="w-3 h-3 text-[var(--at-accent)]" />
                    <span>Style Gem</span>
                  </button>
                </div>
              ))}
            </div>
          </div>

          {insights.pricedItems.length > 0 && (
            <div className="rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-5">
              <p className="font-archive text-[10px] tracking-[0.18em] uppercase text-[var(--at-accent)] mb-1">
                Mindful Wardrobe Value
              </p>
              <h3 className="font-editorial text-2xl text-[var(--at-ink)] mb-3">
                Lowest Cost-Per-Wear
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {insights.pricedItems.map(({ item, cpw }) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)]/60 p-3 text-center"
                  >
                    <img
                      src={item.thumbnailDataUrl || item.imageDataUrl}
                      alt={item.name}
                      loading="lazy"
                      decoding="async"
                      className="h-20 mx-auto object-contain mb-2"
                    />
                    <p className="text-[12px] font-medium text-[var(--at-ink)] line-clamp-1">
                      {item.name}
                    </p>
                    <p className="font-archive text-[10px] text-[var(--at-accent)] mt-0.5">
                      {item.wearCount === 0
                        ? `${cpw.toFixed(0)} · unworn`
                        : `${cpw.toFixed(2)} / wear (${item.wearCount}x)`}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {insights.moodCorrelations.length > 0 && (
            <div className="rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-5">
              <p className="font-archive text-[10px] tracking-[0.18em] uppercase text-[var(--at-accent)] mb-1">
                Enclothed Cognition Data
              </p>
              <h3 className="font-editorial text-2xl text-[var(--at-ink)] mb-1">
                Mood &amp; Ease Correlations
              </h3>
              <p className="text-[12px] text-[var(--at-ink-muted)] mb-3">
                Average ease score (out of 5) across your {journal.length} journal reflections
                {insights.anchorCount > 0
                  ? ` · ${insights.anchorCount} Anchor Look${insights.anchorCount === 1 ? '' : 's'} saved`
                  : ''}
                .
              </p>
              <div className="space-y-2.5">
                {insights.moodCorrelations.map((row) => (
                  <div key={row.moodId} className="space-y-1">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-medium text-[var(--at-ink)]">{row.label}</span>
                      <span className="font-archive text-[10px] text-[var(--at-accent)]">
                        {row.avg.toFixed(1)} / 5 ({row.count}{' '}
                        {row.count === 1 ? 'log' : 'logs'})
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--at-bg)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--at-accent)] transition-all"
                        style={{ width: `${Math.min(100, (row.avg / 5) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
