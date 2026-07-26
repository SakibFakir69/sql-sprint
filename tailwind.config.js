/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        // Semantic tokens resolved from CSS variables in src/global.css so
        // dark mode is a single media query. Keep in sync with src/lib/theme.ts.
        ink: 'var(--color-ink)',
        slate: 'var(--color-slate)',
        mist: 'var(--color-mist)',
        card: 'var(--color-card)',
        line: 'var(--color-line)',
        primary: 'var(--color-primary)',
        primarySoft: 'var(--color-primary-soft)',
        correct: 'var(--color-correct)',
        correctSoft: 'var(--color-correct-soft)',
        wrong: 'var(--color-wrong)',
        wrongSoft: 'var(--color-wrong-soft)',
        amber: 'var(--color-amber)',
        amberSoft: 'var(--color-amber-soft)',
        editor: 'var(--color-editor)',
        editorInk: 'var(--color-editor-ink)',
      },
      fontFamily: {
        mono: ['ui-monospace', 'Menlo', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};
