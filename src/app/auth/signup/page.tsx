'use client'

import { Suspense, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { AlertCircle, MailCheck } from 'lucide-react'
import AuthPageShell from '@/components/auth/AuthPageShell'
import { createClient } from '@/lib/supabase/client'
import { toast } from 'sonner'
import { ButtonLoader } from '@/components/ui/loader'

type AccountType = 'customer' | 'restaurant'

function SignupForm() {
  const searchParams = useSearchParams()
  const accountType: AccountType = searchParams.get('role') === 'restaurant' ? 'restaurant' : 'customer'
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [restaurantName, setRestaurantName] = useState('')
  const [restaurantPhone, setRestaurantPhone] = useState('')
  const [city, setCity] = useState('')
  const [area, setArea] = useState('')
  const [address, setAddress] = useState('')
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  async function handleSignup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (password.length < 8) {
      const message = 'Password must be at least 8 characters.'
      setError(message)
      setStatus(`Error: ${message}`)
      toast.error(message)
      return
    }

    setLoading(true)
    setError('')
    setStatus('')
    try {
      if (accountType === 'restaurant') {
        const response = await fetch('/api/auth/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            role: accountType,
            full_name: fullName.trim(),
            email: email.trim(),
            password,
            restaurant: {
              name: restaurantName.trim(),
              phone_number: restaurantPhone.trim(),
              city: city.trim(),
              area: area.trim(),
              address: address.trim(),
            },
          }),
        })
        const result: { error?: string; message?: string } | null = await response.json().catch(() => null)
        if (!response.ok) {
          throw new Error(result?.error || result?.message || `Restaurant signup failed (${response.status}). Please try again.`)
        }
      } else {
        const supabase = createClient()
        const { data, error: signupError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: fullName.trim() },
            emailRedirectTo: `${window.location.origin}/auth/callback?role=customer`,
          },
        })
        if (signupError) throw signupError
        if (!data.user) throw new Error('Account creation failed. Please try again.')
        if (data.user.identities?.length === 0) {
          throw new Error('This email is already registered. Sign in with the account type already linked to it.')
        }
      }

      setDone(true)
      setStatus('Check your email to confirm your account.')
      toast.success('Account created — check your email')
    } catch (signupError) {
      const message = signupError instanceof Error ? signupError.message : 'Account creation failed. Please try again.'
      setError(message)
      setStatus(`Error: ${message}`)
      toast.error(message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthPageShell
      title="Create your account"
      description="Join ESR in less than a minute"
      size="wide"
    >
      {done ? (
        <section aria-labelledby="signup-confirmation-title" className="esr-card rounded-3xl p-7 text-center sm:p-8">
          <MailCheck aria-hidden="true" className="mx-auto mb-4 text-[var(--crimson)]" size={40} />
          <h2 id="signup-confirmation-title" className="text-2xl font-normal">Check your email</h2>
          <p className="mt-3 text-base leading-7 text-[var(--muted)]">
            We sent a confirmation link to <strong className="text-[var(--plum)]">{email}</strong>. Use it to activate your {accountType === 'restaurant' ? 'restaurant owner' : 'customer'} account.
          </p>
          <p role="status" aria-live="polite" className="sr-only">{status}</p>
        </section>
      ) : (
        <section aria-label="Create your ESR account" className="esr-card space-y-5 rounded-3xl p-6 sm:p-8">
          <section aria-labelledby="signup-account-type" className="space-y-3">
            <h2 id="signup-account-type" className="text-base font-semibold text-[var(--plum)]">Join ESR as…</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Link
                href="/auth/signup?role=customer"
                aria-current={accountType === 'customer' ? 'page' : undefined}
                className={`flex min-h-28 flex-col justify-center rounded-2xl border p-4 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)] ${
                  accountType === 'customer'
                    ? 'border-[var(--crimson)] bg-[var(--surface-muted)] text-[var(--plum)]'
                    : 'border-[var(--border)] text-[var(--muted)] hover:border-[var(--crimson)]'
                }`}
              >
                <span className="text-base font-semibold"><span aria-hidden="true">🍽️ </span>Food lover</span>
                <span className="mt-1 text-sm leading-5">Discover offers and save deals</span>
              </Link>
              <Link
                href="/auth/signup?role=restaurant"
                aria-current={accountType === 'restaurant' ? 'page' : undefined}
                className={`flex min-h-28 flex-col justify-center rounded-2xl border p-4 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)] ${
                  accountType === 'restaurant'
                    ? 'border-[var(--crimson)] bg-[var(--surface-muted)] text-[var(--plum)]'
                    : 'border-[var(--border)] text-[var(--muted)] hover:border-[var(--crimson)]'
                }`}
              >
                <span className="text-base font-semibold"><span aria-hidden="true">🏪 </span>Restaurant owner</span>
                <span className="mt-1 text-sm leading-5">List your place and post offers</span>
              </Link>
            </div>
          </section>

          <form onSubmit={handleSignup} className="space-y-4">
            {error && (
              <p id="signup-error" role="alert" className="flex items-start gap-2 rounded-xl border border-[var(--crimson)] bg-[var(--surface-muted)] px-4 py-3 text-sm font-medium text-[var(--plum)]">
                <AlertCircle aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--crimson)]" size={18} />
                <span>{error}</span>
              </p>
            )}
            <div>
              <label htmlFor="signup-name" className="mb-2 block text-base font-semibold text-[var(--plum)]">Full name</label>
              <input id="signup-name" type="text" autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} required className="esr-auth-input min-h-12 w-full rounded-xl px-4 text-base" />
            </div>
            <div>
              <label htmlFor="signup-email" className="mb-2 block text-base font-semibold text-[var(--plum)]">Email address</label>
              <input id="signup-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required aria-describedby={error ? 'signup-error' : undefined} className="esr-auth-input min-h-12 w-full rounded-xl px-4 text-base" />
            </div>
            <div>
              <label htmlFor="signup-password" className="mb-2 block text-base font-semibold text-[var(--plum)]">Password</label>
              <input id="signup-password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} aria-describedby={error ? 'signup-error' : 'signup-password-help'} className="esr-auth-input min-h-12 w-full rounded-xl px-4 text-base" />
              <p id="signup-password-help" className="mt-2 text-sm text-[var(--muted)]">At least 8 characters</p>
            </div>

            {accountType === 'restaurant' && (
              <div className="space-y-4 border-t border-[var(--border)] pt-4">
                <p className="text-sm leading-6 text-[var(--muted)]">Tell us about your restaurant. You&apos;ll be able to manage it as soon as your email is confirmed.</p>
                <div>
                  <label htmlFor="restaurant-name" className="mb-2 block text-base font-semibold text-[var(--plum)]">Restaurant name</label>
                  <input id="restaurant-name" type="text" value={restaurantName} onChange={(event) => setRestaurantName(event.target.value)} required className="esr-auth-input min-h-12 w-full rounded-xl px-4 text-base" />
                </div>
                <div>
                  <label htmlFor="restaurant-phone" className="mb-2 block text-base font-semibold text-[var(--plum)]">Restaurant phone</label>
                  <input id="restaurant-phone" type="tel" autoComplete="tel" value={restaurantPhone} onChange={(event) => setRestaurantPhone(event.target.value)} required className="esr-auth-input min-h-12 w-full rounded-xl px-4 text-base" />
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="restaurant-city" className="mb-2 block text-base font-semibold text-[var(--plum)]">City</label>
                    <input id="restaurant-city" type="text" value={city} onChange={(event) => setCity(event.target.value)} required className="esr-auth-input min-h-12 w-full rounded-xl px-4 text-base" />
                  </div>
                  <div>
                    <label htmlFor="restaurant-area" className="mb-2 block text-base font-semibold text-[var(--plum)]">Area</label>
                    <input id="restaurant-area" type="text" value={area} onChange={(event) => setArea(event.target.value)} required className="esr-auth-input min-h-12 w-full rounded-xl px-4 text-base" />
                  </div>
                </div>
                <div>
                  <label htmlFor="restaurant-address" className="mb-2 block text-base font-semibold text-[var(--plum)]">Street address</label>
                  <input id="restaurant-address" type="text" autoComplete="street-address" value={address} onChange={(event) => setAddress(event.target.value)} required className="esr-auth-input min-h-12 w-full rounded-xl px-4 text-base" />
                </div>
              </div>
            )}

            <button type="submit" disabled={loading} className="esr-primary-button inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold disabled:cursor-not-allowed disabled:opacity-60">
              {loading ? <ButtonLoader label="Creating account…" /> : 'Create account'}
            </button>
            <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">{status}</p>
          </form>
        </section>
      )}

      <p className="mt-6 text-center text-base text-[var(--muted)]">
        Already have an account?{' '}
        <Link href={`/auth/login?role=${accountType}`} className="esr-auth-link">Sign in</Link>
      </p>
    </AuthPageShell>
  )
}

export default function SignupPage() {
  return <Suspense fallback={<div className="min-h-[60vh]" />}><SignupForm /></Suspense>
}
