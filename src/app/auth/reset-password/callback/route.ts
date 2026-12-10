import { NextRequest } from 'next/server'
import { createCallbackSupabaseClient } from '@/lib/auth/callback-client'

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const resetPage = new URL('/auth/reset-password', origin)
  const code = searchParams.get('code')
  const tokenHash = searchParams.get('token_hash')
  const otpType = searchParams.get('type')

  const { supabase, redirectWithCookies } = await createCallbackSupabaseClient(request)

  if (!code && !tokenHash) {
    return redirectWithCookies(resetPage)
  }

  try {
    if (tokenHash && otpType === 'recovery') {
      const { error } = await supabase.auth.verifyOtp({
        type: 'recovery',
        token_hash: tokenHash,
      })
      if (error) {
        console.error('Password reset link verification failed:', error.message)
      }
    } else if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code)
      if (error) {
        console.error('Password reset link exchange failed:', error.message)
      }
    }
  } catch (error) {
    console.error('Could not complete the password reset link:', error)
  }

  return redirectWithCookies(resetPage)
}
