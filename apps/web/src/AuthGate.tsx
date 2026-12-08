import { useEffect, useState, type ReactNode } from 'react'
import { Logo } from './Welcome'
import { t } from './i18n'
import { authConfigured, restoreAuth, signIn, signUp, useAuth } from './auth'

/** Blocks the editor until a Supabase account is signed in, when the release was built with one. */
export function AuthGate({ children }: { children: ReactNode }) {
  const user = useAuth((s) => s.user)
  const ready = useAuth((s) => s.ready)
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    void restoreAuth()
  }, [])

  if (!authConfigured) return <>{children}</>
  if (!ready) return <div className="auth-screen" />
  if (user) return <>{children}</>

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (mode === 'in') {
        await signIn(email.trim(), password)
      } else if (await signUp(email.trim(), password)) {
        setNotice(t('Account created. You are signed in.'))
      } else {
        setNotice(t('Check your email to confirm your account, then sign in.'))
        setMode('in')
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-screen">
      <form className="auth-card" onSubmit={submit}>
        <Logo size={64} />
        <h1>ArchLine CAD</h1>
        <p className="auth-lead">{mode === 'in' ? t('Sign in to continue') : t('Create an account to use ArchLine CAD')}</p>
        <label>
          <span>{t('Email')}</span>
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label>
          <span>{t('Password')}</span>
          <input
            type="password"
            autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
            minLength={6}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {error && <p className="auth-error">{error}</p>}
        {notice && <p className="auth-notice">{notice}</p>}
        <button className="auth-submit" type="submit" disabled={busy}>
          {busy ? t('Please wait…') : mode === 'in' ? t('Sign in') : t('Create account')}
        </button>
        <button
          type="button"
          className="auth-switch"
          onClick={() => {
            setMode(mode === 'in' ? 'up' : 'in')
            setError('')
            setNotice('')
          }}
        >
          {mode === 'in' ? t('Create an account') : t('I already have an account')}
        </button>
      </form>
    </div>
  )
}
