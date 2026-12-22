'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  disablePushNotifications,
  enablePushNotifications,
  inspectPushSettings,
  isIOSHomeScreenInstallRequired,
  supportsWebPush,
} from '@/lib/push/client'

type Props = {
  mode: 'banner' | 'settings'
}

type Status = {
  enabled: boolean
  subscribed: boolean
}

export default function PushNotifications({ mode }: Props) {
  const [status, setStatus] = useState<Status | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [unsupported, setUnsupported] = useState(false)
  const [iosInstallRequired, setIosInstallRequired] = useState(false)
  const [permissionDenied, setPermissionDenied] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testMessage, setTestMessage] = useState('')

  async function sendTest() {
    setTesting(true)
    setTestMessage('')
    setError('')
    try {
      const response = await fetch('/api/push/test', { method: 'POST' })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || 'Could not send the test notification.')
      setTestMessage(`${result.message} It should appear within a few seconds.`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not send the test notification.')
    } finally {
      setTesting(false)
    }
  }

  const refresh = useCallback(async () => {
    setUnsupported(!supportsWebPush())
    setIosInstallRequired(isIOSHomeScreenInstallRequired())
    setPermissionDenied('Notification' in window && Notification.permission === 'denied')
    if (!supportsWebPush() || ('Notification' in window && Notification.permission === 'denied')) {
      setStatus({ enabled: false, subscribed: false })
      return
    }

    try {
      setStatus(await inspectPushSettings())
      setError('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load notification settings.')
      setStatus({ enabled: false, subscribed: false })
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0)
    return () => window.clearTimeout(timer)
  }, [refresh])

  async function toggleNotifications() {
    setLoading(true)
    setError('')
    try {
      if (status?.enabled && status.subscribed) await disablePushNotifications()
      else await enablePushNotifications()
      await refresh()
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not update notification settings.'
      await refresh()
      setError(message)
      if ('Notification' in window && Notification.permission === 'denied') setPermissionDenied(true)
    } finally {
      setLoading(false)
    }
  }

  if (mode === 'banner') {
    if (!status || permissionDenied || (status.enabled && status.subscribed)) return null
    return (
      <aside className="mx-auto my-4 flex max-w-7xl flex-col gap-3 rounded-2xl border border-[var(--border)] bg-white px-4 py-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <p className="font-semibold text-[var(--plum)]">Get new restaurant offers</p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {iosInstallRequired
              ? 'On iPhone or iPad, add ESR to your Home Screen before enabling notifications.'
              : unsupported
                ? 'This browser does not support web push notifications. Try a supported browser or device.'
                : error || 'Turn on notifications to hear when restaurants you follow publish an offer.'}
          </p>
        </div>
        {!unsupported && !iosInstallRequired && (
          <button
            type="button"
            onClick={() => void toggleNotifications()}
            disabled={loading}
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-[var(--crimson)] px-5 text-sm font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? 'Enabling…' : 'Enable notifications'}
          </button>
        )}
      </aside>
    )
  }

  return (
    <section aria-labelledby="offer-notifications-heading" className="esr-card mt-4 p-5 sm:p-6">
      <h2 id="offer-notifications-heading" className="esr-serif text-2xl font-semibold text-[var(--plum)]">
        Offer notifications
      </h2>
      <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
        Get a push notification when a restaurant you follow publishes a new offer.
      </p>
      {permissionDenied ? (
        <p role="status" className="mt-4 rounded-lg bg-[var(--surface-muted)] px-4 py-3 text-sm text-[var(--plum)]">
          Notifications are blocked in your browser settings. Allow them for ESR in your browser settings, then return here to enable them.
        </p>
      ) : iosInstallRequired ? (
        <p role="status" className="mt-4 rounded-lg bg-[var(--surface-muted)] px-4 py-3 text-sm text-[var(--plum)]">
          On iPhone or iPad, use Share → Add to Home Screen, open ESR from that icon, then enable notifications here.
        </p>
      ) : unsupported ? (
        <p role="status" className="mt-4 rounded-lg bg-[var(--surface-muted)] px-4 py-3 text-sm text-[var(--plum)]">
          This browser does not support web push notifications. Try a supported browser or device.
        </p>
      ) : (
        <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          aria-pressed={Boolean(status?.enabled && status.subscribed)}
          onClick={() => void toggleNotifications()}
          disabled={loading || !status}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--border)] bg-white px-5 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading
            ? 'Updating…'
            : status?.enabled && status.subscribed
              ? 'Turn off offer notifications'
              : 'Enable notifications'}
        </button>
        {status?.subscribed && (
          <button
            type="button"
            onClick={() => void sendTest()}
            disabled={testing || loading}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--border)] bg-white px-5 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {testing ? 'Sending…' : 'Send me a test notification'}
          </button>
        )}
        </div>
      )}
      <p role="status" aria-live="polite" className={testMessage ? 'mt-3 text-sm text-[var(--plum)]' : 'sr-only'}>{testMessage}</p>
      {error && !permissionDenied && (
        <p role="alert" className="mt-3 text-sm text-[var(--crimson)]">{error}</p>
      )}
    </section>
  )
}
