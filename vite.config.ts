import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  build: {
    // Smart TV: Tizen 6 / webOS 6 en adelante llevan Chromium 76-87.
    target: ['chrome79', 'safari14'],
    cssTarget: 'chrome79',
    chunkSizeWarningLimit: 1200,
  },
});
