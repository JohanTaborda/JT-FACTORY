import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@data': fileURLToPath(new URL('../../data', import.meta.url)),
    },
  },
  server: {
    fs: { allow: ['../..'] },
    // La API y el WebSocket van al servidor de la fábrica (apps/server), en el mismo origen para
    // que la cookie de sesión viaje sola.
    proxy: { '/api': { target: process.env.JT_SERVIDOR ?? 'http://127.0.0.1:8787', ws: true } },
  },
});
