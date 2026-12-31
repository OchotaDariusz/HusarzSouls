import { defineConfig } from 'vite';

import { cloudflare } from "@cloudflare/vite-plugin";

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
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-playcanvas',
              test: /node_modules[\\/]playcanvas/,
              priority: 20,
            },
            {
              name: 'vendor-react',
              test: /node_modules[\\/]react/,
              priority: 20,
            },
            {
              name: 'studio-tools',
              test: /src[\\/](ui[\\/]ModelAssetEditor|assets[\\/](ModelIntegrityChecker|VertexPainterEngine))\.js$/,
              priority: 10,
            },
          ],
        },
      },
    },
  },

  plugins: [cloudflare()]
});
