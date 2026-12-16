export function LogoMark({ size = 32, mono = false }: { size?: number; mono?: boolean }) {
  const tile = mono ? "#0A0A0A" : "#2563EB";
  const stroke = mono ? 4 : 3;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect width="64" height="64" rx={mono ? 14 : 15} fill={tile} />
      <rect
        x="17"
        y="13"
        width="27"
        height="38"
        rx="5.5"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={stroke}
      />
      <circle cx="29.5" cy="28" r="5.2" fill="none" stroke="#FFFFFF" strokeWidth={stroke} />
      <path d="M29.5 32.6v7.4" stroke="#FFFFFF" strokeWidth={stroke} strokeLinecap="round" />
      <path d="M29.5 36.4h4.2" stroke="#FFFFFF" strokeWidth={stroke} strokeLinecap="round" />
      {mono ? null : <circle cx="24" cy="47.5" r="1.7" fill="#BFDBFE" />}
    </svg>
  );
}

export function Wordmark({ size = 17 }: { size?: number }) {
  return (
    <span className="font-semibold tracking-[-0.02em]" style={{ fontSize: size }}>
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
    <span className="flex items-center gap-2">
      <LogoMark size={size} />
      {withWordmark ? <Wordmark size={Math.round(size * 0.55)} /> : null}
    </span>
  );
}
