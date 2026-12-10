export const RECOVERY_COOKIE = 'esr_pw_recovery'
export const OAUTH_ROLE_COOKIE = 'esr_oauth_role'
export const OAUTH_NEXT_COOKIE = 'esr_oauth_next'

export function setBrowserCookie(name: string, value: string, maxAgeSeconds: number) {
  if (typeof document === 'undefined') return
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAgeSeconds}; SameSite=Lax`
}

export function clearBrowserCookie(name: string) {
  if (typeof document === 'undefined') return
  document.cookie = `${name}=; path=/; max-age=0; SameSite=Lax`
}

export function safeRedirectPath(value: string | null | undefined, fallback: string) {
  if (!value) return fallback
  try {
    const target = new URL(value, 'https://esr.invalid')
    if (target.origin !== 'https://esr.invalid') return fallback
    return `${target.pathname}${target.search}${target.hash}`
  } catch {
    return fallback
  }
}
