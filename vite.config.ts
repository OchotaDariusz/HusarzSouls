import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 3000,
    host: '0.0.0.0',
  },
  preview: {
    port: 3000,
    host: '0.0.0.0',
  },
  build: {
    chunkSizeWarningLimit: 3800,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/playcanvas')) return 'vendor-playcanvas';
          if (id.includes('node_modules/react')) return 'vendor-react';
          if (
            id.includes('/src/ui/ModelAssetEditor.js') ||
            id.includes('/src/assets/ModelIntegrityChecker.js') ||
            id.includes('/src/assets/VertexPainterEngine.js')
          ) {
            return 'studio-tools';
          }
        },
      },
    },
  },
});
