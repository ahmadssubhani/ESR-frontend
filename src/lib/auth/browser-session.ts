'use client'

import { clearBrowserCookie, OAUTH_NEXT_COOKIE, OAUTH_ROLE_COOKIE, RECOVERY_COOKIE } from '@/lib/auth/auth-cookies'
import { createClient } from '@/lib/supabase/client'

function clearBrowserAccountData() {
  localStorage.removeItem('user_name')
  localStorage.removeItem('user_phone')
  localStorage.removeItem('user_avatar')
  clearBrowserCookie(RECOVERY_COOKIE)
  clearBrowserCookie(OAUTH_ROLE_COOKIE)
  clearBrowserCookie(OAUTH_NEXT_COOKIE)
  window.dispatchEvent(new Event('user-avatar-changed'))
}

export async function signOutBrowserUser() {
  const { error } = await createClient().auth.signOut({ scope: 'local' })
  if (error) throw error
  clearBrowserAccountData()
}
