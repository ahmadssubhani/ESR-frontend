import { NextRequest } from 'next/server'
import { ensureUserProfile } from '@/lib/ensure-profile'
import { activateAccountRole, type AccountRole } from '@/lib/auth/activate-role'
import {
  OAUTH_NEXT_COOKIE,
  OAUTH_ROLE_COOKIE,
  RECOVERY_COOKIE,
  safeRedirectPath,
} from '@/lib/auth/auth-cookies'
import { createCallbackSupabaseClient } from '@/lib/auth/callback-client'

function decodeCookieValue(value: string | undefined) {
  if (!value) return undefined
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const tokenHash = searchParams.get('token_hash')
  const otpType = searchParams.get('type')
  const cookieNext = decodeCookieValue(request.cookies.get(OAUTH_NEXT_COOKIE)?.value)
  const next = safeRedirectPath(searchParams.get('next') ?? cookieNext, '/user/offers')
  const cookieRole = decodeCookieValue(request.cookies.get(OAUTH_ROLE_COOKIE)?.value)
  const expectedRole = searchParams.get('role') ?? cookieRole
  const accountRole: AccountRole = expectedRole === 'restaurant' ? 'restaurant' : 'customer'
  const error = searchParams.get('error')
  const errorDescription = searchParams.get('error_description')
  const hasRecoveryCookie = request.cookies.get(RECOVERY_COOKIE)?.value === '1'
  const isPasswordRecovery =
    searchParams.get('flow') === 'recovery' ||
    otpType === 'recovery' ||
    hasRecoveryCookie

  const { supabase, redirectWithCookies } = await createCallbackSupabaseClient(request)

  const resetPage = new URL('/auth/reset-password', origin)
  const requestNewLinkPage = new URL('/auth/forgot-password', origin)
  if (error) {
    if (isPasswordRecovery) {
      console.error('Password recovery callback returned an error:', error, errorDescription)
      return redirectWithCookies(requestNewLinkPage)
    }
    console.error('OAuth error:', error, errorDescription)
    return redirectWithCookies(
      `${origin}/auth/login?role=${accountRole}&error=${encodeURIComponent(errorDescription || error)}`
    )
  }

  if (isPasswordRecovery && !code && !tokenHash) {
    return redirectWithCookies(resetPage)
  }

  if (isPasswordRecovery && tokenHash && otpType === 'recovery') {
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        type: 'recovery',
        token_hash: tokenHash,
      })
      if (verifyError) {
        console.error('Password recovery token verification failed:', verifyError.message)
        return redirectWithCookies(requestNewLinkPage)
      }
      return redirectWithCookies(resetPage)
    } catch (callbackError) {
      console.error('Could not complete the password recovery callback:', callbackError)
      return redirectWithCookies(requestNewLinkPage)
    }
  }

  if (code) {
    console.log('[auth/callback]', {
      host: request.headers.get('host'),
      hasCode: Boolean(code),
      verifierCookies: request.cookies.getAll().map((cookie) => cookie.name).filter((name) => name.includes('code-verifier')),
      allCookieNames: request.cookies.getAll().map((cookie) => cookie.name),
    })

    try {
      const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)

      if (exchangeError) {
        if (isPasswordRecovery) {
          console.error('Password recovery code exchange failed:', exchangeError.message)
          return redirectWithCookies(requestNewLinkPage)
        }
        console.error('Exchange error:', exchangeError)
        return redirectWithCookies(
          `${origin}/auth/login?role=${accountRole}&error=${encodeURIComponent(exchangeError.message)}`
        )
      }

      if (isPasswordRecovery) {
        return redirectWithCookies(resetPage)
      }

      if (data.user) {
        try {
          await ensureUserProfile(data.user)
        } catch (profileErr) {
          console.error('Profile ensure failed after auth:', profileErr)
        }
      }

      const isOAuthUser = Boolean(
        data.user.identities?.some((identity) => identity.provider && identity.provider !== 'email') ||
        (data.user.app_metadata?.provider && data.user.app_metadata.provider !== 'email')
      )

      const activation = await activateAccountRole(data.user.id, accountRole, {
        ensureCustomerForOAuth: accountRole === 'customer' && isOAuthUser,
        user: data.user,
      })
      if (!activation.ok) {
        const { error: signOutError } = await supabase.auth.signOut()
        if (signOutError) console.error('Could not clear the session after account activation failed:', signOutError.message)
        return redirectWithCookies(
          `${origin}/auth/login?role=${accountRole}&error=${encodeURIComponent(activation.error)}`
        )
      }

      let destination = accountRole === 'restaurant' ? '/restaurant/overview' : next
      if (accountRole === 'customer' && (destination === '/business' || !destination.startsWith('/'))) {
        destination = '/user/offers'
      }
      return redirectWithCookies(`${origin}${destination}`)
    } catch (err) {
      console.error(isPasswordRecovery ? 'Could not complete the password recovery callback:' : 'Callback error:', err)
      if (isPasswordRecovery) return redirectWithCookies(requestNewLinkPage)
      return redirectWithCookies(
        `${origin}/auth/login?role=${accountRole}&error=Authentication failed`
      )
    }
  }

  if (isPasswordRecovery) {
    return redirectWithCookies(resetPage)
  }

  // Fallback to /auth/login (not /) so any implicit #type=recovery hash is intercepted instead of hitting /auth/signup.
  return redirectWithCookies(`${origin}/auth/login`)
}
