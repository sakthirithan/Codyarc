import { offlineShell } from './build/offline-shell.ts'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { defineConfig } from 'vite'
export default defineConfig({
  plugins: [
    react(),
    offlineShell(),
    tailwind(),
    {
      name: 'development-refresh',
      apply: 'serve',
      transformIndexHtml(html) {
        return html.replace(/<meta\s+http-equiv="Content-Security-Policy"[^>]*>/, '')
      },
    },
  ],
  server: {
    proxy:
      process.env.VITE_EMAIL_REGISTRATION === '1'
        ? { '/api/v1': { target: 'http://127.0.0.1:4100', ws: true } }
        : undefined,
  },
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 6000 },
})
