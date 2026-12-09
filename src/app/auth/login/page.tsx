'use client'

import { Suspense, useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { AlertCircle } from 'lucide-react'
import AuthPageShell from '@/components/auth/AuthPageShell'
import { createClient } from '@/lib/supabase/client'
import { toast } from 'sonner'
import { ButtonLoader } from '@/components/ui/loader'

type AccountType = 'customer' | 'restaurant'

function safeRedirectPath(value: string | null, fallback: string) {
  if (!value) return fallback
  try {
    const target = new URL(value, 'https://esr.invalid')
    if (target.origin !== 'https://esr.invalid') return fallback
    return `${target.pathname}${target.search}${target.hash}`
  } catch {
    return fallback
  }
}

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const roleParam = searchParams.get('role')
  const accountType: AccountType = roleParam === 'restaurant' ? 'restaurant' : 'customer'
  const errorParam = searchParams.get('error')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(() => errorParam || '')
  const [status, setStatus] = useState(() => errorParam ? `Error: ${errorParam}` : '')

  useEffect(() => {
    if (errorParam) toast.error(errorParam)
  }, [errorParam])

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    setStatus('')

    try {
      const supabase = createClient()
      const { error: loginError } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (loginError) throw loginError

      const { data: { user }, error: userError } = await supabase.auth.getUser()
      if (userError) throw userError
      if (!user) throw new Error('Could not verify the signed-in account.')

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role, status')
        .eq('id', user.id)
        .maybeSingle()
      if (profileError) throw profileError

      const isRestaurantAccount = profile?.role === 'restaurant' || profile?.role === 'owner'
      const roleMatches = accountType === 'restaurant'
        ? isRestaurantAccount
        : profile?.role === 'customer' || profile?.role === 'diner'
      if (!roleMatches) {
        const { error: signOutError } = await supabase.auth.signOut()
        if (signOutError) {
          console.error('Could not clear the session after an account-type mismatch:', signOutError.message)
          throw new Error('This email belongs to a different account type, and sign-out did not complete. Please sign out and try again.')
        }
        throw new Error(`This email is registered as a ${isRestaurantAccount ? 'restaurant owner' : 'customer'}. Choose that account type to sign in.`)
      }

      if (accountType === 'restaurant' && profile?.status === 'suspended') {
        const { error: signOutError } = await supabase.auth.signOut()
        if (signOutError) console.error('Could not clear suspended restaurant session:', signOutError.message)
        throw new Error('Your restaurant account is suspended. Contact ESR support.')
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
    setLoading(true)
    setError('')
    setStatus('')
    try {
      const supabase = createClient()
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/auth/callback?role=${accountType}` },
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
            <label htmlFor="login-password" className="mb-2 block text-base font-semibold text-[var(--plum)]">Password</label>
            <input id="login-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required className="esr-auth-input min-h-12 w-full rounded-xl px-4 text-base" />
          </div>
          <button type="submit" disabled={loading} className="esr-primary-button flex min-h-12 w-full items-center justify-center gap-2 px-4 py-3 text-base disabled:cursor-not-allowed disabled:opacity-60">
            {loading ? <ButtonLoader label="Signing in…" /> : 'Sign in'}
          </button>
          <p role="status" aria-live="polite" aria-atomic="true" className="min-h-6 text-sm font-medium text-[var(--muted)]">{status}</p>
        </form>

        <div className="flex items-center gap-3" aria-hidden="true">
          <div className="h-px flex-1 bg-[var(--border)]" />
          <span className="text-sm font-medium text-[var(--muted)]">or</span>
          <div className="h-px flex-1 bg-[var(--border)]" />
        </div>
        <button type="button" onClick={() => void handleGoogle()} disabled={loading} className="esr-outline-button flex min-h-12 w-full items-center justify-center gap-3 rounded-xl px-4 py-3 text-base font-semibold disabled:cursor-not-allowed disabled:opacity-60">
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
