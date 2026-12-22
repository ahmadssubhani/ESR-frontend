'use client'

import * as Dialog from '@radix-ui/react-dialog'
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, X } from 'lucide-react'
import { WorkspaceHeading } from '@/components/workspace/WorkspaceUI'
import { IMAGE_ACCEPT, imageFileProblem } from '@/lib/image-files'

export type MenuItem = {
  id: string
  name: string
  description: string | null
  price: number
  category: string | null
  photo_url: string | null
  available: boolean
}

type DishForm = { name: string; description: string; price: string; category: string; available: boolean }
const EMPTY_FORM: DishForm = { name: '', description: '', price: '', category: '', available: true }
const inputClass =
  'h-12 w-full rounded-xl border border-[var(--input-border)] bg-white px-3.5 text-base text-[var(--plum)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]'

async function readError(response: Response, fallback: string) {
  const body = await response.json().catch(() => null)
  return (body && typeof body.error === 'string' && body.error) || fallback
}

async function uploadDishPhoto(id: string, file: File): Promise<MenuItem | string> {
  const body = new FormData()
  body.append('file', file)
  const response = await fetch(`/api/workspace/menu/${id}/photo`, { method: 'POST', body })
  if (!response.ok) return readError(response, 'The photo could not be uploaded.')
  return response.json()
}

