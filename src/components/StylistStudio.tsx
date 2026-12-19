'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import {
  Clock,
  CloudRain,
  Columns2,
  History,
  Pin,
  Sparkles,
  SunMedium,
  Wand2,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { useBackgroundJobs } from '@/components/BackgroundJobsProvider';
import { CompareLooksModal } from '@/components/CompareLooksModal';
import { DotsWaveLoader } from '@/components/DotsWaveLoader';
import { OutfitSpreadCard } from '@/components/OutfitSpreadCard';
import {
  generateLocalStyledOutfits,
  getTimeGreeting,
  PSYCH_MOODS,
} from '@/lib/fashion-brain';
import type {
  AtelierProfile,
  CuratedOutfit,
  PsychMoodId,
  WardrobeItem,
  WeatherSnapshot,
} from '@/types/atelier';

interface StylistStudioProps {
  profile: AtelierProfile;
  items: WardrobeItem[];
  itemsById: Map<string, WardrobeItem>;
  generatedOutfits: CuratedOutfit[];
  anchorItemId?: string | null;
  onClearAnchor: () => void;
  onUpdateProfile: (next: AtelierProfile) => void;
  onSetGeneratedOutfits: (outfits: CuratedOutfit[]) => void;
  onSaveToggle: (outfit: CuratedOutfit) => void;
  onMarkWorn: (outfit: CuratedOutfit) => void;
  onUpdateOutfit: (outfit: CuratedOutfit) => void;
  onOpenSettings: () => void;
}

const OCCASION_SUGGESTIONS = [
  '9am neuropsych lecture & library afternoon',
  'Seminar presentation — calm & sharp',
  'Iced coffee with friends in sunny weather',
  'Rainy walk & quiet bookstore run',
  'Evening dinner — soft & effortless',
];

