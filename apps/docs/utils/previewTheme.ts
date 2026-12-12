import {
  DARK_THEME,
  LIGHT_THEME,
  type ResolvedRulerTheme,
  type RulerTheme,
} from 'react-native-ruler-date-picker';
import type { Theme } from '../context/ThemeContext';

/**
 * Resolves picker theme tokens using the docs UI theme as fallback so previews
 * follow the docs light/dark toggle instead of the browser's OS color scheme.
 */
export function resolveDocsPreviewTheme(
  customTheme: RulerTheme | undefined,
  docsTheme: Theme
): ResolvedRulerTheme {
  const fallbackPalette = docsTheme === 'dark' ? DARK_THEME : LIGHT_THEME;
  if (!customTheme) {
    return fallbackPalette;
  }

  const definedOverrides = Object.fromEntries(
    Object.entries(customTheme).filter(([, value]) => value !== undefined)
  ) as RulerTheme;

  return {
    ...fallbackPalette,
    ...definedOverrides,
  };
}
