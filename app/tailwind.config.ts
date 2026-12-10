import type { Config } from 'tailwindcss';
import forms from '@tailwindcss/forms';
import containerQueries from '@tailwindcss/container-queries';
import { tokens } from './src/styles/tokens';

/** All theme values come from the centralized design tokens (src/styles/tokens.ts). */
const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      ...(tokens as unknown as NonNullable<Config['theme']>),
      screens: { xs: '380px' },
    },
  },
  plugins: [forms, containerQueries],
};

export default config;
