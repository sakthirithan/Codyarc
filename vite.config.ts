import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { defineConfig } from 'vite'
export default defineConfig({
  plugins: [
    react(),
    tailwind(),
    {
      name: 'development-refresh',
      apply: 'serve',
      transformIndexHtml(html) {
        return html.replace(/<meta\s+http-equiv="Content-Security-Policy"[^>]*>/, '')
      },
    },
  ],
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 6000 },
})
