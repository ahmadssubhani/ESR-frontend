import { redirect } from 'next/navigation'

const AUTH_CALLBACK_PARAM_KEYS = [
  'code',
  'token_hash',
  'type',
  'flow',
  'next',
  'role',
  'error',
  'error_description',
] as const

export default async function LandingPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams
  const hasAuthParam = ['code', 'token_hash', 'type', 'error', 'error_description'].some((key) => {
    const value = params[key]
    return typeof value === 'string' ? value.length > 0 : Array.isArray(value) && value.length > 0
  })

  if (hasAuthParam) {
    const query = new URLSearchParams()
    for (const key of AUTH_CALLBACK_PARAM_KEYS) {
      const value = params[key]
      if (typeof value === 'string' && value) {
        query.set(key, value)
      } else if (Array.isArray(value) && value[0]) {
        query.set(key, value[0])
      }
    }
    redirect(`/auth/callback?${query.toString()}`)
  }

  // Everyone can browse; an account is only needed to avail a discount.
  redirect('/user/offers')
}
