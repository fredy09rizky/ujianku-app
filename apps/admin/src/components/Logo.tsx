import { useId } from "react";

export function LogoMark({ size = 32 }: { size?: number }) {
  const gradientId = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2563EB" />
          <stop offset="1" stopColor="#1D4ED8" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#${gradientId})`} />
      <rect
        x="17"
        y="13"
        width="27"
        height="38"
        rx="5.5"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="3"
      />
      <circle cx="29.5" cy="28" r="5.2" fill="none" stroke="#FFFFFF" strokeWidth="3" />
      <path d="M29.5 32.6v7.4" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
      <path d="M29.5 36.4h4.2" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
      <circle cx="24" cy="47.5" r="1.7" fill="#93C5FD" />
    </svg>
  );
}

export function Wordmark({ size = 17 }: { size?: number }) {
  return (
    <span
      className="font-semibold tracking-[-0.02em]"
      style={{ fontSize: size }}
    >
      <span className="text-primary">Admin</span>
      <span className="text-text">Ujian</span>
    </span>
  );
}

export function Logo({
  size = 32,
  withWordmark = true,
}: {
  size?: number;
  withWordmark?: boolean;
}) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark size={size} />
      {withWordmark ? <Wordmark size={Math.round(size * 0.55)} /> : null}
    </span>
  );
}
