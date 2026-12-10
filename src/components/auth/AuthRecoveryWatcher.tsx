'use client'

import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export default function AuthRecoveryWatcher() {
  const pathname = usePathname()
  const router = useRouter()

  useEffect(() => {
    if (pathname === '/auth/reset-password') return

    const hash = window.location.hash
    if (hash) {
      const hashParams = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash)
      if (hashParams.get('type') === 'recovery') {
        window.location.replace(`/auth/reset-password${hash}`)
        return
      }
    }

    const { data: { subscription } } = createClient().auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        router.replace('/auth/reset-password')
      }
    })

    return () => {
      subscription.unsubscribe()
    }
  }, [pathname, router])

  return null
}
