'use client'

import * as Dialog from '@radix-ui/react-dialog'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { X } from 'lucide-react'

export type VoucherItem = {
  id: string
  restaurantId: string | null
  restaurantName: string
  offerName: string
  percentLabel: string | null
  state: 'awaiting' | 'verified' | 'expired'
  code: string | null
  reviewed: boolean
  termsLine: string
  validLine: string | null
  billLine: string | null
  claimedOn: string
}

const STATE_TITLE: Record<VoucherItem['state'], string> = {
  awaiting: 'Awaiting verification',
  verified: 'Verified',
  expired: 'Expired',
}

/** How often the page checks for codes the restaurant has just verified. */
const REFRESH_MS = 15_000

/**
 * The diner's vouchers. Codes waiting for the restaurant team refresh on their own, so a code
 * turns "Verified" shortly after the restaurant verifies it.
 */
export default function VoucherList({ items, highlightId }: { items: VoucherItem[]; highlightId: string | null }) {
  const router = useRouter()
  const [shown, setShown] = useState<VoucherItem | null>(null)
  const highlightRef = useRef<HTMLElement>(null)
  const hasAwaiting = items.some((item) => item.state === 'awaiting')

  useEffect(() => {
    highlightRef.current?.scrollIntoView({ block: 'center' })
    highlightRef.current?.focus({ preventScroll: true })
  }, [highlightId])

  useEffect(() => {
    if (!hasAwaiting) return
    const refresh = () => {
      if (document.visibilityState === 'visible') router.refresh()
    }
    const timer = window.setInterval(refresh, REFRESH_MS)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [hasAwaiting, router])

  return (
    <>
      <div className="space-y-4">
        {items.map((item) => {
          const isNew = item.id === highlightId
          return (
            <article
              key={item.id}
              ref={isNew ? highlightRef : undefined}
              tabIndex={isNew ? -1 : undefined}
              aria-labelledby={`voucher-${item.id}-state`}
              className={`rounded-2xl border bg-white p-5 outline-none sm:p-6 ${isNew ? 'border-[var(--crimson)] ring-2 ring-[var(--crimson)]/30' : 'border-[var(--border)]'}`}
            >
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--crimson)]">
                {item.restaurantName}{item.percentLabel ? ` · ${item.percentLabel} off` : ''}
              </p>
              <h2 id={`voucher-${item.id}-state`} className="esr-serif mt-3 text-xl font-semibold text-[var(--plum)]">
                {STATE_TITLE[item.state]}
                {isNew && <span className="ml-2 align-middle rounded-full bg-[var(--crimson)] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">New</span>}
              </h2>

              {item.state === 'awaiting' && item.code && (
                <>
                  <div className="mt-3 rounded-xl border border-dashed border-[var(--crimson)]/60 bg-[#FFF0EE] px-4 py-5 text-center">
                    <p className="select-all font-mono text-2xl tracking-[0.2em] text-[var(--plum)] sm:text-3xl">{item.code}</p>
                  </div>
                  <p className="mt-3 text-sm text-[var(--muted)]">Show this code to the restaurant team to apply your discount.</p>
                </>
              )}
              {item.state === 'verified' && (
                <p className="mt-2 text-sm text-[var(--muted)]">{item.reviewed ? 'Review submitted · ' : ''}Discount applied</p>
              )}
              {item.state === 'expired' && (
                <p className="mt-2 text-sm text-[var(--muted)]">{item.reviewed ? 'Review submitted · ' : ''}The offer ended before this code was used</p>
              )}

              <div className="mt-3 flex flex-wrap gap-2">
                {item.state === 'awaiting' && item.code && (
                  <button type="button" onClick={() => setShown(item)} className="min-h-11 rounded-[10px] bg-[var(--crimson)] px-4 text-sm font-bold text-white">
                    Show voucher
                  </button>
                )}
                {item.restaurantId && (
                  <Link href={`/restaurants/${item.restaurantId}`} className="inline-flex min-h-11 items-center rounded-[10px] border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--plum)]">
                    View restaurant
                  </Link>
                )}
              </div>

              {item.billLine && <p className="mt-3 text-sm text-[var(--plum)]">{item.billLine}</p>}
              <p className="mt-2 text-xs text-[var(--muted)]">{[item.offerName, item.termsLine, `Claimed ${item.claimedOn}`].filter(Boolean).join(' · ')}</p>
            </article>
          )
        })}
      </div>

      <Dialog.Root open={Boolean(shown)} onOpenChange={(open) => { if (!open) setShown(null) }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--plum)]/55 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[24px] border border-[var(--border)] bg-white p-6 text-center shadow-2xl sm:p-8">
            {shown && (
              <>
                <div className="flex justify-end">
                  <Dialog.Close asChild>
                    <button type="button" aria-label="Close" className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#FBE9E5] text-[var(--plum)]">
                      <X aria-hidden="true" size={20} />
                    </button>
                  </Dialog.Close>
                </div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--crimson)]">{shown.restaurantName}</p>
                <Dialog.Title className="esr-serif mt-2 text-3xl font-bold text-[var(--plum)]">
                  {shown.percentLabel ? `${shown.percentLabel} off` : shown.offerName}
                </Dialog.Title>
                <Dialog.Description className="mt-2 text-sm text-[var(--muted)]">
                  Show this screen to the restaurant team. They enter the code and your bill to apply the discount.
                </Dialog.Description>
                <div className="mt-5 rounded-2xl border-2 border-dashed border-[var(--crimson)] bg-[#FFF0EE] px-4 py-7">
                  <p className="select-all font-mono text-4xl font-semibold tracking-[0.18em] text-[var(--plum)]">{shown.code}</p>
                </div>
                {shown.termsLine && <p className="mt-4 text-sm text-[var(--plum)]">{shown.termsLine}</p>}
                {shown.validLine && <p className="mt-1 text-sm text-[var(--muted)]">{shown.validLine}</p>}
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}
