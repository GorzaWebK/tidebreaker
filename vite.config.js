import { defineConfig } from 'vite';
// relative paths so the game works on GitHub Pages and inside Brain Break Lab
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 1500 } });