export default function MenuManager({ items: initialItems }: { items: MenuItem[] }) {
  const router = useRouter()
  const [items, setItems] = useState<MenuItem[]>(initialItems)
  const [editing, setEditing] = useState<MenuItem | null>(null)
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [formError, setFormError] = useState('')
  const [pageError, setPageError] = useState('')
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState<DishForm>(EMPTY_FORM)
  const [photo, setPhoto] = useState<File | null>(null)
  const [removePhoto, setRemovePhoto] = useState(false)

  function replaceItem(next: MenuItem) {
    setItems((current) => current.map((row) => (row.id === next.id ? next : row)))
  }

  function openDialog(item: MenuItem | null) {
    setEditing(item)
    setForm(item ? { name: item.name, description: item.description || '', price: String(item.price), category: item.category || '', available: item.available } : EMPTY_FORM)
    setPhoto(null)
    setRemovePhoto(false)
    setFormError('')
    setOpen(true)
  }

  async function saveDish(event: React.FormEvent) {
    event.preventDefault()
    const price = Number(form.price)
    if (!form.name.trim()) return setFormError('Enter the dish name.')
    if (form.price === '' || !Number.isFinite(price) || price < 0) return setFormError('Enter a valid price in PKR.')
    if (photo) {
      const problem = imageFileProblem(photo)
      if (problem) return setFormError(problem)
    }
    setSaving(true)
    setFormError('')
    setPageError('')
    setNotice('')
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        price,
        category: form.category.trim() || null,
        available: form.available,
      }
      const response = await fetch(editing ? `/api/workspace/menu/${editing.id}` : '/api/workspace/menu', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!response.ok) return setFormError(await readError(response, 'Could not save this dish.'))
      let dish: MenuItem = await response.json()
      setItems((current) => (editing ? current.map((row) => (row.id === dish.id ? dish : row)) : [dish, ...current]))

      let photoProblem = ''
      if (photo) {
        const result = await uploadDishPhoto(dish.id, photo)
        if (typeof result === 'string') photoProblem = result
        else dish = result
      } else if (removePhoto && editing?.photo_url) {
        const removed = await fetch(`/api/workspace/menu/${dish.id}/photo`, { method: 'DELETE' })
        if (removed.ok) dish = await removed.json()
        else photoProblem = await readError(removed, 'The photo could not be removed.')
      }
      replaceItem(dish)
      setOpen(false)
      if (photoProblem) setPageError(`${dish.name} was saved, but the photo was not: ${photoProblem}`)
      else setNotice(editing ? `${dish.name} updated.` : `${dish.name} added to your menu.`)
      router.refresh()
    } catch {
      setFormError('Could not save this dish. Check your connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  async function toggleAvailable(item: MenuItem) {
    setBusyId(item.id)
    setPageError('')
    setNotice('')
    try {
      const response = await fetch(`/api/workspace/menu/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ available: !item.available }),
      })
      if (!response.ok) return setPageError(await readError(response, 'Could not update this dish.'))
      replaceItem(await response.json())
      router.refresh()
    } catch {
      setPageError('Could not update this dish. Check your connection and try again.')
    } finally {
      setBusyId(null)
    }
  }

  async function deleteDish(item: MenuItem) {
    if (!window.confirm(`Delete ${item.name} from your menu? This cannot be undone.`)) return
    setBusyId(item.id)
    setPageError('')
    setNotice('')
    try {
      const response = await fetch(`/api/workspace/menu/${item.id}`, { method: 'DELETE' })
      if (!response.ok) return setPageError(await readError(response, 'Could not delete this dish.'))
      setItems((current) => current.filter((row) => row.id !== item.id))
      setNotice(`${item.name} deleted.`)
      router.refresh()
    } catch {
      setPageError('Could not delete this dish. Check your connection and try again.')
    } finally {
      setBusyId(null)
    }
  }

  const currentPhoto = editing?.photo_url && !removePhoto ? editing.photo_url : null
  const photoPreview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo])
  useEffect(() => () => { if (photoPreview) URL.revokeObjectURL(photoPreview) }, [photoPreview])

  return (
    <>
      <WorkspaceHeading eyebrow="MY RESTAURANT" title="Menu" action={{ label: '+ Add dish', onClick: () => openDialog(null) }} />
      {pageError && <p role="alert" className="mb-4 rounded-xl bg-[#FBE9E5] px-4 py-3 text-sm font-semibold text-[var(--crimson)]">{pageError}</p>}
      {notice && <p role="status" aria-live="polite" className="mb-4 rounded-xl bg-[var(--surface-soft)] px-4 py-3 text-sm font-semibold text-[var(--plum)]">{notice}</p>}
      {items.length === 0 ? (
        <div className="rounded-[20px] bg-[#FBE9E5] px-6 py-16 text-center text-base text-[var(--muted)]">
          Add your first dish to show it on your restaurant page.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <article key={item.id} className="relative overflow-hidden rounded-[20px] border border-[var(--border)] bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {item.photo_url && <img src={item.photo_url} alt={item.name} className="h-40 w-full object-cover" />}
              <div className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="esr-serif text-xl font-bold text-[var(--plum)]">{item.name}</h2>
                  <span className="whitespace-nowrap text-sm font-semibold text-[var(--plum)]">PKR {Number(item.price).toLocaleString('en-PK')}</span>
                </div>
                {item.category && <p className="mt-1 text-sm text-[var(--muted)]">{item.category}</p>}
                {item.description && <p className="mt-3 text-base text-[var(--foreground)]">{item.description}</p>}
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
                  <span className="mr-auto rounded-full bg-[#FBE9E5] px-3 py-1 text-sm font-semibold text-[var(--plum)]">{item.available ? 'Available' : 'Paused'}</span>
                  {busyId === item.id && <Loader2 aria-label="Working" size={18} className="animate-spin text-[var(--plum)]" />}
                  <button type="button" disabled={busyId === item.id} onClick={() => openDialog(item)} aria-label={`Edit ${item.name}`} className="min-h-10 rounded-[10px] border border-[var(--border)] bg-white px-3 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-soft)] disabled:opacity-50">
                    Edit
                  </button>
                  <button type="button" disabled={busyId === item.id} onClick={() => toggleAvailable(item)} aria-label={`${item.available ? 'Pause' : 'Make available'} ${item.name}`} className="min-h-10 rounded-[10px] border border-[var(--border)] bg-white px-3 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-soft)] disabled:opacity-50">
                    {item.available ? 'Pause' : 'Make available'}
                  </button>
                  <button type="button" disabled={busyId === item.id} onClick={() => deleteDish(item)} aria-label={`Delete ${item.name}`} className="min-h-10 rounded-[10px] px-2 text-sm font-semibold text-[var(--crimson)] underline disabled:opacity-50">
                    Delete
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Dialog.Root open={open} onOpenChange={(next) => !saving && setOpen(next)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--plum)]/55 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[24px] border border-[var(--border)] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <Dialog.Title className="esr-serif text-3xl font-bold text-[var(--plum)]">{editing ? 'Edit dish' : 'Add dish'}</Dialog.Title>
              <Dialog.Close asChild>
                <button type="button" aria-label="Close" disabled={saving} className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#FBE9E5] text-[var(--plum)]">
                  <X aria-hidden="true" size={20} />
                </button>
              </Dialog.Close>
            </div>
            <Dialog.Description className="sr-only">Dish name, price, category, description, photo and availability.</Dialog.Description>
            <form onSubmit={saveDish} noValidate className="mt-5 space-y-4">
              {formError && <p role="alert" className="rounded-xl bg-[#FBE9E5] p-3 text-sm font-semibold text-[var(--crimson)]">{formError}</p>}
              <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
                Dish name*
                <input required maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className={inputClass} />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
                Description
                <textarea rows={3} maxLength={400} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="rounded-xl border border-[var(--input-border)] p-3.5 text-base" />
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
                  Price (PKR)*
                  <input required type="number" min="0" step="1" inputMode="numeric" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} className={inputClass} />
                </label>
                <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
                  Category
                  <input maxLength={60} placeholder="e.g. Mains" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} className={inputClass} />
                </label>
              </div>
              <div className="grid gap-2">
                <span className="text-sm font-semibold text-[var(--plum)]">Photo (JPG, PNG or WebP, max 1 MB)</span>
                {(photo || currentPhoto) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photoPreview || currentPhoto!} alt="Dish photo preview" className="h-32 w-full rounded-xl object-cover" />
                )}
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex min-h-11 cursor-pointer items-center rounded-[10px] border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-soft)] focus-within:outline focus-within:outline-2 focus-within:outline-[var(--focus)]">
                    {photo || currentPhoto ? 'Replace photo' : 'Upload photo'}
                    <input
                      type="file"
                      accept={IMAGE_ACCEPT}
                      onChange={(event) => {
                        const file = event.target.files?.[0] || null
                        setFormError(file ? imageFileProblem(file) || '' : '')
                        setPhoto(file && !imageFileProblem(file) ? file : null)
                        setRemovePhoto(false)
                        event.currentTarget.value = ''
                      }}
                      className="sr-only"
                    />
                  </label>
                  {(photo || currentPhoto) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (photo) setPhoto(null)
                        else setRemovePhoto(true)
                      }}
                      className="min-h-11 px-2 text-sm font-semibold text-[var(--crimson)] underline"
                    >
                      Remove photo
                    </button>
                  )}
                  {!photo && !currentPhoto && <span className="text-sm text-[var(--muted)]">No photo</span>}
                </div>
              </div>
              <label className="flex min-h-11 items-center gap-3 text-sm font-semibold text-[var(--plum)]">
                <input type="checkbox" checked={form.available} onChange={(event) => setForm({ ...form, available: event.target.checked })} className="h-5 w-5 accent-[var(--crimson)]" />
                Available to order
              </label>
              <div className="flex justify-end gap-3 pt-1">
                <Dialog.Close asChild>
                  <button type="button" disabled={saving} className="min-h-11 rounded-[10px] border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--plum)]">Cancel</button>
                </Dialog.Close>
                <button disabled={saving} className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[var(--crimson)] px-5 text-sm font-bold text-white disabled:opacity-60">
                  {saving && <Loader2 aria-hidden="true" size={16} className="animate-spin" />}
                  {saving ? 'Saving…' : editing ? 'Save dish' : 'Add dish'}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}
