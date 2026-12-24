'use client'

import {
  clearBrowserCookie,
  OAUTH_NEXT_COOKIE,
  OAUTH_ROLE_COOKIE,
  RECOVERY_COOKIE,
  setBrowserCookie,
} from '@/lib/auth/auth-cookies'
import { createClient } from '@/lib/supabase/client'

/**
 * Starts "Continue with Google". The callback (/auth/callback) reads the role and destination from
 * short-lived cookies. Customers are registered on first sign-in; restaurant owners must have
 * registered their restaurant first. Throws if Google sign-in could not start.
 */
export async function startGoogleSignIn(accountType: 'customer' | 'restaurant', nextPath: string) {
  clearBrowserCookie(RECOVERY_COOKIE)
  setBrowserCookie(OAUTH_ROLE_COOKIE, accountType, 600)
  setBrowserCookie(OAUTH_NEXT_COOKIE, nextPath, 600)
  const { error } = await createClient().auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${window.location.origin}/auth/callback` },
  })
  if (error) throw error
}
