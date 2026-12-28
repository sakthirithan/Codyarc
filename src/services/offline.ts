import { create } from 'zustand'
import { notify } from '../stores'
export const offlineState = create<{ message: string }>(() => ({
  message: 'Offline startup is unavailable.',
}))
export async function prepareOffline() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const status = (message: string) => offlineState.setState({ message })
  status('Caching editor assets for offline startup…')
  try {
    const registration = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
    const report = () => {
      if (registration.waiting) {
        status('Update ready. Save and close all CodyArc tabs to apply it.')
      } else if (registration.active) {
        status('Editor assets cached for offline startup.')
      } else if (!registration.installing) {
        status('Offline setup failed. Reconnect and reload to retry.')
      }
    }
    const watch = () => {
      const worker = registration.installing
      worker?.addEventListener('statechange', () => {
        report()
        if (worker.state === 'installed' && registration.active)
          notify('Editor update ready. Save and close all CodyArc tabs to apply it.')
      })
      report()
    }
    watch()
    registration.addEventListener('updatefound', watch)
  } catch {
    status('Offline setup unavailable. Check browser storage and permissions.')
  }
}
