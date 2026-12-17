'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Download,
  KeyRound,
  Lock,
  Palette,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { COLOR_SEASONS, STYLIST_PERSONAS } from '@/lib/fashion-brain';
import { processUploadedImage } from '@/lib/image-utils';
import {
  exportAtelierBackup,
  importAtelierBackup,
  isCloudSyncConfigured,
  pullWorkspaceFromSupabase,
  pushWorkspaceToSupabase,
} from '@/lib/storage';
import { ATELIER_THEMES } from '@/lib/themes';
import type {
  AtelierBackupPayload,
  AtelierProfile,
  ColorSeasonId,
  MetalTone,
  ReferencePhotoProfile,
  StylistPersonaId,
  ThemeId,
} from '@/types/atelier';

interface CuratorSettingsSheetProps {
  profile: AtelierProfile;
  onUpdateProfile: (next: AtelierProfile) => void;
  onRestoreBackup: () => Promise<void>;
  onRestoreSamples: () => Promise<void>;
  onClose: () => void;
}

const METAL_OPTIONS: Array<{ id: MetalTone; label: string }> = [
  { id: 'gold', label: 'Warm Gold' },
  { id: 'pearl', label: 'Freshwater Pearl' },
  { id: 'silver', label: 'Cool Silver' },
  { id: 'rose-gold', label: 'Rose Gold' },
];

