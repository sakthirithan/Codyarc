import { create } from 'zustand'
export type Session = { user: { id: string; email: string; displayName: string }; csrf: string }
export const account = create<{ session?: Session; open: boolean }>(() => ({ open: false }))
export const showAccount = () => account.setState({ open: true })
export async function api<T>(
  path: string,
  body?: object,
  method = body ? 'POST' : 'GET',
  signal?: AbortSignal,
): Promise<T> {
  const session = account.getState().session
  const response = await fetch('/api/v1/' + path, {
    method,
    cache: 'no-store',
    redirect: 'error',
    credentials: 'same-origin',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
    headers: body ? { 'Content-Type': 'application/json', 'X-CSRF-Token': session?.csrf ?? '' } : {},
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) {
    if (response.status === 401 && path !== 'auth/login' && account.getState().session === session)
      account.setState({ session: undefined })
    const errors: Record<number, string> = {
      400: 'Check the fields and try again.',
      401: path === 'auth/login' ? 'Check your email and password.' : 'Sign in to continue.',
      403: 'Access denied. Check your account.',
      404: 'This item no longer exists.',
      409: 'The item changed or already exists. Refresh and retry.',
      413: 'Storage or file limit reached.',
      429: 'Too many attempts. Try again in 15 minutes.',
    }
    throw new Error(errors[response.status] ?? 'Service unavailable. Please try again.')
  }
  return response.status === 204 ? (undefined as T) : await response.json()
}
export async function restoreSession() {
  const previous = account.getState().session
  try {
    const session = await api<Session>('auth/session')
    if (account.getState().session === previous) account.setState({ session })
  } catch {
    /* Guest mode remains available offline. */
  }
}
