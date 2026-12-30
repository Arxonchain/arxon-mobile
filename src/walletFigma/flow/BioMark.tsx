export function FingerprintMark({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={size >= 48 ? 1 : 1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M6.3 4Q12 1.1 17.7 4M3.7 9.1C7.5 3.5 16.5 3.5 20.3 9.1M5.1 18.2C2.5 10.1 8.5 7.2 12 7.2A7.55 7.55 0 0 1 19.55 14.75A2.5 2.5 0 0 1 14.55 14.75A2.55 2.55 0 0 0 9.45 14.75C9.45 18.1 11.8 20.8 14.85 21.35M9.8 21.1C8 19.3 6.95 17.3 6.95 14.75A5.05 5.05 0 0 1 17.05 14.75M12 14.75C12 17.9 14.8 20 17.95 19.35" />
    </svg>
  );
}

export function FaceScanMark({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M4 8V6a2 2 0 0 1 2-2h2" />
      <path d="M16 4h2a2 2 0 0 1 2 2v2" />
      <path d="M20 16v2a2 2 0 0 1-2 2h-2" />
      <path d="M8 20H6a2 2 0 0 1-2-2v-2" />
      <path d="M9 10h.01" />
      <path d="M15 10h.01" />
      <path d="M9.5 15c.8.8 1.7 1.2 2.5 1.2s1.7-.4 2.5-1.2" />
    </svg>
  );
}
