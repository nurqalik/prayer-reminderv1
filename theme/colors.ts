import { Platform } from 'react-native';

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    serif: "Georgia, 'Times New Roman', serif",
    rounded:
      "'SF Pro Rounded', 'Hiragino Maru Gothic ProN', Meiryo, 'MS PGothic', sans-serif",
    mono: "SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
  },
});

export const lightColors = {
  // Base colors
  background: '#FAFAFA',
  foreground: '#09090B',

  // Card colors
  card: '#FFFFFF',
  cardForeground: '#09090B',

  // Popover colors
  popover: '#FFFFFF',
  popoverForeground: '#09090B',

  // Primary colors
  primary: '#18181B',
  primaryForeground: '#FAFAFA',

  // Secondary colors
  secondary: '#F4F4F5',
  secondaryForeground: '#18181B',

  // Muted colors
  muted: '#F4F4F5',
  mutedForeground: '#71717A',

  // Accent colors
  accent: '#F4F4F5',
  accentForeground: '#18181B',

  // Destructive colors
  destructive: '#EF4444',
  destructiveForeground: '#FFFFFF',

  // Border and input
  border: '#E4E4E7',
  input: '#E4E4E7',
  ring: '#A1A1AA',

  // Text colors
  text: '#09090B',
  textMuted: '#71717A',

  // Legacy support for existing components
  tint: '#18181B',
  icon: '#71717A',
  tabIconDefault: '#71717A',
  tabIconSelected: '#18181B',

  // Primary accent
  blue: '#2563EB',

  // Success states
  green: '#10B981',

  // Delete buttons, error states, critical alerts
  red: '#EF4444',

  // Warning states
  orange: '#F59E0B',

  // Highlights
  yellow: '#EAB308',

  // Pink accent
  pink: '#EC4899',

  // Purple accent
  purple: '#8B5CF6',

  // Teal accent
  teal: '#14B8A6',

  // Indigo accent
  indigo: '#6366F1',
};

export const darkColors = {
  // Base colors (Zinc 950)
  background: '#09090B',
  foreground: '#FAFAFA',

  // Card colors (Zinc 900)
  card: '#18181B',
  cardForeground: '#FAFAFA',

  // Popover colors
  popover: '#18181B',
  popoverForeground: '#FAFAFA',

  // Primary colors
  primary: '#FAFAFA',
  primaryForeground: '#09090B',

  // Secondary colors (Zinc 800)
  secondary: '#27272A',
  secondaryForeground: '#FAFAFA',

  // Muted colors
  muted: '#27272A',
  mutedForeground: '#A1A1AA',

  // Accent colors
  accent: '#27272A',
  accentForeground: '#FAFAFA',

  // Destructive colors
  destructive: '#EF4444',
  destructiveForeground: '#FFFFFF',

  // Border and input (Zinc 800)
  border: '#27272A',
  input: '#27272A',
  ring: '#52525B',

  // Text colors
  text: '#FAFAFA',
  textMuted: '#A1A1AA',

  // Legacy support for existing components
  tint: '#FAFAFA',
  icon: '#A1A1AA',
  tabIconDefault: '#A1A1AA',
  tabIconSelected: '#FAFAFA',

  // Primary accent
  blue: '#3B82F6',

  // Success states
  green: '#10B981',

  // Delete buttons, error states, critical alerts
  red: '#F87171',

  // Warning states
  orange: '#F59E0B',

  // Highlights
  yellow: '#FACC15',

  // Pink accent
  pink: '#F472B6',

  // Purple accent
  purple: '#A78BFA',

  // Teal accent
  teal: '#2DD4BF',

  // Indigo accent
  indigo: '#818CF8',
};

export const Colors = {
  light: lightColors,
  dark: darkColors,
};
