'use client';

interface DotsWaveLoaderProps {
  variant?: 'compact' | 'stage';
  label?: string;
  sublabel?: string;
}

/**
 * 3D Dots Wave loader inspired by Nano Banana's image generation animation,
 * styled in Atelier MK's dusty roseclay & warm gold editorial palette.
 */
export function DotsWaveLoader({
  variant = 'compact',
  label,
  sublabel,
}: DotsWaveLoaderProps) {
  if (variant === 'compact') {
    return (
      <span className="inline-flex items-center gap-[3px]" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <span
            key={i}
            className="atelier-dot-compact w-[5px] h-[5px] rounded-full bg-[var(--at-accent)]"
            style={{ animationDelay: `${i * 110}ms` }}
          />
        ))}
      </span>
    );
  }

  const rows = 5;
  const cols = 7;

  return (
    <div className="flex flex-col items-center justify-center py-6 px-4 text-center">
      <div
        className="atelier-dots-stage relative grid gap-2.5 p-3"
        style={{
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          transform: 'rotateX(48deg)',
        }}
        aria-hidden="true"
      >
        {Array.from({ length: rows * cols }, (_, idx) => {
          const r = Math.floor(idx / cols);
          const c = idx % cols;
          const dist = Math.hypot(c - (cols - 1) / 2, r - (rows - 1) / 2);
          const delayMs = Math.round(dist * 120);
          const isAccent = (r + c) % 3 === 0;
          const isGold = (r + c) % 5 === 0;
          return (
            <span
              key={idx}
              className="atelier-dot-wave w-2.5 h-2.5 rounded-full"
              style={{
                animationDelay: `${delayMs}ms`,
                backgroundColor: isGold
                  ? 'var(--at-gold)'
                  : isAccent
                    ? 'var(--at-accent)'
                    : 'var(--at-border-strong)',
                boxShadow: isAccent ? '0 0 10px rgba(181, 123, 114, 0.35)' : undefined,
              }}
            />
          );
        })}
      </div>

      {label && (
        <p className="mt-4 text-[13px] font-medium text-[var(--at-ink)]">{label}</p>
      )}
      {sublabel && (
        <p className="mt-1 text-[11px] text-[var(--at-ink-muted)] max-w-xs leading-relaxed">
          {sublabel}
        </p>
      )}
    </div>
  );
}
