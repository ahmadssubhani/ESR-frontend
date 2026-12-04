'use client'

import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useState } from 'react'
import { useRouter } from 'next/navigation'

export type WorkspaceReview = {
  id: string
  restaurant_id: string
  restaurant_name: string
  reviewer: string
  rating: number | null
  text: string
  response: string | null
  active: boolean
}

const SUGGESTED_REPLY =
  'Thank you for dining with us. We appreciate your feedback and look forward to welcoming you again!'

export default function WorkspaceReviews({
  reviews: initialReviews,
  admin = false,
  previewMode = false,
}: {
  reviews: WorkspaceReview[]
  admin?: boolean
  previewMode?: boolean
}) {
  const router = useRouter()
  const [reviews, setReviews] = useState<WorkspaceReview[]>(initialReviews)
  const [selected, setSelected] = useState<WorkspaceReview | null>(null)
  const [moderationTarget, setModerationTarget] = useState<WorkspaceReview | null>(null)
  const [response, setResponse] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const [moderating, setModerating] = useState(false)

  function openResponse(review: WorkspaceReview) {
    setSelected(review)
    setResponse('')
    setError('')
  }

  async function publish(event: React.FormEvent) {
    event.preventDefault()
    if (!selected) return
    if (!response.trim()) {
      setError('Write a response before publishing.')
      return
    }
    setSaving(true)
    setError('')

    if (previewMode) {
      const trimmed = response.trim()
      setReviews((current) =>
        current.map((item) => (item.id === selected.id ? { ...item, response: trimmed } : item))
      )
      setSelected(null)
      setStatus('Your response has been published.')
      setSaving(false)
      return
    }

    try {
      const result = await fetch('/api/workspace/review-responses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ review_id: selected.id, response }),
      })
      const data = await result.json()
      if (!result.ok) {
        setError(data.error || 'Could not publish your response.')
        return
      }
      const trimmed = response.trim()
      setReviews((current) =>
        current.map((item) => (item.id === selected.id ? { ...item, response: trimmed } : item))
      )
      setSelected(null)
      setStatus(data.message)
      router.refresh()
    } catch {
      setError('Could not publish your response. Check your connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  async function confirmToggleReview() {
    if (!moderationTarget) return
    const nextActive = !moderationTarget.active
    setModerating(true)

    if (previewMode) {
      setReviews((current) =>
        current.map((item) => (item.id === moderationTarget.id ? { ...item, active: nextActive } : item))
      )
      setStatus(nextActive ? 'Review is visible.' : 'Review is hidden.')
      setModerationTarget(null)
      setModerating(false)
      return
    }

    try {
      const result = await fetch(`/api/admin/reviews/${moderationTarget.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: nextActive }),
      })
      if (!result.ok) {
        const data = await result.json().catch(() => null)
        setStatus(data?.error || 'Could not update review visibility.')
        setModerationTarget(null)
        return
      }
      setReviews((current) =>
        current.map((item) => (item.id === moderationTarget.id ? { ...item, active: nextActive } : item))
      )
      setStatus(nextActive ? 'Review is visible.' : 'Review is hidden.')
      setModerationTarget(null)
      router.refresh()
    } catch {
      setStatus('Could not update review visibility. Check your connection and try again.')
      setModerationTarget(null)
    } finally {
      setModerating(false)
    }
  }

  return (
    <div>
      {status && (
        <p role="status" aria-live="polite" className="mb-4 rounded-xl bg-[#FBE9E5] px-4 py-3 text-sm font-semibold text-[var(--plum)]">
          {status}
        </p>
      )}
      {reviews.length ? (
        <div className="space-y-6">
          {reviews.map((review) => (
            <div key={review.id} className="space-y-3">
              <article className="rounded-[20px] border border-[var(--border)] bg-white p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[var(--muted)]">
                    {review.restaurant_name} · <span className="text-[var(--crimson)]" aria-hidden="true">★</span>{' '}
                    <span className="text-[var(--plum)]">{review.rating != null ? Number(review.rating).toFixed(1) : '—'}</span>
                    <span className="sr-only"> out of 5 stars</span>
                  </p>
                  {!review.active && (
                    <span className="rounded-full bg-[#FBE9E5] px-3 py-1 text-sm font-semibold text-[var(--plum)]">
                      Hidden
                    </span>
                  )}
                </div>
                <h2 className="mt-2 esr-serif text-xl font-bold text-[var(--plum)]">{review.reviewer}</h2>
                <p className="mt-3 whitespace-pre-wrap text-base leading-7 text-[var(--foreground)]">
                  {review.text || 'No written comment.'}
                </p>
                {review.response && (
                  <div className="mt-4 rounded-2xl bg-[#FBE9E5] p-4 sm:p-5">
                    <p className="text-sm font-bold text-[var(--plum)]">Restaurant response</p>
                    <p className="mt-1.5 whitespace-pre-wrap text-base leading-6 text-[var(--plum)]">{review.response}</p>
                  </div>
                )}
              </article>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => openResponse(review)}
                  className="min-h-11 rounded-[10px] border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-soft)]"
                >
                  {review.response ? 'Edit response' : 'Respond to review'}
                </button>
                {admin && (
                  <button
                    type="button"
                    onClick={() => setModerationTarget(review)}
                    className="min-h-11 rounded-[10px] border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--focus)] hover:bg-[var(--surface-soft)]"
                  >
                    {review.active ? 'Hide review' : 'Restore review'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-[20px] bg-[#FBE9E5] p-8 text-center text-base text-[var(--plum)]">
          Reviews will appear here when diners share their experience.
        </div>
      )}

      <Dialog.Root open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null) }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--plum)]/55 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[24px] border border-[var(--border)] bg-white p-6 shadow-2xl sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <Dialog.Title className="esr-serif text-3xl font-bold text-[var(--plum)]">
                Respond to {selected?.reviewer || 'review'}
              </Dialog.Title>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close"
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FBE9E5] text-[var(--plum)] hover:bg-[var(--surface-muted)]"
                >
                  <X aria-hidden="true" size={20} />
                </button>
              </Dialog.Close>
            </div>
            <form onSubmit={publish} className="mt-5 space-y-4">
              <div>
                <label htmlFor="public-response" className="mb-2 block text-sm font-semibold text-[var(--plum)]">
                  Public response
                </label>
                <textarea
                  id="public-response"
                  required
                  maxLength={2000}
                  value={response}
                  onChange={(event) => setResponse(event.target.value)}
                  rows={5}
                  placeholder="Write your reply to this diner..."
                  className="w-full rounded-xl border border-[var(--input-border)] bg-white p-3.5 text-base text-[var(--foreground)] placeholder:text-[var(--muted)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--focus)]"
                />
              </div>
              {error && (
                <p role="alert" className="rounded-xl bg-[#FBE9E5] px-4 py-3 text-sm font-semibold text-[var(--plum)]">
                  {error}
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-11 rounded-[10px] bg-[var(--crimson)] px-5 text-sm font-bold text-white hover:bg-[var(--crimson-hover)] disabled:opacity-60"
                >
                  {saving ? 'Publishing…' : 'Publish response'}
                </button>
                <button
                  type="button"
                  onClick={() => setResponse(SUGGESTED_REPLY)}
                  className="min-h-11 rounded-[10px] border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-soft)]"
                >
                  Use suggested reply
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={Boolean(moderationTarget)} onOpenChange={(open) => { if (!open) setModerationTarget(null) }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--plum)]/55 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-[24px] border border-[var(--border)] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <Dialog.Title className="esr-serif text-2xl font-bold text-[var(--plum)]">
                {moderationTarget?.active ? 'Hide review?' : 'Restore review?'}
              </Dialog.Title>
              <Dialog.Close asChild>
                <button type="button" aria-label="Close" className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#FBE9E5] text-[var(--plum)]">
                  <X aria-hidden="true" size={20} />
                </button>
              </Dialog.Close>
            </div>
            <Dialog.Description className="mt-3 text-base text-[var(--muted)]">
              {moderationTarget?.active
                ? `This will hide ${moderationTarget?.reviewer}'s review from public restaurant pages.`
                : `This will restore ${moderationTarget?.reviewer}'s review on public restaurant pages.`}
            </Dialog.Description>
            <div className="mt-5 flex justify-end gap-3">
              <Dialog.Close asChild>
                <button type="button" className="min-h-11 rounded-[10px] border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--plum)]">
                  Cancel
                </button>
              </Dialog.Close>
              <button
                type="button"
                disabled={moderating}
                onClick={() => void confirmToggleReview()}
                className="min-h-11 rounded-[10px] bg-[var(--crimson)] px-5 text-sm font-bold text-white disabled:opacity-60"
              >
                {moderating ? 'Updating…' : moderationTarget?.active ? 'Hide review' : 'Restore review'}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  )
}
