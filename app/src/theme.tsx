import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { theme } from '../../shared/theme';

export type Mode = 'light' | 'dark';
export type Palette = { [K in keyof typeof theme.light]: string };

type ThemeValue = { colors: Palette; mode: Mode; setMode: (mode: Mode) => void };

const ThemeContext = createContext<ThemeValue>({
  colors: theme.light,
  mode: 'light',
  setMode: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>('light');
  const value = useMemo(() => ({ colors: theme[mode], mode, setMode }), [mode]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function usePalette(): Palette {
  return useContext(ThemeContext).colors;
}

export function useTheme(): ThemeValue {
  return useContext(ThemeContext);
}

export const fonts = {
  heading: 'Manrope_800ExtraBold',
  label: 'Manrope_700Bold',
  body: 'Manrope_400Regular',
} as const;

export function memberColor(colors: Palette, token: string): string {
  if (token === 'member2') return colors.member2;
  if (token === 'member3') return colors.member3;
  return colors.member1;
}
