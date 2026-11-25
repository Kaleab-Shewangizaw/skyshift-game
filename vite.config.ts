import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { devvit } from '@devvit/start/vite';

export default defineConfig({
  plugins: [
    react(),
    tailwind(),
    // No client source maps in the uploaded bundle: they only add weight.
    devvit({ client: { build: { sourcemap: false } } }),
  ],
});
