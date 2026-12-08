import { create } from 'zustand'

/**
 * Supabase email/password sign-in, through its REST API only: the anon key is public, and the
 * service key never enters this app. Without both settings the editor stays open, so a local
 * build remains usable; a release is built with them set.
 */
const URL = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '')
const ANON = import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''
const STORAGE_KEY = 'archline.supabase.session'

export interface AuthUser {
  id: string
  email?: string
}

export interface Session {
  access_token: string
  refresh_token: string
  expires_at: number
  user: AuthUser
}

interface AuthState {
  user: AuthUser | null
  session: Session | null
  ready: boolean
}

export const useAuth = create<AuthState>(() => ({ user: null, session: null, ready: false }))

export const authConfigured = URL !== '' && ANON !== ''

function read(): Session | null {
  try {
    const session = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Session | null
    return session?.access_token && session?.refresh_token ? session : null
  } catch {
    return null
  }
}

function write(session: Session | null): void {
  if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session))
  else localStorage.removeItem(STORAGE_KEY)
  useAuth.setState({ session, user: session?.user ?? null })
}

async function call(path: string, init: RequestInit = {}): Promise<any> {
  const response = await fetch(`${URL}${path}`, {
    ...init,
    headers: {
      apikey: ANON,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.error_description ?? body.msg ?? body.message ?? `HTTP ${response.status}`)
  return body
}

function sessionFrom(body: any): Session {
  return {
    access_token: body.access_token,
    refresh_token: body.refresh_token,
    expires_at: Math.floor(Date.now() / 1000) + Number(body.expires_in ?? 3600),
    user: body.user ?? { id: '' },
  }
}

/** Restores the saved session, refreshing it when it is about to expire. */
export async function restoreAuth(): Promise<void> {
  if (!authConfigured) {
    useAuth.setState({ ready: true })
    return
  }
  const saved = read()
  if (!saved) {
    useAuth.setState({ ready: true })
    return
  }
  try {
    if (saved.expires_at > Date.now() / 1000 + 30) {
      useAuth.setState({ session: saved, user: saved.user, ready: true })
      return
    }
    const body = await call('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      body: JSON.stringify({ refresh_token: saved.refresh_token }),
    })
    const next = sessionFrom(body)
    // A refresh response may not repeat the user; keep the one already known.
    next.user = body.user ?? saved.user
    write(next)
  } catch {
    write(null)
  } finally {
    useAuth.setState({ ready: true })
  }
}

export async function signIn(email: string, password: string): Promise<void> {
  const body = await call('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
  write(sessionFrom(body))
}

/** Returns true when Supabase immediately signed the person in, false when an email must be confirmed. */
export async function signUp(email: string, password: string): Promise<boolean> {
  const body = await call('/auth/v1/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
  if (body.access_token) {
    write(sessionFrom(body))
    return true
  }
  return false
}

export async function signOut(): Promise<void> {
  const session = read()
  if (session) {
    await call('/auth/v1/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.access_token}` },
    }).catch(() => {})
  }
  write(null)
}

export function displayName(user: AuthUser | null): string {
  const email = user?.email ?? ''
  return email ? email.split('@')[0] : ''
}