export function CuratorSettingsSheet({
  profile,
  onUpdateProfile,
  onRestoreBackup,
  onRestoreSamples,
  onClose,
}: CuratorSettingsSheetProps) {
  const [section, setSection] = useState<'personal' | 'curator'>('personal');
  const [pinInput, setPinInput] = useState('');
  const [curatorUnlocked, setCuratorUnlocked] = useState(false);
  const [pinError, setPinError] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [health, setHealth] = useState<{
    geminiConfigured: boolean;
    hfConfigured: boolean;
    supabaseConfigured: boolean;
  } | null>(null);

  const bodyPhotoRef = useRef<HTMLInputElement>(null);
  const backupImportRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setHealth(d))
      .catch(() => null);
  }, []);

  function toggleMetal(metal: MetalTone) {
    const exists = profile.preferredMetals.includes(metal);
    const next = exists
      ? profile.preferredMetals.filter((m) => m !== metal)
      : [...profile.preferredMetals, metal];
    onUpdateProfile({ ...profile, preferredMetals: next });
  }

  const [poseLabelInput, setPoseLabelInput] = useState('Full-Body Pose');

  const refPhotos: ReferencePhotoProfile[] =
    profile.referencePhotos && profile.referencePhotos.length > 0
      ? profile.referencePhotos
      : profile.bodyPhotoDataUrl
        ? [{ id: 'primary', label: 'Primary Pose', dataUrl: profile.bodyPhotoDataUrl }]
        : [];

  async function handleBodyPhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const processed = await processUploadedImage(file, 960);
      const newEntry: ReferencePhotoProfile = {
        id: `pose_${Date.now()}`,
        label: poseLabelInput.trim() || `Pose ${refPhotos.length + 1}`,
        dataUrl: processed.fullDataUrl,
      };
      const nextList = [newEntry, ...refPhotos].slice(0, 4);
      onUpdateProfile({
        ...profile,
        bodyPhotoDataUrl: processed.fullDataUrl,
        referencePhotos: nextList,
      });
      setPoseLabelInput(`Pose ${nextList.length + 1}`);
      setStatusMsg('Personal Try-On pose added (stored privately on device).');
    } catch {
      setStatusMsg('Could not process photo. Try a standard JPEG or PNG.');
    }
    e.target.value = '';
  }

  function handleDeletePose(id: string) {
    const nextList = refPhotos.filter((p) => p.id !== id);
    onUpdateProfile({
      ...profile,
      referencePhotos: nextList,
      bodyPhotoDataUrl: nextList[0]?.dataUrl,
    });
  }

  async function handleExportBackup() {
    const payload = await exportAtelierBackup();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `atelier-mk-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('Full Atelier backup downloaded.');
  }

  async function handleImportBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as AtelierBackupPayload;
      if (!Array.isArray(parsed.items)) throw new Error('Invalid backup file');
      await importAtelierBackup(parsed);
      await onRestoreBackup();
      setStatusMsg('Backup restored cleanly.');
    } catch {
      setStatusMsg('Invalid backup JSON file.');
    }
    e.target.value = '';
  }

  async function handleCloudPush() {
    try {
      setSyncBusy(true);
      const ts = await pushWorkspaceToSupabase(profile);
      onUpdateProfile({ ...profile, lastSyncedAt: ts });
      setStatusMsg('Wardrobe & notes pushed to cloud.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Cloud push failed.');
    } finally {
      setSyncBusy(false);
    }
  }

  async function handleCloudPull() {
    try {
      setSyncBusy(true);
      await pullWorkspaceFromSupabase(profile);
      await onRestoreBackup();
      setStatusMsg('Latest wardrobe pulled from cloud.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Cloud pull failed.');
    } finally {
      setSyncBusy(false);
    }
  }

  function handleUnlockCurator(e: React.FormEvent) {
    e.preventDefault();
    if (pinInput.trim() === (profile.curatorPin || '1999')) {
      setCuratorUnlocked(true);
      setPinError(false);
    } else {
      setPinError(true);
    }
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
        className="w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] max-h-[88dvh] overflow-y-auto no-scrollbar space-y-5"
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <p className="font-archive text-[10px] tracking-[0.18em] uppercase text-[var(--at-accent)]">
              Customization &amp; Control
            </p>
            <h3 className="font-editorial text-2xl font-medium text-[var(--at-ink)]">
              {profile.atelierTitle} Settings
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
            onClick={() => setSection('personal')}
            className={`flex-1 min-h-[40px] rounded-xl text-[12px] font-medium flex items-center justify-center gap-1.5 ${
              section === 'personal'
                ? 'bg-[var(--at-accent)] text-[var(--at-accent-ink)]'
                : 'text-[var(--at-ink-secondary)]'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>Personalize</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('curator')}
            className={`flex-1 min-h-[40px] rounded-xl text-[12px] font-medium flex items-center justify-center gap-1.5 ${
              section === 'curator'
                ? 'bg-[var(--at-accent)] text-[var(--at-accent-ink)]'
                : 'text-[var(--at-ink-secondary)]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Brother&apos;s Curator Console</span>
          </button>
        </div>

        {statusMsg && (
          <div className="rounded-2xl bg-[var(--at-accent-soft)] px-4 py-2.5 text-[12px] text-[var(--at-ink)] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[var(--at-accent)] shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {section === 'personal' ? (
          <div className="space-y-5">
            {/* Theme Picker */}
            <div>
              <p className="font-archive text-[10px] uppercase tracking-[0.16em] text-[var(--at-ink-muted)] mb-2">
                Paper &amp; Palette Aesthetic
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(Object.keys(ATELIER_THEMES) as ThemeId[]).map((id) => {
                  const t = ATELIER_THEMES[id];
                  const active = profile.themeId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onUpdateProfile({ ...profile, themeId: id })}
                      className={`text-left rounded-2xl border p-3.5 transition-all ${
                        active
                          ? 'border-[var(--at-accent)] bg-[var(--at-accent-soft)]/50'
                          : 'border-[var(--at-border)] bg-[var(--at-bg)]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[13px] font-medium text-[var(--at-ink)]">
                          {t.name}
                        </span>
                        <span className="flex items-center gap-1">
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-black/15"
                            style={{ backgroundColor: t.colors.bg }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-black/15"
                            style={{ backgroundColor: t.colors.accent }}
                          />
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--at-ink-muted)]">{t.subtitle}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Identity & Stylist */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-archive text-[10px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)] mb-1">
                  Your Name
                </label>
                <input
                  value={profile.displayName}
                  onChange={(e) =>
                    onUpdateProfile({ ...profile, displayName: e.target.value })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-[var(--at-border)] bg-[var(--at-bg)] px-3.5 text-[13px]"
                />
              </div>
              <div>
                <label className="block font-archive text-[10px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)] mb-1">
                  Stylist Name
                </label>
                <input
                  value={profile.stylistName}
                  onChange={(e) =>
                    onUpdateProfile({ ...profile, stylistName: e.target.value })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-[var(--at-border)] bg-[var(--at-bg)] px-3.5 text-[13px]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-archive text-[10px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)] mb-1">
                  City (Enables Live Weather Styling)
                </label>
                <input
                  value={profile.campusOrCity}
                  onChange={(e) =>
                    onUpdateProfile({ ...profile, campusOrCity: e.target.value })
                  }
                  placeholder="e.g. Delhi, Mumbai, London, Toronto"
                  className="w-full min-h-[44px] rounded-xl border border-[var(--at-border)] bg-[var(--at-bg)] px-3.5 text-[13px]"
                />
              </div>
            </div>

            {/* Stylist Persona */}
            <div>
              <p className="font-archive text-[10px] uppercase tracking-[0.16em] text-[var(--at-ink-muted)] mb-2">
                {profile.stylistName}&apos;s Voice &amp; Persona
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {STYLIST_PERSONAS.map((persona) => {
                  const active = (profile.stylistPersona ?? 'gentle-mentor') === persona.id;
                  return (
                    <button
                      key={persona.id}
                      type="button"
                      onClick={() =>
                        onUpdateProfile({
                          ...profile,
                          stylistPersona: persona.id as StylistPersonaId,
                        })
                      }
                      className={`text-left rounded-2xl border p-3 transition-colors ${
                        active
                          ? 'border-[var(--at-accent)] bg-[var(--at-accent-soft)]/50'
                          : 'border-[var(--at-border)] bg-[var(--at-bg)]/60'
                      }`}
                    >
                      <span className="block text-[12px] font-medium text-[var(--at-ink)]">
                        {persona.label}
                      </span>
                      <span className="block text-[10px] text-[var(--at-ink-muted)] mt-0.5">
                        {persona.tagline}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Color Season & Undertone */}
            <div>
              <p className="font-archive text-[10px] uppercase tracking-[0.16em] text-[var(--at-ink-muted)] mb-2">
                Color Season &amp; Undertone
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {COLOR_SEASONS.map((season) => {
                  const active = (profile.colorSeason ?? 'auto') === season.id;
                  return (
                    <button
                      key={season.id}
                      type="button"
                      onClick={() =>
                        onUpdateProfile({
                          ...profile,
                          colorSeason: season.id as ColorSeasonId,
                        })
                      }
                      className={`text-left rounded-2xl border p-2.5 transition-colors ${
                        active
                          ? 'border-[var(--at-accent)] bg-[var(--at-accent-soft)]/50'
                          : 'border-[var(--at-border)] bg-[var(--at-bg)]/60'
                      }`}
                    >
                      <div className="flex items-center gap-1 mb-1">
                        {season.swatches.map((hex, i) => (
                          <span
                            key={i}
                            className="w-3 h-3 rounded-full border border-black/15"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      <span className="block text-[12px] font-medium text-[var(--at-ink)]">
                        {season.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Preferred Jewelry Metals */}
            <div>
              <p className="font-archive text-[10px] uppercase tracking-[0.16em] text-[var(--at-ink-muted)] mb-2">
                Preferred Jewelry Metals
              </p>
              <div className="flex flex-wrap gap-2">
                {METAL_OPTIONS.map((m) => {
                  const selected = profile.preferredMetals.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleMetal(m.id)}
                      className={`min-h-[38px] px-3.5 rounded-full border text-[12px] font-medium transition-colors ${
                        selected
                          ? 'bg-[var(--at-accent)] border-[var(--at-accent)] text-[var(--at-accent-ink)]'
                          : 'border-[var(--at-border)] text-[var(--at-ink-secondary)]'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Multi-Reference Virtual Try-On Poses */}
            <div className="rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)]/70 p-4 space-y-3">
              <div>
                <p className="text-[13px] font-medium text-[var(--at-ink)]">
                  Virtual Try-On Reference Poses ({refPhotos.length}/4)
                </p>
                <p className="text-[11px] text-[var(--at-ink-muted)]">
                  Save multiple poses (mirror, standing, purse pose) and switch anytime in Try-On.
                </p>
              </div>

              {refPhotos.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {refPhotos.map((pose) => (
                    <div
                      key={pose.id}
                      className="relative rounded-xl border border-[var(--at-border)] bg-[var(--at-surface)] p-1.5 text-center"
                    >
                      <button
                        type="button"
                        onClick={() => handleDeletePose(pose.id)}
                        aria-label={`Remove ${pose.label}`}
                        className="absolute top-1 right-1 w-6 h-6 rounded-full bg-[var(--at-surface)] border border-[var(--at-border)] flex items-center justify-center text-[var(--at-danger)]"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                      <img
                        src={pose.dataUrl}
                        alt={pose.label}
                        className="w-full h-24 object-cover rounded-lg mb-1"
                      />
                      <p className="text-[10px] font-medium text-[var(--at-ink)] truncate">
                        {pose.label}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <input
                ref={bodyPhotoRef}
                type="file"
                accept="image/*"
                onChange={handleBodyPhotoUpload}
                className="hidden"
              />
              <div className="flex items-center gap-2">
                <input
                  value={poseLabelInput}
                  onChange={(e) => setPoseLabelInput(e.target.value)}
                  placeholder="Pose label (e.g. Mirror Full-Body)"
                  className="flex-1 min-h-[40px] rounded-xl border border-[var(--at-border)] bg-[var(--at-surface)] px-3 text-[12px]"
                />
                <button
                  type="button"
                  onClick={() => bodyPhotoRef.current?.click()}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[var(--at-accent)] text-[var(--at-accent-ink)] text-[12px] font-medium flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Pose</span>
                </button>
              </div>
            </div>

            {/* iPhone Install Guide */}
            <div className="rounded-2xl border border-[var(--at-border)] bg-[var(--at-surface-soft)]/60 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--at-ink)]">
                <Smartphone className="w-4 h-4 text-[var(--at-accent)]" />
                <span>Add to iPhone Home Screen</span>
              </div>
              <p className="text-[12px] text-[var(--at-ink-secondary)] leading-relaxed">
                Open this link in <strong>Safari</strong> on iPhone → tap the{' '}
                <strong>Share</strong> button → choose{' '}
                <strong>Add to Home Screen</strong>. It launches full-screen like a native
                app for free.
              </p>
            </div>
          </div>
        ) : !curatorUnlocked ? (
          <form
            onSubmit={handleUnlockCurator}
            className="rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)]/80 p-6 text-center space-y-3"
          >
            <Lock className="w-7 h-7 mx-auto text-[var(--at-accent)]" strokeWidth={1.4} />
            <h4 className="font-editorial text-2xl text-[var(--at-ink)]">
              Brother&apos;s Curator Console
            </h4>
            <p className="text-[12px] text-[var(--at-ink-secondary)] max-w-sm mx-auto">
              Manage dedication notes, cloud sync, backups, and AI keys if anything needs
              troubleshooting. Default PIN is <span className="font-archive">1999</span> (you
              can change it inside).
            </p>
            <div className="flex items-center justify-center gap-2 max-w-xs mx-auto pt-1">
              <input
                type="password"
                inputMode="numeric"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Enter PIN"
                className="flex-1 min-h-[44px] rounded-xl border border-[var(--at-border)] bg-[var(--at-surface)] px-3.5 text-center text-[14px] tracking-widest"
              />
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-[var(--at-accent)] text-[var(--at-accent-ink)] text-[13px] font-medium"
              >
                Unlock
              </button>
            </div>
            {pinError && (
              <p className="text-[12px] text-[var(--at-danger)]">
                Incorrect PIN (default is 1999).
              </p>
            )}
          </form>
        ) : (
          <div className="space-y-5">
            {/* System Health */}
            <div className="rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)]/60 p-4">
              <p className="font-archive text-[10px] uppercase tracking-[0.16em] text-[var(--at-ink-muted)] mb-2">
                Connected Free Engines
              </p>
              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  {
                    label: 'Gemini Brain',
                    ok: Boolean(
                      health?.geminiConfigured || profile.geminiApiKeyOverride?.trim()
                    ),
                  },
                  {
                    label: 'Try-On GPU',
                    ok: true,
                    note: health?.hfConfigured ? 'Token Ready' : 'Public Free',
                  },
                  {
                    label: 'Cloud Sync',
                    ok: isCloudSyncConfigured(profile),
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl border border-[var(--at-border)] bg-[var(--at-surface)] p-2.5"
                  >
                    <p className="text-[11px] font-medium text-[var(--at-ink)]">{item.label}</p>
                    <p
                      className={`font-archive text-[10px] mt-0.5 ${
                        item.ok ? 'text-[var(--at-accent)]' : 'text-[var(--at-ink-muted)]'
                      }`}
                    >
                      {item.note || (item.ok ? 'Active' : 'Local Mode')}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Dedication & Live Note */}
            <div className="space-y-3">
              <div>
                <label className="block font-archive text-[10px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)] mb-1">
                  Live Note Shown On MK&apos;s Home Screen
                </label>
                <textarea
                  rows={2}
                  value={profile.curatorNote}
                  onChange={(e) =>
                    onUpdateProfile({ ...profile, curatorNote: e.target.value })
                  }
                  className="w-full rounded-xl border border-[var(--at-border)] bg-[var(--at-bg)] p-3 text-[13px]"
                />
              </div>
              <div>
                <label className="block font-archive text-[10px] uppercase tracking-[0.14em] text-[var(--at-ink-muted)] mb-1">
                  Welcome Splash Dedication
                </label>
                <textarea
                  rows={2}
                  value={profile.dedicationNote}
                  onChange={(e) =>
                    onUpdateProfile({ ...profile, dedicationNote: e.target.value })
                  }
                  className="w-full rounded-xl border border-[var(--at-border)] bg-[var(--at-bg)] p-3 text-[13px]"
                />
              </div>
            </div>

            {/* Optional Keys & Sync */}
            <div className="space-y-2.5 rounded-2xl border border-[var(--at-border)] bg-[var(--at-bg)]/60 p-4">
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--at-ink)]">
                <KeyRound className="w-3.5 h-3.5 text-[var(--at-accent)]" />
                <span>Optional Device Overrides (Usually set in Vercel Env)</span>
              </div>
              <input
                type="password"
                value={profile.geminiApiKeyOverride ?? ''}
                onChange={(e) =>
                  onUpdateProfile({ ...profile, geminiApiKeyOverride: e.target.value })
                }
                placeholder="Gemini Free API Key (optional)"
                className="w-full min-h-[40px] rounded-xl border border-[var(--at-border)] bg-[var(--at-surface)] px-3 text-[12px]"
              />
              <input
                type="password"
                value={profile.hfTokenOverride ?? ''}
                onChange={(e) =>
                  onUpdateProfile({ ...profile, hfTokenOverride: e.target.value })
                }
                placeholder="Hugging Face Free Token (optional)"
                className="w-full min-h-[40px] rounded-xl border border-[var(--at-border)] bg-[var(--at-surface)] px-3 text-[12px]"
              />
              <input
                value={profile.syncCode ?? ''}
                onChange={(e) =>
                  onUpdateProfile({ ...profile, syncCode: e.target.value })
                }
                placeholder="Private Sync Room Code (e.g. mk-atelier-2026)"
                className="w-full min-h-[40px] rounded-xl border border-[var(--at-border)] bg-[var(--at-surface)] px-3 text-[12px]"
              />
              <input
                value={profile.supabaseUrl ?? ''}
                onChange={(e) =>
                  onUpdateProfile({ ...profile, supabaseUrl: e.target.value })
                }
                placeholder="Supabase Project URL (optional)"
                className="w-full min-h-[40px] rounded-xl border border-[var(--at-border)] bg-[var(--at-surface)] px-3 text-[12px]"
              />
              <input
                type="password"
                value={profile.supabaseAnonKey ?? ''}
                onChange={(e) =>
                  onUpdateProfile({ ...profile, supabaseAnonKey: e.target.value })
                }
                placeholder="Supabase Anon Key (optional)"
                className="w-full min-h-[40px] rounded-xl border border-[var(--at-border)] bg-[var(--at-surface)] px-3 text-[12px]"
              />

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={syncBusy}
                  onClick={handleCloudPush}
                  className="min-h-[42px] rounded-xl border border-[var(--at-border)] bg-[var(--at-surface)] text-[12px] font-medium flex items-center justify-center gap-1.5"
                >
                  <CloudUpload className="w-3.5 h-3.5 text-[var(--at-accent)]" />
                  <span>Push to Cloud</span>
                </button>
                <button
                  type="button"
                  disabled={syncBusy}
                  onClick={handleCloudPull}
                  className="min-h-[42px] rounded-xl border border-[var(--at-border)] bg-[var(--at-surface)] text-[12px] font-medium flex items-center justify-center gap-1.5"
                >
                  <CloudDownload className="w-3.5 h-3.5 text-[var(--at-accent)]" />
                  <span>Pull from Cloud</span>
                </button>
              </div>
            </div>

            {/* Backup & Recovery */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleExportBackup}
                className="min-h-[44px] rounded-xl border border-[var(--at-border)] bg-[var(--at-surface-soft)]/70 text-[12px] font-medium flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Backup JSON</span>
              </button>

              <input
                ref={backupImportRef}
                type="file"
                accept="application/json"
                onChange={handleImportBackup}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => backupImportRef.current?.click()}
                className="min-h-[44px] rounded-xl border border-[var(--at-border)] bg-[var(--at-surface-soft)]/70 text-[12px] font-medium flex items-center justify-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Restore Backup</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  await onRestoreSamples();
                  setStatusMsg('Starter illustrated pieces restored.');
                }}
                className="min-h-[44px] rounded-xl border border-[var(--at-border)] text-[12px] font-medium flex items-center justify-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Restore Starter Pieces</span>
              </button>

              <div className="flex items-center gap-2 rounded-xl border border-[var(--at-border)] px-3">
                <span className="font-archive text-[10px] text-[var(--at-ink-muted)] uppercase">
                  PIN
                </span>
                <input
                  value={profile.curatorPin}
                  onChange={(e) =>
                    onUpdateProfile({ ...profile, curatorPin: e.target.value })
                  }
                  className="w-full min-h-[40px] bg-transparent text-[12px] text-center"
                />
              </div>
            </div>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
