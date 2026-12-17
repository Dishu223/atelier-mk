'use client';

import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { AtelierBrandMark } from '@/components/AtelierBrandMark';
import type { AtelierProfile } from '@/types/atelier';

interface WelcomeSplashProps {
  profile: AtelierProfile;
  onEnter: () => void;
}

export function WelcomeSplash({ profile, onEnter }: WelcomeSplashProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-5 bg-[var(--at-bg)] atelier-grain">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
        className="w-full max-w-md rounded-3xl border border-[var(--at-border)] bg-[var(--at-surface)] p-7 sm:p-9 shadow-[0_18px_60px_rgba(36,29,26,0.06)]"
      >
        <div className="flex items-center justify-between text-[var(--at-ink-muted)] mb-7">
          <span className="font-archive text-[11px] tracking-[0.22em] uppercase">
            Edition I · Personal Archive
          </span>
          <AtelierBrandMark size={28} />
        </div>

        <p className="font-archive text-[11px] tracking-[0.18em] uppercase text-[var(--at-accent)] mb-2">
          Curated for {profile.displayName}
        </p>

        <h1 className="font-editorial text-4xl sm:text-5xl font-medium tracking-tight text-[var(--at-ink)] leading-[1.06] mb-5">
          {profile.atelierTitle}
        </h1>

        <p className="text-[15px] leading-relaxed text-[var(--at-ink-secondary)] mb-6">
          {profile.dedicationNote}
        </p>

        <div className="rounded-2xl border border-[var(--at-border)] bg-[var(--at-surface-soft)]/70 p-4 mb-7">
          <p className="font-archive text-[10px] tracking-[0.16em] uppercase text-[var(--at-ink-muted)] mb-1.5">
            Enclothed Cognition
          </p>
          <p className="text-[13px] leading-relaxed text-[var(--at-ink-secondary)]">
            Every look pairs your real clothes, shoes, bags, and jewelry—and explains
            both the silhouette harmony and how it supports your state of mind today.
          </p>
        </div>

        <button
          type="button"
          onClick={onEnter}
          className="w-full min-h-[48px] rounded-2xl bg-[var(--at-accent)] hover:bg-[var(--at-accent-hover)] text-[var(--at-accent-ink)] font-medium text-[15px] flex items-center justify-center gap-2 transition-colors duration-200"
        >
          <span>Enter the Atelier</span>
          <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
        </button>
      </motion.div>
    </div>
  );
}
