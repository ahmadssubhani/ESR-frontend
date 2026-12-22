'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import PasswordInput from '@/components/ui/password-input'
import { useRouter } from 'next/navigation'
import { AlertCircle, MailCheck } from 'lucide-react'
import AuthPageShell from '@/components/auth/AuthPageShell'
import { ButtonLoader } from '@/components/ui/loader'
import { clearBrowserCookie, RECOVERY_COOKIE } from '@/lib/auth/auth-cookies'
import { signOutBrowserUser } from '@/lib/auth/browser-session'
import { createClient } from '@/lib/supabase/client'
import { toast } from 'sonner'

type ResetPageState = 'checking' | 'invalid' | 'ready' | 'complete'

export default function ResetPasswordPage() {
  const router = useRouter()
  const callbackRedirectStarted = useRef(false)
  const [pageState, setPageState] = useState<ResetPageState>('checking')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [invalidMessage, setInvalidMessage] = useState('Request a new reset link and open it from the same browser.')
  const [status, setStatus] = useState('')
  const [accountDestination, setAccountDestination] = useState('/user/profile')

  useEffect(() => {
    let active = true
    const supabase = createClient()

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return
      if ((event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') && session?.user) {
        setPageState('ready')
      }
    })

    async function establishRecoverySession() {
      const searchParams = new URLSearchParams(window.location.search)
      const hashRaw = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash
      const hashParams = new URLSearchParams(hashRaw)

      const urlError =
        searchParams.get('error_description') ||
        searchParams.get('error') ||
        hashParams.get('error_description') ||
        hashParams.get('error')

      if (urlError) {
        if (!active) return
        setInvalidMessage(urlError)
        setPageState('invalid')
        window.history.replaceState(null, '', '/auth/reset-password')
        return
      }

      const tokenHash = searchParams.get('token_hash')
      const otpType = searchParams.get('type')
      const code = searchParams.get('code')
      if (code || (tokenHash && otpType === 'recovery')) {
        if (!callbackRedirectStarted.current) {
          callbackRedirectStarted.current = true
          const callbackUrl = new URL('/auth/callback', window.location.origin)
          callbackUrl.search = window.location.search
          callbackUrl.searchParams.set('flow', 'recovery')
          window.location.replace(callbackUrl.toString())
        }
        return
      }

      const accessToken = hashParams.get('access_token')
      const refreshToken = hashParams.get('refresh_token')

      try {
        if (accessToken && refreshToken) {
          const { error: sessionError } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          })
          if (sessionError) throw sessionError
        }

        if (window.location.search || window.location.hash) {
          window.history.replaceState(null, '', '/auth/reset-password')
        }

        const { data, error: authError } = await supabase.auth.getUser()
        if (!active) return
        setPageState(authError || !data.user ? 'invalid' : 'ready')
      } catch (authError: unknown) {
        if (!active) return
        console.error('Could not verify the password reset session:', authError)
        if (window.location.search || window.location.hash) {
          window.history.replaceState(null, '', '/auth/reset-password')
        }
        setPageState('invalid')
      }
    }

    void establishRecoverySession()

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  async function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (password.length < 8) {
      const message = 'Password must be at least 8 characters.'
      setError(message)
      setStatus(`Error: ${message}`)
      return
    }
    if (password !== confirmPassword) {
      const message = 'Passwords do not match.'
      setError(message)
      setStatus(`Error: ${message}`)
      return
    }

    setLoading(true)
    setError('')
    setStatus('')
    try {
      const supabase = createClient()
      const { data: updateData, error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) throw updateError

      let destination = '/user/profile'
      if (updateData.user) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', updateData.user.id)
          .maybeSingle()
        if (profile?.role === 'restaurant' || profile?.role === 'owner') {
          destination = '/restaurant/overview'
        }
      }
      setAccountDestination(destination)
      clearBrowserCookie(RECOVERY_COOKIE)
      setPageState('complete')
      setStatus('Your password has been updated.')
      toast.success('Password updated')
      router.refresh()
    } catch (updateError) {
      const message = updateError instanceof Error ? updateError.message : 'Could not update your password. Please try again.'
      setError(message)
      setStatus(`Error: ${message}`)
      toast.error(message)
    } finally {
      setLoading(false)
    }
  }

  async function handleSignInFresh() {
    try {
      await signOutBrowserUser()
      router.replace('/auth/login')
      router.refresh()
    } catch (signOutError) {
      const message = signOutError instanceof Error ? signOutError.message : 'Could not sign out. Please try again.'
      toast.error(message)
    }
  }

  const title = pageState === 'complete'
    ? 'Password updated.'
    : pageState === 'invalid'
      ? 'Reset link unavailable.'
      : 'Choose a new password.'
  const description = pageState === 'complete'
    ? 'Your new password is ready to use.'
    : pageState === 'invalid'
      ? 'This reset link may be expired or already used.'
      : 'Enter a new password for your ESR account.'

  return (
    <AuthPageShell title={title} description={description} size="wide">
      <section aria-label="Choose a new password" className="esr-card space-y-6 p-6 sm:p-8">
        {pageState === 'checking' ? (
          <p role="status" className="flex min-h-12 items-center justify-center text-sm text-[var(--muted)]">
            <ButtonLoader label="Verifying reset link…" />
          </p>
        ) : pageState === 'invalid' ? (
          <div className="text-center">
            <AlertCircle aria-hidden="true" className="mx-auto mb-4 text-[var(--crimson)]" size={40} />
            <p className="text-base leading-7 text-[var(--muted)]">{invalidMessage}</p>
            <Link href="/auth/forgot-password" className="esr-primary-button mt-5 inline-flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-semibold">
              Request a new link
            </Link>
          </div>
        ) : pageState === 'complete' ? (
          <div className="text-center">
            <MailCheck aria-hidden="true" className="mx-auto mb-4 text-[var(--crimson)]" size={40} />
            <p className="text-base leading-7 text-[var(--muted)]">Your password has been reset successfully.</p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <Link href={accountDestination} className="esr-primary-button inline-flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-semibold">
                Continue to your account
              </Link>
              <button
                type="button"
                onClick={() => void handleSignInFresh()}
                className="esr-outline-button inline-flex min-h-11 items-center justify-center rounded-full px-5 text-sm font-semibold"
              >
                Sign in with new password
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={updatePassword} className="space-y-4">
            {error && (
              <p role="alert" className="flex items-start gap-2 rounded-xl border border-[var(--crimson)] bg-[var(--surface-muted)] px-4 py-3 text-sm font-medium text-[var(--plum)]">
                <AlertCircle aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--crimson)]" size={18} />
                <span>{error}</span>
              </p>
            )}
            <div>
              <label htmlFor="reset-password" className="mb-2 block text-base font-semibold text-[var(--plum)]">New password</label>
              <PasswordInput
                id="reset-password"
               
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                minLength={8}
                className="esr-auth-input min-h-12 w-full rounded-xl px-4 text-base"
              />
              <p className="mt-2 text-sm text-[var(--muted)]">At least 8 characters</p>
            </div>
            <div>
              <label htmlFor="confirm-reset-password" className="mb-2 block text-base font-semibold text-[var(--plum)]">Confirm new password</label>
              <PasswordInput
                id="confirm-reset-password"
               
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
                minLength={8}
                className="esr-auth-input min-h-12 w-full rounded-xl px-4 text-base"
              />
            </div>
            <button type="submit" disabled={loading} className="esr-primary-button flex min-h-12 w-full items-center justify-center gap-2 px-4 py-3 text-base disabled:cursor-not-allowed disabled:opacity-60">
              {loading ? <ButtonLoader label="Updating password…" /> : 'Update password'}
            </button>
            <p role="status" aria-live="polite" className="min-h-6 text-sm font-medium text-[var(--muted)]">{status}</p>
          </form>
        )}

        {pageState !== 'complete' && (
          <p className="border-t border-[var(--border)] pt-5 text-center text-sm text-[var(--muted)]">
            Remember your password?{' '}
            <Link href="/auth/login" className="esr-auth-link">Sign in</Link>
          </p>
        )}
      </section>
    </AuthPageShell>
  )
}
