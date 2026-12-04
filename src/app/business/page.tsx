'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useState } from 'react'
import { AlertCircle, ArrowUpRight } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { setClientPreviewRole } from '@/lib/workspace-preview'

function BusinessSignInContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const suspendedParam = searchParams.get('error') === 'suspended'
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(() =>
    suspendedParam ? 'Your restaurant account has been suspended. Contact your ESR administrator.' : ''
  )
  const [status, setStatus] = useState('')
  const [dinerAccount, setDinerAccount] = useState(false)
  const [suspendedAccount, setSuspendedAccount] = useState(suspendedParam)
  const [checkingSession, setCheckingSession] = useState(true)
  const [adminAccount, setAdminAccount] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)

  useEffect(() => {
    let active = true
    async function routeExistingSession() {
      try {
        const supabase = createClient()
        const { data: { session }, error: sessionError } = await supabase.auth.getSession()
        if (sessionError) throw sessionError
        const user = session?.user
        if (!user) {
          if (active) setCheckingSession(false)
          return
        }
        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('role, status')
          .eq('id', user.id)
          .maybeSingle()
        if (profileError) throw profileError
        if (profile?.role === 'admin') {
          if (active) setAdminAccount(true)
          return
        }
        if (profile?.role === 'restaurant' && profile.status !== 'suspended') {
          router.replace('/restaurant/overview')
          return
        }
        if (active && profile?.role === 'restaurant' && profile.status === 'suspended') {
          setSuspendedAccount(true)
          setError('Your restaurant account has been suspended. Contact your ESR administrator.')
        } else if (active && (profile?.role === 'customer' || profile?.role === 'diner')) {
          setDinerAccount(true)
        } else if (active && !profile) {
          setError('We could not load your account details. Please try again.')
        }
      } catch (accountError) {
        console.error('Business workspace account check failed:', accountError)
        if (active) setError('We could not check your account. Please try again.')
      } finally {
        if (active) setCheckingSession(false)
      }
    }
    void routeExistingSession()
    return () => { active = false }
  }, [router])

  async function signOutSuspended() {
    await createClient().auth.signOut()
    setSuspendedAccount(false)
    setError('')
    router.refresh()
  }

  async function enterPreview(role: 'diner' | 'admin' | 'restaurant') {
    setError('')
    setPreviewLoading(true)
    try {
      const supabase = createClient()
      const { data: { session }, error: sessionError } = await supabase.auth.getSession()
      if (sessionError) throw sessionError
      const user = session?.user

      if (user) {
        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', user.id)
          .maybeSingle()
        if (profileError) throw profileError
        if (profile?.role === 'admin') {
          setClientPreviewRole(role === 'diner' ? null : role)
          router.push(role === 'admin' ? '/admin/dashboard' : role === 'restaurant' ? '/restaurant/overview' : '/user/offers')
          router.refresh()
          return
        }
      }

      setClientPreviewRole(null)
      const next = role === 'admin'
        ? '/admin/dashboard'
        : role === 'restaurant'
          ? '/restaurant/overview'
          : '/user/offers'
      const params = new URLSearchParams({ preview: role, next })
      router.push(`/auth/login?${params.toString()}`)
    } catch (previewError) {
      console.error('Could not check the account before opening a workspace preview:', previewError)
      setError('We could not check your account. Please try again.')
    } finally {
      setPreviewLoading(false)
    }
  }

  async function signOutAdmin() {
    setLoading(true)
    setError('')
    const supabase = createClient()
    const { error: signOutError } = await supabase.auth.signOut()
    if (signOutError) {
      setError('Sign out failed. Please try again.')
      setLoading(false)
      return
    }
    setClientPreviewRole(null)
    setAdminAccount(false)
    setEmail('')
    router.refresh()
    setLoading(false)
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setLoading(true)
    setError('')
    setStatus('')

    const normalizedEmail = email.trim().toLowerCase()
    try {
      const response = await fetch('/api/business/sign-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalizedEmail }),
      })
      const result = await response.json()
      if (!response.ok) setError(result.error || 'Could not send your sign-in link.')
      else setStatus(result.message)
    } catch {
      setError('Could not send your sign-in link. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-[calc(100vh-8rem)] max-w-6xl items-center justify-center px-4 py-12 sm:px-6">
      <section className="w-full max-w-[460px]" aria-labelledby="business-title">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--crimson)]">
          ESR BUSINESS WORKSPACE
        </p>
        <h1 id="business-title" className="mt-3 esr-serif text-4xl font-bold leading-[1.12] text-[var(--plum)] sm:text-[2.65rem]">
          {adminAccount ? 'Business workspace' : 'Your restaurant, in one place.'}
        </h1>
        <p className="mt-3 text-base leading-7 text-[var(--muted)]">
          {adminAccount
            ? 'Choose a preview to explore the diner, restaurant or admin workspace.'
            : 'Sign in with the email your ESR administrator registered for your restaurant. Manage reviews, see your offers and verify diner discounts.'}
        </p>

        {checkingSession ? (
          <p role="status" aria-live="polite" aria-busy="true" className="mt-7 rounded-[20px] bg-[#FBE9E5] p-5 text-base font-semibold text-[var(--plum)]">
            Checking your account…
          </p>
        ) : adminAccount ? (
          <div className="mt-7 rounded-[20px] border border-[var(--border)] bg-white p-6 text-[var(--plum)] shadow-sm">
            <p className="text-base font-semibold">You&apos;re signed in as an ESR administrator.</p>
            <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
              Choose a workspace preview below. You won&apos;t need to sign in again while your administrator session is active.
            </p>
            {error && <p role="alert" className="mt-4 rounded-xl bg-[#FBE9E5] px-4 py-3 text-sm font-semibold">{error}</p>}
            <button
              type="button"
              onClick={() => void signOutAdmin()}
              disabled={loading}
              className="mt-4 inline-flex min-h-11 items-center rounded-[10px] border border-[var(--border)] px-4 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-soft)] disabled:opacity-60"
            >
              {loading ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        ) : dinerAccount ? (
          <div className="mt-7 rounded-[20px] bg-[#FBE9E5] p-6 text-[var(--plum)]">
            <p className="text-base font-semibold">This area is for restaurant teams.</p>
            <p className="mt-1 text-sm text-[var(--muted)]">Browse restaurants and claim diner discounts on Discover.</p>
            <Link href="/discover" className="mt-4 inline-flex min-h-11 items-center rounded-[10px] bg-[var(--crimson)] px-4 text-sm font-bold text-white hover:bg-[var(--crimson-hover)]">
              Back to Discover →
            </Link>
          </div>
        ) : suspendedAccount ? (
          <div className="mt-7 rounded-[20px] bg-[#FBE9E5] p-6 text-[var(--plum)]" role="alert">
            <p className="text-base font-semibold">Account suspended</p>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Your restaurant account has been suspended. Contact your ESR administrator.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" onClick={signOutSuspended} className="min-h-11 rounded-[10px] border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--plum)]">
                Sign out
              </button>
              <Link href="/discover" className="inline-flex min-h-11 items-center rounded-[10px] bg-[var(--crimson)] px-4 text-sm font-bold text-white">
                Go to Discover
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-7 rounded-[20px] border border-[var(--border)] bg-white p-6 shadow-sm sm:p-7">
            <form onSubmit={submit} className="space-y-4">
              {error && (
                <p id="business-error" role="alert" className="flex gap-2 rounded-xl border border-[var(--border)] bg-[#FBE9E5] px-4 py-3 text-sm font-medium text-[var(--plum)]">
                  <AlertCircle aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--crimson)]" size={18} />
                  <span>{error}</span>
                </p>
              )}
              <div>
                <label htmlFor="business-email" className="mb-2 block text-sm font-semibold text-[var(--plum)]">
                  Registered business email
                </label>
                <input
                  id="business-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? 'business-error' : undefined}
                  className="h-12 w-full rounded-xl border border-[var(--input-border)] bg-white px-4 text-base text-[var(--plum)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--focus)]"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="flex h-12 w-full items-center justify-center rounded-[10px] bg-[var(--crimson)] px-5 text-base font-bold text-white hover:bg-[var(--crimson-hover)] disabled:opacity-60"
              >
                {loading ? 'Sending…' : 'Email me a sign-in link →'}
              </button>
              {status && (
                <p role="status" aria-live="polite" className="rounded-xl bg-[#FBE9E5] px-4 py-3 text-sm font-medium text-[var(--plum)]">
                  {status}
                </p>
              )}
              {!status && <p role="status" aria-live="polite" className="sr-only">{status}</p>}
            </form>
          </div>
        )}

        {!adminAccount && (
          <div className="mt-6 rounded-[20px] bg-[#FBE9E5] p-5 text-sm leading-6 text-[var(--plum)]">
            Workspace previews require an ESR administrator sign-in.
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void enterPreview('diner')}
            disabled={checkingSession || previewLoading}
            className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[var(--border)] bg-white px-4 py-2.5 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-soft)]"
          >
            Diner preview <ArrowUpRight aria-hidden="true" size={16} />
          </button>
          <button
            type="button"
            onClick={() => void enterPreview('admin')}
            disabled={checkingSession || previewLoading}
            className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[var(--border)] bg-white px-4 py-2.5 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-soft)]"
          >
            Admin preview <ArrowUpRight aria-hidden="true" size={16} />
          </button>
          <button
            type="button"
            onClick={() => void enterPreview('restaurant')}
            disabled={checkingSession || previewLoading}
            className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[var(--border)] bg-white px-4 py-2.5 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-soft)]"
          >
            Restaurant preview <ArrowUpRight aria-hidden="true" size={16} />
          </button>
        </div>
      </section>
    </main>
  )
}

export default function BusinessSignIn() {
  return (
    <Suspense fallback={<main className="mx-auto flex min-h-[calc(100vh-8rem)] max-w-6xl items-center justify-center px-4 py-12"><p role="status" className="rounded-[20px] bg-[#FBE9E5] p-5 text-base font-semibold text-[var(--plum)]">Loading workspace sign-in…</p></main>}>
      <BusinessSignInContent />
    </Suspense>
  )
}
