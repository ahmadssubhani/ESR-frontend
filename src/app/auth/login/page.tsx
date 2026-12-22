'use client'

import { Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import PasswordInput from '@/components/ui/password-input'
import { useRouter, useSearchParams } from 'next/navigation'
import { AlertCircle } from 'lucide-react'
import AuthPageShell from '@/components/auth/AuthPageShell'
import {
  clearBrowserCookie,
  OAUTH_NEXT_COOKIE,
  OAUTH_ROLE_COOKIE,
  RECOVERY_COOKIE,
  safeRedirectPath,
  setBrowserCookie,
} from '@/lib/auth/auth-cookies'
import { createClient } from '@/lib/supabase/client'
import { signOutBrowserUser } from '@/lib/auth/browser-session'
import { toast } from 'sonner'
import { ButtonLoader } from '@/components/ui/loader'

type AccountType = 'customer' | 'restaurant'
type SignedInAccount = { email: string; roleLabel: string; destination: string }

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const roleParam = searchParams.get('role')
  const accountType: AccountType = roleParam === 'restaurant' ? 'restaurant' : 'customer'
  const errorParam = searchParams.get('error')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [authChecking, setAuthChecking] = useState(true)
  const [error, setError] = useState(() => errorParam || '')
  const [status, setStatus] = useState(() => errorParam ? `Error: ${errorParam}` : '')
  const callbackRedirectStarted = useRef(false)
  // Already signed in: say so and let the person continue or switch account, instead of leaving the page.
  const [signedIn, setSignedIn] = useState<SignedInAccount | null>(null)
  const [signingOut, setSigningOut] = useState(false)

  useEffect(() => {
    if (errorParam) toast.error(errorParam)
  }, [errorParam])

  useEffect(() => {
    let active = true

    async function redirectAuthenticatedUser() {
      try {
        const callbackParams = new URLSearchParams(window.location.search)
        const hasCallbackCookie = document.cookie.split(';').some((cookie) => {
          const name = cookie.trim().split('=', 1)[0]
          return name === OAUTH_ROLE_COOKIE || name === OAUTH_NEXT_COOKIE
        })
        const isCallbackRequest =
          callbackParams.has('code') ||
          callbackParams.has('token_hash') ||
          callbackParams.has('state') ||
          callbackParams.get('type') === 'recovery' ||
          callbackParams.get('flow') === 'recovery' ||
          (callbackParams.has('error') && hasCallbackCookie)
        if (isCallbackRequest) {
          if (!callbackRedirectStarted.current) {
            callbackRedirectStarted.current = true
            const callbackUrl = new URL('/auth/callback', window.location.origin)
            callbackUrl.search = window.location.search
            callbackUrl.hash = window.location.hash
            window.location.replace(callbackUrl.toString())
          }
          return
        }

        const supabase = createClient()
        const { data: { user }, error: authError } = await supabase.auth.getUser()
        if (authError && authError.name !== 'AuthSessionMissingError' && authError.status !== 401) {
          throw authError
        }

        if (user && !authError) {
          const { data: profile, error: profileError } = await supabase
            .from('profiles')
            .select('role, status')
            .eq('id', user.id)
            .maybeSingle()
          if (profileError) console.error('Could not resolve account role while leaving sign-in:', profileError.message)
          if (active) {
            const isRestaurant = profile?.role === 'restaurant' || profile?.role === 'owner' || (!profile && accountType === 'restaurant')
            setSignedIn({
              email: user.email || 'your account',
              roleLabel: isRestaurant ? 'restaurant owner' : profile?.role === 'admin' ? 'ESR admin' : 'customer',
              destination: isRestaurant
                ? profile?.status === 'suspended' ? '/profile' : '/restaurant/overview'
                : safeRedirectPath(searchParams.get('next'), '/user/offers'),
            })
          }
          return
        }
      } catch (sessionError) {
        if (active) {
          const message = sessionError instanceof Error ? sessionError.message : 'Could not verify the current session.'
          setError(message)
          setStatus(`Error: ${message}`)
        }
      } finally {
        if (active) setAuthChecking(false)
      }
    }

    void redirectAuthenticatedUser()
    return () => {
      active = false
    }
  }, [accountType, router, searchParams])

  async function switchAccount() {
    setSigningOut(true)
    try {
      await signOutBrowserUser()
      setSignedIn(null)
      setStatus('Signed out. Choose how you want to sign in.')
      router.refresh()
    } catch (signOutError) {
      const message = signOutError instanceof Error ? signOutError.message : 'Could not sign out.'
      setError(message)
    } finally {
      setSigningOut(false)
    }
  }

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (callbackRedirectStarted.current) return
    setLoading(true)
    setError('')
    setStatus('')

    try {
      clearBrowserCookie(RECOVERY_COOKIE)
      const supabase = createClient()

      const { error: loginError } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (loginError) throw loginError

      const { data: { user }, error: userError } = await supabase.auth.getUser()
      if (userError) throw userError
      if (!user) throw new Error('Could not verify the signed-in account.')

      const activationResponse = await fetch('/api/auth/activate-role', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: accountType }),
      })
      const activationResult: { error?: string } | null = await activationResponse.json().catch(() => null)
      if (!activationResponse.ok) {
        const { error: signOutError } = await supabase.auth.signOut()
        if (signOutError) {
          console.error('Could not clear the session after account activation failed:', signOutError.message)
          throw new Error('Account activation failed, and sign-out did not complete. Please sign out and try again.')
        }
        throw new Error(activationResult?.error || 'This account type is not registered. Register first, then sign in.')
      }

      const destination = accountType === 'restaurant'
        ? '/restaurant/overview'
        : safeRedirectPath(searchParams.get('next'), '/user/offers')
      toast.success('Signed in successfully')
      router.replace(destination)
      router.refresh()
    } catch (loginError) {
      const message = loginError instanceof Error ? loginError.message : 'Sign-in failed. Please try again.'
      setError(message)
      setStatus(`Error: ${message}`)
      toast.error(message)
    } finally {
      setLoading(false)
    }
  }

  async function handleGoogle() {
    if (callbackRedirectStarted.current) return
    setLoading(true)
    setError('')
    setStatus('')
    try {
      clearBrowserCookie(RECOVERY_COOKIE)
      const supabase = createClient()

      const nextPath = safeRedirectPath(
        searchParams.get('next'),
        accountType === 'restaurant' ? '/restaurant/overview' : '/user/offers'
      )
      setBrowserCookie(OAUTH_ROLE_COOKIE, accountType, 600)
      setBrowserCookie(OAUTH_NEXT_COOKIE, nextPath, 600)

      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      })
      if (oauthError) throw oauthError
    } catch (oauthError) {
      const message = oauthError instanceof Error ? oauthError.message : 'Failed to sign in with Google.'
      setError(message)
      setStatus(`Error: ${message}`)
      toast.error(message)
      setLoading(false)
    }
  }

  return (
    <AuthPageShell
      title={accountType === 'restaurant' ? 'Welcome back.' : 'Welcome to the table.'}
      description={accountType === 'restaurant'
        ? 'Sign in to your restaurant owner account.'
        : 'Sign in to discover restaurants, offers and reviews.'}
      size="wide"
    >
      <section aria-label="Sign in to ESR" className="esr-card space-y-6 p-6 sm:p-8">
        {signedIn && (
          <div role="status" className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-4">
            <p className="text-base text-[var(--plum)]">
              You&apos;re already signed in as <strong className="break-all">{signedIn.email}</strong> ({signedIn.roleLabel}).
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button type="button" onClick={() => router.push(signedIn.destination)} disabled={signingOut} className="esr-primary-button flex min-h-11 flex-1 items-center justify-center rounded-xl px-4 text-sm font-semibold disabled:opacity-60">
                Continue as {signedIn.roleLabel}
              </button>
              <button type="button" onClick={() => void switchAccount()} disabled={signingOut} className="esr-outline-button flex min-h-11 flex-1 items-center justify-center rounded-xl px-4 text-sm font-semibold disabled:opacity-60">
                {signingOut ? <ButtonLoader label="Signing out…" /> : 'Sign out and use another account'}
              </button>
            </div>
          </div>
        )}
        <div>
          <label htmlFor="login-role" className="mb-2 block text-base font-semibold text-[var(--plum)]">Sign in as</label>
          <select
            id="login-role"
            value={accountType}
            onChange={(event) => router.replace(`/auth/login?role=${event.target.value}`)}
            className="esr-auth-input min-h-12 w-full rounded-xl px-4 text-base"
          >
            <option value="customer">Customer</option>
            <option value="restaurant">Restaurant owner</option>
          </select>
        </div>
        <form onSubmit={handleLogin} className="space-y-4">
          {error && (
            <p id="auth-error" role="alert" className="flex items-start gap-2 rounded-xl border border-[var(--crimson)] bg-[var(--surface-muted)] px-4 py-3 text-sm font-medium text-[var(--plum)]">
              <AlertCircle aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--crimson)]" size={18} />
              <span>{error}</span>
            </p>
          )}
          <div>
            <label htmlFor="login-email" className="mb-2 block text-base font-semibold text-[var(--plum)]">Email address</label>
            <input id="login-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required placeholder="you@example.com" className="esr-auth-input min-h-12 w-full rounded-xl px-4 text-base placeholder:text-[var(--muted)]" />
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <label htmlFor="login-password" className="block text-base font-semibold text-[var(--plum)]">Password</label>
              <Link href="/auth/forgot-password" className="esr-auth-link text-sm">Forgot password?</Link>
            </div>
            <PasswordInput id="login-password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required className="esr-auth-input min-h-12 w-full rounded-xl px-4 text-base" />
          </div>
          <button type="submit" disabled={loading || authChecking} className="esr-primary-button flex min-h-12 w-full items-center justify-center gap-2 px-4 py-3 text-base disabled:cursor-not-allowed disabled:opacity-60">
            {loading ? <ButtonLoader label="Signing in…" /> : 'Sign in'}
          </button>
          <p role="status" aria-live="polite" aria-atomic="true" className="min-h-6 text-sm font-medium text-[var(--muted)]">{status || (authChecking ? 'Checking your account…' : '')}</p>
        </form>

        <div className="flex items-center gap-3" aria-hidden="true">
          <div className="h-px flex-1 bg-[var(--border)]" />
          <span className="text-sm font-medium text-[var(--muted)]">or</span>
          <div className="h-px flex-1 bg-[var(--border)]" />
        </div>
        <button type="button" onClick={() => void handleGoogle()} disabled={loading || authChecking} className="esr-outline-button flex min-h-12 w-full items-center justify-center gap-3 rounded-xl px-4 py-3 text-base font-semibold disabled:cursor-not-allowed disabled:opacity-60">
          {loading ? <ButtonLoader label="Signing in…" /> : 'Continue with Google'}
        </button>

        <p className="border-t border-[var(--border)] pt-5 text-center text-sm text-[var(--muted)]">
          New to ESR?{' '}
          <Link href={`/auth/signup?role=${accountType}`} className="esr-auth-link">Register</Link>
        </p>
      </section>
    </AuthPageShell>
  )
}

export default function LoginPage() {
  return <Suspense fallback={<div className="min-h-[60vh]" />}><LoginForm /></Suspense>
}
