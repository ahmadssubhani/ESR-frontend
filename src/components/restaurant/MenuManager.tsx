'use client'

import * as Dialog from '@radix-ui/react-dialog'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { WorkspaceHeading } from '@/components/workspace/WorkspaceUI'

export type MenuItem = {
  id: string
  name: string
  description: string | null
  price: number
  category: string | null
  photo_url: string | null
  available: boolean
}
const inputClass = 'h-12 w-full rounded-xl border border-[var(--input-border)] bg-white px-3.5 text-base text-[var(--plum)]'

export default function MenuManager({
  restaurantId,
  items: initialItems,
  previewMode = false,
}: {
  restaurantId: string
  items: MenuItem[]
  previewMode?: boolean
}) {
  const router = useRouter()
  const [items, setItems] = useState<MenuItem[]>(initialItems)
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState({ name: '', description: '', price: '', category: '', available: true })
  const [photo, setPhoto] = useState<File | null>(null)

  async function addItem(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError('')

    if (previewMode) {
      let photoUrl: string | null = null
      if (photo) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(photo.type) || photo.size > 1024 * 1024) {
          setError('Use a JPG, PNG or WebP image up to 1 MB.')
          setSaving(false)
          return
        }
        photoUrl = URL.createObjectURL(photo)
      }
      setItems((current) => [
        {
          id: `preview-dish-${Date.now()}`,
          name: form.name.trim(),
          description: form.description.trim() || null,
          price: Number(form.price),
          category: form.category.trim() || null,
          photo_url: photoUrl,
          available: form.available,
        },
        ...current,
      ])
      setOpen(false)
      setForm({ name: '', description: '', price: '', category: '', available: true })
      setPhoto(null)
      setSaving(false)
      return
    }

    const supabase = createClient()
    let photoUrl: string | null = null
    try {
      if (photo) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(photo.type) || photo.size > 1024 * 1024) {
          setError('Use a JPG, PNG or WebP image up to 1 MB.')
          return
        }
        const path = `${restaurantId}/menu/${crypto.randomUUID()}-${photo.name.replace(/[^\w.-]/g, '-')}`
        const { error: uploadError } = await supabase.storage.from('restaurant-images').upload(path, photo, { contentType: photo.type })
        if (uploadError) {
          setError(uploadError.message)
          return
        }
        photoUrl = supabase.storage.from('restaurant-images').getPublicUrl(path).data.publicUrl
      }
      const { data: created, error: insertError } = await supabase
        .from('menu_items')
        .insert({
          restaurant_id: restaurantId,
          name: form.name.trim(),
          description: form.description.trim() || null,
          price: Number(form.price),
          category: form.category.trim() || null,
          photo_url: photoUrl,
          available: form.available,
        })
        .select('id, name, description, price, category, photo_url, available')
        .single()
      if (insertError) {
        setError(insertError.message)
        return
      }
      if (created) setItems((current) => [created, ...current])
      setOpen(false)
      setForm({ name: '', description: '', price: '', category: '', available: true })
      setPhoto(null)
      router.refresh()
    } catch {
      setError('Could not save this dish. Check your connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  async function updateItem(item: MenuItem, changes: Partial<Omit<MenuItem, 'id'>>) {
    if (previewMode) {
      setItems((current) => current.map((row) => (row.id === item.id ? { ...row, ...changes } : row)))
      return
    }
    const { error: updateError } = await createClient().from('menu_items').update(changes).eq('id', item.id)
    if (updateError) {
      setError(updateError.message)
      return
    }
    setItems((current) => current.map((row) => (row.id === item.id ? { ...row, ...changes } : row)))
    router.refresh()
  }

  return (
    <>
      <WorkspaceHeading
        eyebrow="MY RESTAURANT"
        title="Menu"
        action={{
          label: '+ Add dish',
          onClick: () => {
            setError('')
            setOpen(true)
          },
        }}
      />
      {error && (
        <p role="alert" className="mb-4 rounded-xl bg-[#FBE9E5] px-4 py-3 text-sm font-semibold text-[var(--plum)]">
          {error}
        </p>
      )}
      {items.length === 0 ? (
        <div className="rounded-[20px] bg-[#FBE9E5] px-6 py-16 text-center text-base text-[var(--muted)]">
          Add your first dish to show it on your restaurant page.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <article key={item.id} className="overflow-hidden rounded-[20px] border border-[var(--border)] bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {item.photo_url && <img src={item.photo_url} alt={item.name} className="h-40 w-full object-cover" />}
              <div className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="esr-serif text-xl font-bold text-[var(--plum)]">{item.name}</h2>
                  <span className="whitespace-nowrap text-sm font-semibold text-[var(--plum)]">
                    PKR {Number(item.price).toLocaleString('en-PK')}
                  </span>
                </div>
                {item.category && <p className="mt-1 text-sm text-[var(--muted)]">{item.category}</p>}
                {item.description && <p className="mt-3 text-base text-[var(--foreground)]">{item.description}</p>}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                  <span className="rounded-full bg-[#FBE9E5] px-3 py-1 text-sm font-semibold text-[var(--plum)]">
                    {item.available ? 'Available' : 'Paused'}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateItem(item, { available: !item.available })}
                    className="min-h-10 rounded-[10px] border border-[var(--border)] bg-white px-3 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-soft)]"
                  >
                    {item.available ? 'Pause' : 'Make available'}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--plum)]/55 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[24px] border border-[var(--border)] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <Dialog.Title className="esr-serif text-3xl font-bold text-[var(--plum)]">Add dish</Dialog.Title>
              <Dialog.Close asChild>
                <button type="button" aria-label="Close" className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#FBE9E5] text-[var(--plum)]">
                  <X aria-hidden="true" size={20} />
                </button>
              </Dialog.Close>
            </div>
            <form onSubmit={addItem} className="mt-5 space-y-4">
              {error && <p role="alert" className="rounded-xl bg-[#FBE9E5] p-3 text-sm font-semibold text-[var(--plum)]">{error}</p>}
              <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
                Dish name*
                <input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className={inputClass} />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
                Description
                <textarea rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="rounded-xl border border-[var(--input-border)] p-3.5 text-base" />
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
                  Price (PKR)*
                  <input required type="number" min="0" step="0.01" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} className={inputClass} />
                </label>
                <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
                  Category
                  <input value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} className={inputClass} />
                </label>
              </div>
              <div className="grid gap-2">
                <span className="text-sm font-semibold text-[var(--plum)]">Photo upload (JPG / PNG / WebP, max 1 MB)</span>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex min-h-11 cursor-pointer items-center rounded-[10px] border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-soft)]">
                    Upload photo
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(event) => setPhoto(event.target.files?.[0] || null)}
                      className="sr-only"
                    />
                  </label>
                  <span className="text-sm text-[var(--muted)]">{photo ? photo.name : 'No file selected'}</span>
                </div>
              </div>
              <label className="flex min-h-11 items-center gap-3 text-sm font-semibold text-[var(--plum)]">
                <input type="checkbox" checked={form.available} onChange={(event) => setForm({ ...form, available: event.target.checked })} className="h-5 w-5 accent-[var(--crimson)]" />
                Available
              </label>
              <div className="flex justify-end gap-3 pt-1">
                <Dialog.Close asChild>
                  <button type="button" className="min-h-11 rounded-[10px] border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--plum)]">Cancel</button>
                </Dialog.Close>
                <button disabled={saving} className="min-h-11 rounded-[10px] bg-[var(--crimson)] px-5 text-sm font-bold text-white disabled:opacity-60">
                  {saving ? 'Saving…' : 'Add dish'}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}
