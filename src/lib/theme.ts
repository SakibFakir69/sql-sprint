/**
 * Native-side palette mirror of the CSS variables in src/global.css (native
 * props like placeholderTextColor can't read CSS vars). Keep in sync.
 */
import { useColorScheme } from 'react-native';

export interface Palette {
  ink: string;
  slate: string;
  mist: string;
  card: string;
  line: string;
  primary: string;
  primarySoft: string;
  correct: string;
  correctSoft: string;
  wrong: string;
  wrongSoft: string;
  amber: string;
  amberSoft: string;
  editor: string;
  editorInk: string;
}

export const lightPalette: Palette = {
  ink: '#1c2430',
  slate: '#5c6b7d',
  mist: '#f3f6fa',
  card: '#ffffff',
  line: '#e2e9f1',
  primary: '#2563eb',
  primarySoft: '#e7effe',
  correct: '#16915f',
  correctSoft: '#e4f5ee',
  wrong: '#d24a41',
  wrongSoft: '#fbeae9',
  amber: '#c07f14',
  amberSoft: '#fbf2df',
  editor: '#0f1722',
  editorInk: '#dce6f2',
};

export const darkPalette: Palette = {
  ink: '#e7edf4',
  slate: '#94a4b6',
  mist: '#0e141b',
  card: '#19212b',
  line: '#293441',
  primary: '#5b93f5',
  primarySoft: '#1c2a44',
  correct: '#43b986',
  correctSoft: '#163025',
  wrong: '#e26e65',
  wrongSoft: '#40201e',
  amber: '#d9a13f',
  amberSoft: '#3a2f17',
  editor: '#0b1119',
  editorInk: '#dce6f2',
};

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? darkPalette : lightPalette;
}

/** Editor syntax-highlight colors (same in both schemes — editor bg is fixed dark). */
export const editorTokens = {
  keyword: '#7cb3ff',
  string: '#9ece6a',
  number: '#e0af68',
  comment: '#565f89',
  plain: '#dce6f2',
};
