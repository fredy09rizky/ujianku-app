export const colors = {
  bg: "#FFFFFF",
  surface: "#FAFAFA",
  border: "#E4E4E7",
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
  overlay: "rgba(0,0,0,0.45)",
} as const;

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

export const cardShadow = {
  shadowColor: "#000000",
  shadowOffset: { width: 0, height: 1 },
  shadowOpacity: 0.08,
  shadowRadius: 3,
  elevation: 1,
} as const;
