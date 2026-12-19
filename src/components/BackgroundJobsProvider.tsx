'use client';

import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, Check, X } from 'lucide-react';
import { DotsWaveLoader } from '@/components/DotsWaveLoader';

export interface BackgroundJob {
  id: string;
  label: string;
  sublabel?: string;
  status: 'running' | 'done' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

interface BackgroundJobsContextValue {
  jobs: BackgroundJob[];
  startJob: (job: Omit<BackgroundJob, 'status'>) => string;
  updateJob: (id: string, patch: Partial<Omit<BackgroundJob, 'id'>>) => void;
  finishJob: (id: string, patch?: Partial<Omit<BackgroundJob, 'id' | 'status'>>) => void;
  failJob: (id: string, sublabel?: string) => void;
  dismissJob: (id: string) => void;
}

const BackgroundJobsContext = createContext<BackgroundJobsContextValue | null>(null);

export function useBackgroundJobs(): BackgroundJobsContextValue {
  const ctx = useContext(BackgroundJobsContext);
  if (!ctx) {
    return {
      jobs: [],
      startJob: (job) => job.id,
      updateJob: () => {},
      finishJob: () => {},
      failJob: () => {},
      dismissJob: () => {},
    };
  }
  return ctx;
}

export function BackgroundJobsProvider({ children }: { children: ReactNode }) {
  const [jobs, setJobs] = useState<BackgroundJob[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const clearTimer = useCallback((id: string) => {
    const existing = timersRef.current.get(id);
    if (existing) {
      clearTimeout(existing);
      timersRef.current.delete(id);
    }
  }, []);

  const dismissJob = useCallback(
    (id: string) => {
      clearTimer(id);
      setJobs((prev) => prev.filter((j) => j.id !== id));
    },
    [clearTimer]
  );

  const scheduleAutoDismiss = useCallback(
    (id: string, delayMs: number) => {
      clearTimer(id);
      const t = setTimeout(() => {
        setJobs((prev) => prev.filter((j) => j.id !== id));
        timersRef.current.delete(id);
      }, delayMs);
      timersRef.current.set(id, t);
    },
    [clearTimer]
  );

  const startJob = useCallback(
    (job: Omit<BackgroundJob, 'status'>) => {
      clearTimer(job.id);
      setJobs((prev) => {
        const rest = prev.filter((j) => j.id !== job.id);
        return [{ ...job, status: 'running' as const }, ...rest].slice(0, 3);
      });
      return job.id;
    },
    [clearTimer]
  );

  const updateJob = useCallback(
    (id: string, patch: Partial<Omit<BackgroundJob, 'id'>>) => {
      setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, ...patch } : j)));
    },
    []
  );

  const finishJob = useCallback(
    (id: string, patch?: Partial<Omit<BackgroundJob, 'id' | 'status'>>) => {
      setJobs((prev) =>
        prev.map((j) => (j.id === id ? { ...j, ...patch, status: 'done' } : j))
      );
      scheduleAutoDismiss(id, 5500);
    },
    [scheduleAutoDismiss]
  );

  const failJob = useCallback(
    (id: string, sublabel?: string) => {
      setJobs((prev) =>
        prev.map((j) =>
          j.id === id
            ? { ...j, status: 'error', sublabel: sublabel ?? j.sublabel }
            : j
        )
      );
      scheduleAutoDismiss(id, 6500);
    },
    [scheduleAutoDismiss]
  );

  const visibleJob = jobs[0];

  return (
    <BackgroundJobsContext.Provider
      value={{ jobs, startJob, updateJob, finishJob, failJob, dismissJob }}
    >
      {children}

      {/* Floating non-blocking background activity pill above bottom nav */}
      <div
        className="fixed bottom-24 left-4 right-4 z-50 flex justify-center pointer-events-none"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <AnimatePresence>
          {visibleJob && (
            <motion.div
              key={visibleJob.id}
              initial={{ opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.96 }}
              transition={{ duration: 0.22 }}
              className="pointer-events-auto w-full max-w-sm rounded-full border border-[var(--at-border-strong)] bg-[var(--at-surface)]/95 backdrop-blur-md shadow-[0_10px_30px_rgba(36,29,26,0.12)] px-4 py-2.5 flex items-center gap-3"
            >
              <div className="shrink-0 flex items-center justify-center">
                {visibleJob.status === 'running' ? (
                  <DotsWaveLoader variant="compact" />
                ) : visibleJob.status === 'done' ? (
                  <span className="w-5 h-5 rounded-full bg-[var(--at-accent)] text-[var(--at-accent-ink)] flex items-center justify-center">
                    <Check className="w-3 h-3" strokeWidth={2.2} />
                  </span>
                ) : (
                  <AlertCircle className="w-4 h-4 text-[var(--at-danger)]" strokeWidth={1.8} />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-medium text-[var(--at-ink)] truncate">
                  {visibleJob.label}
                  {jobs.length > 1 && visibleJob.status === 'running'
                    ? ` (+${jobs.length - 1} more)`
                    : ''}
                </p>
                {visibleJob.sublabel && (
                  <p className="text-[10px] text-[var(--at-ink-muted)] truncate">
                    {visibleJob.sublabel}
                  </p>
                )}
              </div>

              {visibleJob.actionLabel && visibleJob.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    visibleJob.onAction?.();
                    dismissJob(visibleJob.id);
                  }}
                  className="shrink-0 px-2.5 py-1 rounded-full bg-[var(--at-accent-soft)] text-[11px] font-medium text-[var(--at-ink)]"
                >
                  {visibleJob.actionLabel}
                </button>
              )}

              <button
                type="button"
                aria-label="Dismiss status"
                onClick={() => dismissJob(visibleJob.id)}
                className="shrink-0 p-1 text-[var(--at-ink-muted)] hover:text-[var(--at-ink)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </BackgroundJobsContext.Provider>
  );
}
