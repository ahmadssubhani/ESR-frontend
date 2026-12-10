'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { AlertCircle, MailCheck } from 'lucide-react'
import AuthPageShell from '@/components/auth/AuthPageShell'
import { ButtonLoader } from '@/components/ui/loader'
import { RECOVERY_COOKIE, setBrowserCookie } from '@/lib/auth/auth-cookies'
import { createClient } from '@/lib/supabase/client'
import { toast } from 'sonner'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  async function sendResetLink(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault()
    setLoading(true)
    setError('')
    setStatus('')

    try {
      // Mark recovery in a short-lived cookie and use the bare /auth/callback path so
      // strict Supabase Redirect URL allowlists never fall back to Site URL (/).
      setBrowserCookie(RECOVERY_COOKIE, '1', 3600)
      const redirectTo = new URL('/auth/callback', window.location.origin).toString()
      const { error: sendError } = await createClient().auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        { redirectTo }
      )
      if (sendError) throw sendError
      setSent(true)
      setStatus(`If an account exists for ${email.trim()}, a password reset link has been sent.`)
      toast.success('Check your email for a password reset link')
    } catch (sendError) {
      const message = sendError instanceof Error ? sendError.message : 'Could not send a reset link. Please try again.'
      setError(message)
      setStatus(`Error: ${message}`)
      toast.error(message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthPageShell
      title={sent ? 'Check your email.' : 'Reset your password.'}
      description={sent
        ? 'Use the secure link in your email to choose a new password.'
        : 'We’ll email you a secure link to reset your password.'}
      size="wide"
    >
      <section aria-label="Reset your password" className="esr-card space-y-6 p-6 sm:p-8">
        {sent ? (
          <div className="text-center">
            <MailCheck aria-hidden="true" className="mx-auto mb-4 text-[var(--crimson)]" size={40} />
            <p className="text-base leading-7 text-[var(--muted)]">
              If an account exists for <strong className="text-[var(--plum)]">{email.trim()}</strong>, we sent a password reset link.
            </p>
            {error && (
              <p role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-[var(--crimson)] bg-[var(--surface-muted)] px-4 py-3 text-left text-sm font-medium text-[var(--plum)]">
                <AlertCircle aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--crimson)]" size={18} />
                <span>{error}</span>
              </p>
            )}
            <button
              type="button"
              onClick={() => void sendResetLink()}
              disabled={loading}
              className="esr-outline-button mt-5 inline-flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? <ButtonLoader label="Sending link…" /> : 'Resend reset link'}
            </button>
            <button
              type="button"
              onClick={() => {
                setSent(false)
                setError('')
                setStatus('')
              }}
              className="mt-4 block w-full text-sm font-semibold text-[var(--crimson)] hover:underline"
            >
              Use a different email
            </button>
            <p role="status" aria-live="polite" className="sr-only">{status}</p>
          </div>
        ) : (
          <form onSubmit={sendResetLink} className="space-y-4">
            {error && (
              <p role="alert" className="flex items-start gap-2 rounded-xl border border-[var(--crimson)] bg-[var(--surface-muted)] px-4 py-3 text-sm font-medium text-[var(--plum)]">
                <AlertCircle aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--crimson)]" size={18} />
                <span>{error}</span>
              </p>
            )}
            <div>
              <label htmlFor="reset-email" className="mb-2 block text-base font-semibold text-[var(--plum)]">Email address</label>
              <input
                id="reset-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                placeholder="you@example.com"
                className="esr-auth-input min-h-12 w-full rounded-xl px-4 text-base placeholder:text-[var(--muted)]"
              />
            </div>
            <button type="submit" disabled={loading} className="esr-primary-button flex min-h-12 w-full items-center justify-center gap-2 px-4 py-3 text-base disabled:cursor-not-allowed disabled:opacity-60">
              {loading ? <ButtonLoader label="Sending link…" /> : 'Send reset link'}
            </button>
            <p role="status" aria-live="polite" className="min-h-6 text-sm font-medium text-[var(--muted)]">{status}</p>
          </form>
        )}

        <p className="border-t border-[var(--border)] pt-5 text-center text-sm text-[var(--muted)]">
          Remember your password?{' '}
          <Link href="/auth/login" className="esr-auth-link">Sign in</Link>
        </p>
      </section>
    </AuthPageShell>
  )
}