export function StylistStudio({
  profile,
  items,
  itemsById,
  generatedOutfits,
  anchorItemId,
  onClearAnchor,
  onUpdateProfile,
  onSetGeneratedOutfits,
  onSaveToggle,
  onMarkWorn,
  onUpdateOutfit,
  onOpenSettings,
}: StylistStudioProps) {
  const [prompt, setPrompt] = useState('');
  const [recentPrompts, setRecentPrompts] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const saved = localStorage.getItem('atelier_mk_recent_prompts');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.slice(0, 6);
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  });
  const [mood, setMood] = useState<PsychMoodId>('quiet-focus');
  const [loading, setLoading] = useState(false);
  const [engineBadge, setEngineBadge] = useState<string | null>(null);
  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [showCompare, setShowCompare] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState<number | null>(null);
  const quickReadyIdxRef = useRef(0);
  const { startJob, finishJob } = useBackgroundJobs();

  useEffect(() => {
    if (timerSeconds === null || timerSeconds <= 0) return;
    const id = setTimeout(() => setTimerSeconds((s) => (s !== null ? s - 1 : null)), 1000);
    return () => clearTimeout(id);
  }, [timerSeconds]);

  function handleQuickReady() {
    if (items.length === 0) return;
    const cleanFavs = items.filter((i) => !i.inLaundry && i.favorite);
    const nextIdx = cleanFavs.length > 0 ? quickReadyIdxRef.current % cleanFavs.length : 0;
    quickReadyIdxRef.current += 1;
    const preferredAnchor =
      anchorItem?.id ?? (cleanFavs.length > 0 ? cleanFavs[nextIdx].id : undefined);
    const local = generateLocalStyledOutfits({
      items,
      prompt: 'Quick morning class — effortless, walkable, ready in 2 minutes',
      mood: 'effortless-offduty',
      displayName: profile.displayName,
      stylistName: profile.stylistName,
      preferredMetals: profile.preferredMetals,
      colorSeason: profile.colorSeason,
      stylistPersona: profile.stylistPersona,
      repeatProtectionDays: profile.repeatProtectionDays ?? 0,
      anchorItemId: preferredAnchor,
      weather,
      count: 2,
    });
    onSetGeneratedOutfits(local);
    setEngineBadge(`${profile.stylistName} · Quick Ready (Instant Offline)`);
    setTimerSeconds(60);
  }

  const anchorItem = anchorItemId ? itemsById.get(anchorItemId) : undefined;

  useEffect(() => {
    let active = true;
    const city = profile.campusOrCity?.trim();
    if (!city || city.toLowerCase() === 'campus & city') return;
    fetch(`/api/weather?city=${encodeURIComponent(city)}`)
      .then((r) => r.json())
      .then((d) => {
        if (active && d?.available && d.weather) {
          setWeather(d.weather as WeatherSnapshot);
        } else if (active) {
          setWeather(null);
        }
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, [profile.campusOrCity]);

  function rememberPrompt(text: string) {
    const clean = text.trim();
    if (!clean) return;
    setRecentPrompts((prev) => {
      const next = [clean, ...prev.filter((p) => p.toLowerCase() !== clean.toLowerCase())].slice(
        0,
        6
      );
      try {
        localStorage.setItem('atelier_mk_recent_prompts', JSON.stringify(next));
      } catch {
        // Ignore storage quota
      }
      return next;
    });
  }

  async function handleCompose(customPrompt?: string) {
    if (items.length === 0) return;
    const finalPrompt = customPrompt ?? prompt;
    if (customPrompt !== undefined) setPrompt(customPrompt);
    rememberPrompt(finalPrompt);

    try {
      setLoading(true);
      startJob({
        id: 'stylist_compose',
        label: `${profile.stylistName} is styling your day`,
        sublabel: 'Feel free to browse your closet while pulling looks',
      });
      const res = await fetch('/api/stylist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: items.map((i) => ({
            ...i,
            // Do not send heavy image strings to the text reasoning route
            imageDataUrl: '',
            thumbnailDataUrl: '',
          })),
          prompt: finalPrompt,
          mood,
          displayName: profile.displayName,
          stylistName: profile.stylistName,
          preferredMetals: profile.preferredMetals,
          colorSeason: profile.colorSeason,
          stylistPersona: profile.stylistPersona,
          repeatProtectionDays: profile.repeatProtectionDays ?? 0,
          anchorItemId: anchorItem?.id,
          weather,
          apiKeyOverride: profile.geminiApiKeyOverride,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.outfits) && data.outfits.length > 0) {
          onSetGeneratedOutfits(data.outfits);
          setEngineBadge(
            data.source && data.source.startsWith('gemini')
              ? `${profile.stylistName} · ${data.source}`
              : `${profile.stylistName} · Atelier Local Engine`
          );
          finishJob('stylist_compose', {
            label: `${data.outfits.length} looks ready`,
            sublabel: `Styled by ${profile.stylistName}`,
          });
          return;
        }
      }

      // Client-side offline safety net
      const local = generateLocalStyledOutfits({
        items,
        prompt: finalPrompt,
        mood,
        displayName: profile.displayName,
        stylistName: profile.stylistName,
        preferredMetals: profile.preferredMetals,
        colorSeason: profile.colorSeason,
        stylistPersona: profile.stylistPersona,
        repeatProtectionDays: profile.repeatProtectionDays ?? 0,
        anchorItemId: anchorItem?.id,
        weather,
        count: 2,
      });
      onSetGeneratedOutfits(local);
      setEngineBadge(`${profile.stylistName} · Atelier Offline Engine`);
      finishJob('stylist_compose', {
        label: `${local.length} looks ready`,
        sublabel: 'Atelier Offline Engine',
      });
    } catch {
      const local = generateLocalStyledOutfits({
        items,
        prompt: finalPrompt,
        mood,
        displayName: profile.displayName,
        stylistName: profile.stylistName,
        preferredMetals: profile.preferredMetals,
        colorSeason: profile.colorSeason,
        stylistPersona: profile.stylistPersona,
        repeatProtectionDays: profile.repeatProtectionDays ?? 0,
        anchorItemId: anchorItem?.id,
        weather,
        count: 2,
      });
      onSetGeneratedOutfits(local);
      setEngineBadge(`${profile.stylistName} · Atelier Offline Engine`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Greeting + Curator Note */}
      <section className="rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-5 sm:p-7">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="font-archive text-[10px] tracking-[0.18em] uppercase text-[var(--at-accent)]">
            {profile.stylistName} · Private Stylist
          </span>
          <button
            type="button"
            onClick={onOpenSettings}
            title="Set your city in Personalize for live weather"
            className="font-archive text-[10px] tracking-[0.14em] uppercase text-[var(--at-ink-muted)] hover:text-[var(--at-accent)] flex items-center gap-1.5 transition-colors"
          >
            {weather?.isRainy ? (
              <CloudRain className="w-3.5 h-3.5 text-[var(--at-accent)]" strokeWidth={1.5} />
            ) : (
              <SunMedium className="w-3.5 h-3.5 text-[var(--at-gold)]" strokeWidth={1.5} />
            )}
            <span>{weather ? `${weather.city} · ${weather.summary}` : profile.campusOrCity}</span>
          </button>
        </div>

        <h2 className="font-editorial text-3xl sm:text-4xl font-medium text-[var(--at-ink)] tracking-tight leading-tight">
          {getTimeGreeting(profile.displayName)}.
        </h2>
        <p className="mt-1.5 text-[14px] text-[var(--at-ink-secondary)] leading-relaxed">
          Tell me where you are headed or how you want to feel, and I will compose looks from
          your actual closet—complete with jewelry, shoes, and bags.
        </p>

        {weather?.layerAlert && (
          <div className="mt-3 rounded-2xl border border-[var(--at-border)] bg-[var(--at-surface-soft)]/70 px-3.5 py-2 flex items-center gap-2 text-[12px] text-[var(--at-ink-secondary)]">
            <Wind className="w-3.5 h-3.5 text-[var(--at-accent)] shrink-0" strokeWidth={1.6} />
            <span>{weather.layerAlert}</span>
          </div>
        )}

        {profile.curatorNote?.trim() && (
          <div className="mt-4 rounded-2xl border border-[var(--at-border)] bg-[var(--at-accent-soft)]/50 px-4 py-3">
            <p className="font-archive text-[9px] tracking-[0.18em] uppercase text-[var(--at-accent)] mb-0.5">
              Note From Your Brother
            </p>
            <p className="text-[13px] text-[var(--at-ink-secondary)] leading-relaxed">
              {profile.curatorNote}
            </p>
          </div>
        )}

        {/* Natural Occasion Prompt */}
        <div className="mt-5 space-y-3">
          <label
            htmlFor="atelier-occasion-input"
            className="block font-archive text-[10px] tracking-[0.16em] uppercase text-[var(--at-ink-muted)]"
          >
            What is today asking of you?
          </label>
          <textarea
            id="atelier-occasion-input"
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. Morning psych lecture, then iced matcha with friends, a bit breezy..."
            className="w-full rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)] px-4 py-3 text-[16px] sm:text-[14px] text-[var(--at-ink)] placeholder:text-[var(--at-ink-muted)] focus:outline-none focus:border-[var(--at-accent)] resize-none"
          />

          {recentPrompts.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-archive text-[9px] tracking-[0.16em] uppercase text-[var(--at-ink-muted)] flex items-center gap-1">
                  <History className="w-3 h-3 text-[var(--at-accent)]" />
                  <span>Recent</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRecentPrompts([]);
                    try {
                      localStorage.removeItem('atelier_mk_recent_prompts');
                    } catch {
                      // Ignore
                    }
                  }}
                  className="text-[11px] text-[var(--at-ink-muted)] hover:text-[var(--at-ink)] flex items-center gap-0.5"
                >
                  <X className="w-3 h-3" />
                  <span>Clear</span>
                </button>
              </div>
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {recentPrompts.map((rp) => (
                  <button
                    key={rp}
                    type="button"
                    onClick={() => setPrompt(rp)}
                    className="shrink-0 min-h-[36px] px-3 rounded-full border border-[var(--at-accent)]/40 bg-[var(--at-accent-soft)]/50 hover:border-[var(--at-accent)] text-[12px] text-[var(--at-ink)] transition-colors"
                  >
                    {rp}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Quick Occasion Suggestions */}
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            {OCCASION_SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setPrompt(s)}
                className="shrink-0 min-h-[36px] px-3 rounded-full border border-[var(--at-border)] bg-[var(--at-surface-soft)]/60 hover:border-[var(--at-accent)] text-[12px] text-[var(--at-ink-secondary)] transition-colors"
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Enclothed Cognition Mood Selector */}
        <div className="mt-5">
          <p className="font-archive text-[10px] tracking-[0.16em] uppercase text-[var(--at-ink-muted)] mb-2">
            Enclothed Cognition · Intended State of Mind
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {PSYCH_MOODS.map((m) => {
              const active = mood === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMood(m.id)}
                  className={`min-h-[48px] text-left rounded-2xl border px-3.5 py-2.5 transition-all duration-200 ${
                    active
                      ? 'border-[var(--at-accent)] bg-[var(--at-accent-soft)] text-[var(--at-ink)]'
                      : 'border-[var(--at-border)] bg-[var(--at-bg)]/60 text-[var(--at-ink-secondary)] hover:border-[var(--at-border-strong)]'
                  }`}
                >
                  <span className="block text-[13px] font-medium leading-tight">
                    {m.label}
                  </span>
                  <span className="block text-[11px] text-[var(--at-ink-muted)] mt-0.5 line-clamp-1">
                    {m.cognitiveCue}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Pinned Anchor Piece ("Style Around This Piece") */}
        {anchorItem && (
          <div className="mt-4 rounded-2xl border border-[var(--at-accent)] bg-[var(--at-accent-soft)]/55 px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={anchorItem.thumbnailDataUrl || anchorItem.imageDataUrl}
                alt={anchorItem.name}
                className="w-10 h-10 object-contain rounded-lg bg-[var(--at-surface)] border border-[var(--at-border)] shrink-0"
              />
              <div className="min-w-0">
                <p className="font-archive text-[9px] tracking-[0.16em] uppercase text-[var(--at-accent)] flex items-center gap-1">
                  <Pin className="w-3 h-3" />
                  <span>Styling Around This Piece</span>
                </p>
                <p className="text-[13px] font-medium text-[var(--at-ink)] truncate">
                  {anchorItem.name}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClearAnchor}
              aria-label="Clear pinned piece"
              className="min-h-[36px] min-w-[36px] rounded-full border border-[var(--at-border)] bg-[var(--at-surface)] flex items-center justify-center text-[var(--at-ink-secondary)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Primary CTA + Repeat Guard */}
        <div className="mt-4 flex items-center justify-between gap-2 text-[11px] text-[var(--at-ink-muted)]">
          <span>
            {items.filter((i) => i.inLaundry).length > 0
              ? `${items.filter((i) => i.inLaundry).length} in laundry excluded`
              : 'All clean pieces available'}
          </span>
          <div className="flex items-center gap-1">
            <span className="font-archive text-[9px] uppercase tracking-[0.12em]">
              No Repeats:
            </span>
            {[0, 3, 5].map((days) => (
              <button
                key={days}
                type="button"
                onClick={() =>
                  onUpdateProfile({ ...profile, repeatProtectionDays: days })
                }
                className={`px-2 py-0.5 rounded-full border text-[10px] font-medium transition-colors ${
                  (profile.repeatProtectionDays ?? 0) === days
                    ? 'bg-[var(--at-accent)] border-[var(--at-accent)] text-[var(--at-accent-ink)]'
                    : 'border-[var(--at-border)] text-[var(--at-ink-secondary)]'
                }`}
              >
                {days === 0 ? 'Off' : `${days}d`}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 flex items-center gap-2.5">
          <button
            type="button"
            disabled={loading || items.length === 0}
            onClick={() => handleCompose()}
            className="flex-1 min-h-[50px] rounded-2xl bg-[var(--at-accent)] hover:bg-[var(--at-accent-hover)] text-[var(--at-accent-ink)] text-[14px] font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            {loading ? (
              <>
                <DotsWaveLoader variant="compact" />
                <span>{profile.stylistName} is pulling pieces...</span>
              </>
            ) : (
              <>
                <Wand2 className="w-4 h-4" strokeWidth={1.5} />
                <span>Style My Outfit</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={loading || items.length === 0}
            onClick={handleQuickReady}
            title="Overslept? Instant 2-minute offline outfit"
            className="min-h-[50px] px-3.5 rounded-2xl border border-[var(--at-border)] bg-[var(--at-surface-soft)]/70 hover:border-[var(--at-accent)] text-[var(--at-ink)] text-[13px] font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <Zap className="w-4 h-4 text-[var(--at-accent)]" strokeWidth={1.6} />
            <span className="hidden sm:inline">Quick Ready</span>
          </button>

          <button
            type="button"
            disabled={loading || items.length === 0}
            onClick={() =>
              handleCompose(
                OCCASION_SUGGESTIONS[Math.floor(Math.random() * OCCASION_SUGGESTIONS.length)]
              )
            }
            title="Surprise Me"
            className="min-h-[50px] px-3.5 rounded-2xl border border-[var(--at-border)] bg-[var(--at-surface-soft)]/70 hover:border-[var(--at-accent)] text-[var(--at-ink)] text-[13px] font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4 text-[var(--at-gold)]" strokeWidth={1.5} />
            <span className="hidden sm:inline">Surprise</span>
          </button>
        </div>
      </section>

      {/* Curated Outfits Feed */}
      {generatedOutfits.length > 0 ? (
        <section className="space-y-5">
          <div className="flex items-center justify-between gap-2 px-1">
            <div>
              <h3 className="font-editorial text-2xl font-medium text-[var(--at-ink)]">
                Curated For You
              </h3>
              {engineBadge && (
                <span className="font-archive text-[10px] tracking-[0.14em] uppercase text-[var(--at-ink-muted)]">
                  {engineBadge}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setTimerSeconds((prev) => (prev === null || prev === 0 ? 60 : null))
                }
                title="Calm 60-second morning decision timer"
                className={`min-h-[38px] px-3 rounded-full border text-[12px] font-medium flex items-center gap-1.5 transition-colors ${
                  timerSeconds !== null && timerSeconds > 0
                    ? 'border-[var(--at-accent)] bg-[var(--at-accent-soft)] text-[var(--at-ink)]'
                    : timerSeconds === 0
                      ? 'border-[var(--at-accent)] bg-[var(--at-accent)] text-[var(--at-accent-ink)]'
                      : 'border-[var(--at-border)] bg-[var(--at-surface)] hover:border-[var(--at-accent)] text-[var(--at-ink-secondary)]'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>
                  {timerSeconds === null
                    ? '60s Timer'
                    : timerSeconds === 0
                      ? 'Sealed for today'
                      : `${timerSeconds}s`}
                </span>
              </button>
              {generatedOutfits.length >= 2 && (
                <button
                  type="button"
                  onClick={() => setShowCompare(true)}
                  className="min-h-[38px] px-3.5 rounded-full border border-[var(--at-border)] bg-[var(--at-surface)] hover:border-[var(--at-accent)] text-[12px] font-medium text-[var(--at-ink)] flex items-center gap-1.5"
                >
                  <Columns2 className="w-3.5 h-3.5 text-[var(--at-accent)]" />
                  <span>Compare Looks</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-5">
            {generatedOutfits.map((outfit) => (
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
            ))}
          </div>
        </section>
      ) : (
        <section className="rounded-3xl border border-dashed border-[var(--at-border-strong)] bg-[var(--at-surface)]/70 p-8 text-center">
          <p className="font-editorial text-2xl text-[var(--at-ink)] mb-1.5">
            Ready when you are, {profile.displayName}
          </p>
          <p className="text-[13px] text-[var(--at-ink-secondary)] max-w-md mx-auto">
            Pick a mood above or describe your day, then tap <strong>Style My Outfit</strong>{' '}
            to see tailored combinations from your {items.length} archived pieces.
          </p>
        </section>
      )}

      <AnimatePresence>
        {showCompare && generatedOutfits.length >= 2 && (
          <CompareLooksModal
            lookA={generatedOutfits[0]}
            lookB={generatedOutfits[1]}
            itemsById={itemsById}
            onPickLook={(chosen) => onMarkWorn(chosen)}
            onClose={() => setShowCompare(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
