import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Landing page (#67) — MPA estática: páginas extras (roadmap, privacidade, termos)
// já estruturadas pensando em blog/ajuda/docs/portal no futuro.
export default defineConfig({
  server: {
    port: 5175,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api/, ''),
      },
    },
  },
  build: {
    rollupOptions: {
      input: {
        index: resolve(__dirname, 'index.html'),
        roadmap: resolve(__dirname, 'roadmap.html'),
        privacidade: resolve(__dirname, 'privacidade.html'),
        termos: resolve(__dirname, 'termos.html'),
      },
    },
  },
});
