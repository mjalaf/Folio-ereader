import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  optimizeDeps: {
    include: ['epubjs', 'jszip'],
  },
  server: {
    proxy: {
      '/api/drive': 'http://127.0.0.1:3001',
    },
  },
});
