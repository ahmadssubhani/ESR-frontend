'use client'

import { useRef, useState } from 'react'
import { Loader2, Star, Upload } from 'lucide-react'
import { IMAGE_ACCEPT, imageFileProblem, MAX_RESTAURANT_IMAGES } from '@/lib/image-files'

export type RestaurantPhoto = { id: string; image_url: string; storage_path: string | null; cover: boolean; sort_order: number }

function ordered(photos: RestaurantPhoto[]) {
  return [...photos].sort((a, b) => Number(b.cover) - Number(a.cover) || a.sort_order - b.sort_order)
}

async function readError(response: Response, fallback: string) {
  const body = await response.json().catch(() => null)
  return (body && typeof body.error === 'string' && body.error) || fallback
}

/**
 * Restaurant photos. Each action saves immediately through /api/workspace/images, where the
 * file is checked again (real type, 1 MB, five photos at most).
 */
export default function RestaurantPhotos({ initialPhotos }: { initialPhotos: RestaurantPhoto[] }) {
  const [photos, setPhotos] = useState(() => ordered(initialPhotos))
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const addInput = useRef<HTMLInputElement>(null)
  const replaceInput = useRef<HTMLInputElement>(null)
  const replaceTarget = useRef<string | null>(null)
  const remaining = MAX_RESTAURANT_IMAGES - photos.length

  function start(action: string) {
    setBusy(action)
    setError('')
    setMessage('')
  }

  async function addFiles(files: FileList | null) {
    if (!files?.length) return
    const list = Array.from(files)
    if (list.length > remaining) {
      setError(remaining > 0 ? `You can add ${remaining} more photo${remaining === 1 ? '' : 's'} (${MAX_RESTAURANT_IMAGES} at most).` : `You already have ${MAX_RESTAURANT_IMAGES} photos. Remove or replace one.`)
      return
    }
    const problem = list.map((file) => imageFileProblem(file) && `${file.name}: ${imageFileProblem(file)}`).find(Boolean)
    if (problem) {
      setError(problem)
      return
    }
    start('add')
    let added = 0
    try {
      for (const file of list) {
        const body = new FormData()
        body.append('file', file)
        const response = await fetch('/api/workspace/images', { method: 'POST', body })
        if (!response.ok) {
          setError(`${file.name}: ${await readError(response, 'The photo could not be uploaded.')}`)
          break
        }
        const photo: RestaurantPhoto = await response.json()
        added += 1
        setPhotos((current) => ordered([...current, photo]))
      }
      if (added) setMessage(added === 1 ? 'Photo added.' : `${added} photos added.`)
    } catch {
      setError('The upload stopped. Check your connection and try again.')
    } finally {
      setBusy(null)
    }
  }

  async function replace(id: string, file: File | undefined) {
    if (!file) return
    const problem = imageFileProblem(file)
    if (problem) {
      setError(problem)
      return
    }
    start(`replace:${id}`)
    try {
      const body = new FormData()
      body.append('file', file)
      const response = await fetch(`/api/workspace/images/${id}`, { method: 'PUT', body })
      if (!response.ok) {
        setError(await readError(response, 'The photo could not be replaced.'))
        return
      }
      const photo: RestaurantPhoto = await response.json()
      setPhotos((current) => ordered(current.map((item) => (item.id === id ? photo : item))))
      setMessage('Photo replaced.')
    } catch {
      setError('The upload stopped. Check your connection and try again.')
    } finally {
      setBusy(null)
    }
  }

  async function makeCover(id: string) {
    start(`cover:${id}`)
    try {
      const response = await fetch(`/api/workspace/images/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cover: true }),
      })
      if (!response.ok) {
        setError(await readError(response, 'The cover photo could not be changed.'))
        return
      }
      setPhotos((current) => ordered(current.map((item) => ({ ...item, cover: item.id === id }))))
      setMessage('Cover photo updated.')
    } catch {
      setError('Could not reach ESR. Check your connection and try again.')
    } finally {
      setBusy(null)
    }
  }

  async function remove(id: string, label: string) {
    if (!window.confirm(`Remove ${label}? This cannot be undone.`)) return
    start(`remove:${id}`)
    try {
      const response = await fetch(`/api/workspace/images/${id}`, { method: 'DELETE' })
      if (!response.ok) {
        setError(await readError(response, 'The photo could not be removed.'))
        return
      }
      setPhotos((current) => {
        const rest = current.filter((item) => item.id !== id)
        if (rest.length && !rest.some((item) => item.cover)) rest[0] = { ...rest[0], cover: true }
        return ordered(rest)
      })
      setMessage('Photo removed.')
    } catch {
      setError('Could not reach ESR. Check your connection and try again.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <section aria-labelledby="photos-heading" className="mt-6 rounded-[20px] border border-[var(--border)] bg-white p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="photos-heading" className="text-base font-bold text-[var(--plum)]">Photos</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Up to {MAX_RESTAURANT_IMAGES} photos, JPG, PNG or WebP, 1 MB each. The cover appears on your public page and in search.
            Photo changes save straight away.
          </p>
        </div>
        <button
          type="button"
          onClick={() => addInput.current?.click()}
          disabled={Boolean(busy) || remaining <= 0}
          className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-soft)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy === 'add' ? <Loader2 aria-hidden="true" size={16} className="animate-spin" /> : <Upload aria-hidden="true" size={16} />}
          {busy === 'add' ? 'Uploading…' : `Upload photos (${photos.length}/${MAX_RESTAURANT_IMAGES})`}
        </button>
        <input
          ref={addInput}
          type="file"
          accept={IMAGE_ACCEPT}
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            addFiles(event.target.files)
            event.currentTarget.value = ''
          }}
        />
        <input
          ref={replaceInput}
          type="file"
          accept={IMAGE_ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            if (replaceTarget.current) replace(replaceTarget.current, event.target.files?.[0])
            event.currentTarget.value = ''
          }}
        />
      </div>

      {error && <p role="alert" className="mt-4 rounded-xl bg-[#FBE9E5] px-4 py-3 text-sm font-semibold text-[var(--crimson)]">{error}</p>}
      {message && <p role="status" aria-live="polite" className="mt-4 rounded-xl bg-[var(--surface-soft)] px-4 py-3 text-sm font-semibold text-[var(--plum)]">{message}</p>}

      {photos.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-[var(--border)] px-6 py-10 text-center text-sm text-[var(--muted)]">
          No photos yet. Diners see a plain placeholder until you upload your own photos.
        </div>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {photos.map((photo, index) => {
            const label = photo.cover ? 'the cover photo' : `photo ${index + 1}`
            const working = busy?.endsWith(`:${photo.id}`)
            return (
              <li key={photo.id} className="relative overflow-hidden rounded-xl border border-[var(--border)] bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.image_url} alt={photo.cover ? 'Cover photo' : `Restaurant photo ${index + 1}`} className="h-28 w-full object-cover" />
                {working && (
                  <div className="absolute inset-0 flex h-28 items-center justify-center bg-white/70">
                    <Loader2 aria-label="Working" size={22} className="animate-spin text-[var(--plum)]" />
                  </div>
                )}
                <div className="grid gap-1 px-2.5 py-2">
                  <span className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--plum)]">
                    {photo.cover && <Star aria-hidden="true" size={14} className="fill-[var(--crimson)] text-[var(--crimson)]" />}
                    {photo.cover ? 'Cover' : `Photo ${index + 1}`}
                  </span>
                  <div className="flex flex-wrap gap-x-3 gap-y-1">
                    {!photo.cover && (
                      <button type="button" disabled={Boolean(busy)} onClick={() => makeCover(photo.id)} className="min-h-8 text-sm font-semibold text-[var(--plum)] underline disabled:opacity-50">
                        Make cover
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() => {
                        replaceTarget.current = photo.id
                        replaceInput.current?.click()
                      }}
                      aria-label={`Replace ${label}`}
                      className="min-h-8 text-sm font-semibold text-[var(--plum)] underline disabled:opacity-50"
                    >
                      Replace
                    </button>
                    <button type="button" disabled={Boolean(busy)} onClick={() => remove(photo.id, label)} aria-label={`Remove ${label}`} className="min-h-8 text-sm font-semibold text-[var(--crimson)] underline disabled:opacity-50">
                      Remove
                    </button>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
