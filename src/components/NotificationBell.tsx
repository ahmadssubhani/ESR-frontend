'use client'

import * as Dialog from '@radix-ui/react-dialog'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { Bell, Loader2, X } from 'lucide-react'
import type { NotificationType } from '@/types/database'

type Notification = {
  id: string
  type: NotificationType
  title: string
  body: string | null
  href: string | null
  read_at: string | null
  created_at: string
}

const REFRESH_MS = 60_000

function timeAgo(value: string) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60_000))
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short' }).format(new Date(value))
}

/** Header bell: the signed-in user's notifications from /api/notifications. */
export default function NotificationBell({ description }: { description: string }) {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<Notification[]>([])
  const [unread, setUnread] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/notifications', { cache: 'no-store' })
      if (!response.ok) throw new Error()
      const result: { notifications: Notification[]; unread: number } = await response.json()
      setItems(result.notifications)
      setUnread(result.unread)
      setError('')
    } catch {
      setError('Notifications could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load()
    }, REFRESH_MS)
    const onFocus = () => void load()
    window.addEventListener('focus', onFocus)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [load])

  async function markRead(ids: string[] | 'all') {
    const previous = { items, unread }
    const now = new Date().toISOString()
    setItems((current) => current.map((item) => (ids === 'all' || ids.includes(item.id) ? { ...item, read_at: item.read_at || now } : item)))
    setUnread((count) => (ids === 'all' ? 0 : Math.max(0, count - items.filter((item) => ids.includes(item.id) && !item.read_at).length)))
    const response = await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ids === 'all' ? { all: true } : { ids }),
    }).catch(() => null)
    if (!response?.ok) {
      setItems(previous.items)
      setUnread(previous.unread)
      setError('Could not mark as read. Try again.')
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) void load()
      }}
    >
      <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
          className="relative inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--plum)] hover:bg-white"
        >
          <Bell aria-hidden="true" size={20} />
          {unread > 0 && (
            <span className="absolute right-1 top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--crimson)] px-1 text-xs font-bold text-white">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--plum)]/55 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[85dvh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-[var(--border)] bg-white p-5 shadow-2xl sm:p-7">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="esr-serif text-3xl font-bold">Notifications</Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-[var(--muted)]">{description}</Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button type="button" aria-label="Close notifications" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--surface-muted)] text-[var(--plum)] hover:bg-[var(--surface-soft)]">
                <X aria-hidden="true" size={20} />
              </button>
            </Dialog.Close>
          </div>

          {unread > 0 && (
            <button type="button" onClick={() => markRead('all')} className="mb-2 min-h-11 text-sm font-bold text-[var(--crimson)] underline-offset-2 hover:underline">
              Mark all as read
            </button>
          )}
          {error && <p role="alert" className="mb-3 rounded-xl bg-[#FBE9E5] px-4 py-3 text-sm font-semibold text-[var(--crimson)]">{error}</p>}
          {loading && items.length === 0 ? (
            <p role="status" className="flex items-center gap-2 py-8 text-sm text-[var(--muted)]">
              <Loader2 aria-hidden="true" size={16} className="animate-spin" /> Loading notifications…
            </p>
          ) : items.length === 0 && !error ? (
            <p className="rounded-2xl bg-[var(--surface-muted)] px-5 py-10 text-center text-sm text-[var(--muted)]">You have no notifications yet.</p>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {items.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-4 py-4">
                  <div className="flex min-w-0 gap-3">
                    {!item.read_at && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--crimson)]" aria-hidden="true" />}
                    <div className="min-w-0">
                      {item.href ? (
                        <Link
                          href={item.href}
                          onClick={() => {
                            if (!item.read_at) void markRead([item.id])
                            setOpen(false)
                          }}
                          className="font-bold text-[var(--plum)] underline-offset-2 hover:underline"
                        >
                          {item.title}
                        </Link>
                      ) : (
                        <p className="font-bold text-[var(--plum)]">{item.title}</p>
                      )}
                      {item.body && <p className="mt-1 text-sm text-[var(--muted)]">{item.body}</p>}
                      <p className="mt-1 text-xs font-semibold text-[var(--muted)]">
                        {timeAgo(item.created_at)}
                        {!item.read_at && <span className="sr-only">, unread</span>}
                      </p>
                    </div>
                  </div>
                  {!item.read_at && (
                    <button type="button" onClick={() => markRead([item.id])} className="min-h-11 shrink-0 rounded-lg px-2 text-left text-sm font-bold text-[var(--crimson)] underline-offset-2 hover:underline">
                      <span className="sr-only">Mark “{item.title}” </span>Mark as read
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
