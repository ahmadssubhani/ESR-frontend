import 'server-only'
import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextRequest, NextResponse } from 'next/server'
import type { Database } from '@/types/database'
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase/server'
import { OAUTH_NEXT_COOKIE, OAUTH_ROLE_COOKIE, RECOVERY_COOKIE } from './auth-cookies'

type PendingCookie = {
  name: string
  value: string
  options?: CookieOptions
}

/**
 * Create a Supabase server client for auth callback Route Handlers and capture
 * any cookies mutated by exchangeCodeForSession / verifyOtp / signOut so they
 * are explicitly attached to NextResponse.redirect responses.
 */
export async function createCallbackSupabaseClient(request: NextRequest) {
  const cookieStore = await cookies()
  const pendingCookies: PendingCookie[] = []

  const supabase = createServerClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          pendingCookies.push({ name, value, options })
          try {
            cookieStore.set(name, value, options)
          } catch {
            // Route Handler redirect responses still receive pendingCookies below.
          }
        })
      },
    },
  })

  function redirectWithCookies(destination: string | URL) {
    const response = NextResponse.redirect(destination)
    for (const { name, value, options } of pendingCookies) {
      response.cookies.set(name, value, options)
    }
    response.cookies.set(RECOVERY_COOKIE, '', { path: '/', maxAge: 0, sameSite: 'lax' })
    response.cookies.set(OAUTH_ROLE_COOKIE, '', { path: '/', maxAge: 0, sameSite: 'lax' })
    response.cookies.set(OAUTH_NEXT_COOKIE, '', { path: '/', maxAge: 0, sameSite: 'lax' })
    return response
  }

  return { supabase, redirectWithCookies }
}
