import { offlineShell } from './build/offline-shell.ts'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { defineConfig, loadEnv, type UserConfig } from 'vite'
import { localApi, localInbox } from './build/local-api.ts'
export default defineConfig(({ command, mode, isPreview }): UserConfig => {
  const dev = command === 'serve' && !isPreview && mode === 'development'
  const flag = loadEnv(mode, process.cwd()).VITE_EMAIL_REGISTRATION
  const local = dev && process.platform === 'win32' && flag === undefined
  return {
    define: local
      ? {
          'import.meta.env.VITE_EMAIL_REGISTRATION': JSON.stringify('1'),
          'import.meta.env.VITE_LOCAL_INBOX': JSON.stringify('1'),
        }
      : undefined,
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
      proxy: local
        ? { '/api/v1': localApi, '^/__codyarc/inbox$': localInbox }
        : dev && flag === '1'
          ? { '/api/v1': { target: 'http://127.0.0.1:4100', ws: true } }
          : undefined,
    },
    worker: { format: 'es' },
    build: { chunkSizeWarningLimit: 6000 },
  }
})
