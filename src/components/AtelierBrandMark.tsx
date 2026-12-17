'use client';

export function AtelierBrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle
        cx="20"
        cy="20"
        r="18"
        stroke="currentColor"
        strokeWidth="1.15"
        opacity="0.35"
      />
      {/* Botanical arch + subtle hanger/psyche wing line */}
      <path
        d="M20 8c-2.2 4.5-6.5 7.5-10 8.5 3.5 1.8 6.5 5.4 10 14.5 3.5-9.1 6.5-12.7 10-14.5-3.5-1-7.8-4-10-8.5Z"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <circle cx="20" cy="20" r="1.6" fill="currentColor" />
    </svg>
  );
}
