/**
 * Design tokens — one source of truth for the student app.
 *
 * Palette is the official PLAN 12.2 palette plus its derived tokens. Layout is a
 * 4 px rhythm, one blue accent, hairline borders and a single very subtle card
 * shadow. No dark mode, no gradients.
 */
export const colors = {
  bg: "#FFFFFF",
  surface: "#FAFAFA",
  border: "#E4E4E7",
  borderStrong: "#D4D4D8",
  text: "#0A0A0A",
  text2: "#52525B",
  text3: "#A1A1AA",
  primary: "#2563EB",
  primaryHover: "#1D4ED8",
  primarySubtle: "#EFF6FF",
  primaryBorder: "#BFDBFE",
  success: "#16A34A",
  successBg: "#F0FDF4",
  successText: "#166534",
  successBorder: "#BBF7D0",
  warning: "#D97706",
  warningBg: "#FFFBEB",
  warningText: "#92400E",
  warningBorder: "#FDE68A",
  danger: "#DC2626",
  dangerHover: "#B91C1C",
  dangerBg: "#FEF2F2",
  dangerText: "#991B1B",
  dangerBorder: "#FECACA",
  dangerStrongBorder: "#FCA5A5",
  offline: "#71717A",
  offlineBg: "#F4F4F5",
  offlineBorder: "#E4E4E7",
  white: "#FFFFFF",
  /** Text/icon on a filled control (primary/danger). */
  onPrimary: "#FFFFFF",
  /** Modal and sheet scrim. */
  overlay: "rgba(9, 9, 11, 0.40)",
  /** Near-opaque white cover over the exam form (offline, grace, window guard). */
  scrim: "rgba(255, 255, 255, 0.97)",
  /** Slightly stronger scrim for the grace-submit countdown. */
  scrimStrong: "rgba(255, 255, 255, 0.99)",
  /** Soft focus ring around inputs (approved derived token). */
  focusRing: "rgba(37, 99, 235, 0.14)",
} as const;

/** 4 px rhythm: every gap and padding is a multiple of 4. */
export const spacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 40,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  full: 999,
} as const;

export const fonts = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  mono: "JetBrainsMono_400Regular",
} as const;

/** One subtle elevation level; hairline borders carry most of the separation. */
export const cardShadow = {
  shadowColor: "#09090B",
  shadowOffset: { width: 0, height: 1 },
  shadowOpacity: 0.04,
  shadowRadius: 2,
  elevation: 1,
} as const;

/** Minimum comfortable touch target (PLAN 12.3). */
export const touchTarget = 44;
