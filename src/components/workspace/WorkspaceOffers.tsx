'use client'

import * as Dialog from '@radix-ui/react-dialog'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown, X } from 'lucide-react'
import { WorkspaceHeading, WorkspaceTable, type WorkspaceRow } from '@/components/workspace/WorkspaceUI'

export type OfferRecord = {
  id: string
  name: string
  restaurant_id: string
  restaurant_name: string
  discount_percent: number | null
  minimum_bill: number | null
  maximum_saving: number | null
  valid_from: string
  valid_till: string
  description: string | null
  status: string
  approval_status: boolean
  expired: boolean
}

type RestaurantOption = { id: string; name: string }

const initialForm = {
  name: '',
  restaurant_id: '',
  discount_percent: '',
  minimum_bill: '',
  maximum_saving: '',
  valid_from: '',
  valid_till: '',
  description: '',
  status: 'active',
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
}

function toPkDatetimeLocal(value: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(value))
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00'
  const hour = get('hour') === '24' ? '00' : get('hour')
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`
}

export default function WorkspaceOffers({
  offers: initialOffers,
  restaurants,
  restaurantId,
  previewMode = false,
}: {
  offers: OfferRecord[]
  restaurants: RestaurantOption[]
  restaurantId?: string
  previewMode?: boolean
}) {
  const router = useRouter()
  const [offers, setOffers] = useState<OfferRecord[]>(initialOffers)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [statusMessage, setStatusMessage] = useState('')
  const [editing, setEditing] = useState<OfferRecord | null>(null)
  const [form, setForm] = useState(initialForm)

  const rows: WorkspaceRow[] = offers.map((offer) => ({
    id: offer.id,
    name: offer.name,
    restaurant: offer.restaurant_name,
    discount: `${offer.discount_percent ?? 0}%`,
    validity: `${formatDate(offer.valid_from)} → ${formatDate(offer.valid_till)}`,
    status:
      offer.status === 'paused'
        ? 'Paused'
        : offer.expired
          ? 'Expired'
          : offer.approval_status
            ? 'Live'
            : 'Awaiting verification',
    _actions: [
      { label: 'Edit', ariaLabel: `Edit ${offer.name}`, actionId: 'edit' },
      {
        label: offer.status === 'paused' ? 'Resume' : 'Pause',
        ariaLabel: `${offer.status === 'paused' ? 'Resume' : 'Pause'} ${offer.name}`,
        actionId: previewMode ? 'toggle-preview' : undefined,
        endpoint: previewMode ? undefined : `/api/workspace/offers/${offer.id}`,
        method: 'PATCH' as const,
        body: { status: offer.status === 'paused' ? 'active' : 'paused' },
      },
    ],
  }))

  function openCreate() {
    setEditing(null)
    setError('')
    setForm({ ...initialForm, restaurant_id: restaurantId || restaurants[0]?.id || '' })
    setDialogOpen(true)
  }

  function openEdit(row: WorkspaceRow) {
    const offer = offers.find((item) => item.id === row.id)
    if (!offer) return
    setEditing(offer)
    setError('')
    setForm({
      name: offer.name,
      restaurant_id: offer.restaurant_id,
      discount_percent: String(offer.discount_percent ?? ''),
      minimum_bill: String(offer.minimum_bill ?? ''),
      maximum_saving: String(offer.maximum_saving ?? ''),
      valid_from: toPkDatetimeLocal(offer.valid_from),
      valid_till: toPkDatetimeLocal(offer.valid_till),
      description: offer.description || '',
      status: offer.status || 'active',
    })
    setDialogOpen(true)
  }

  function togglePreviewOffer(row: WorkspaceRow) {
    setOffers((current) =>
      current.map((item) =>
        item.id === row.id ? { ...item, status: item.status === 'paused' ? 'active' : 'paused' } : item
      )
    )
    setStatusMessage('Offer status updated.')
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError('')

    if (previewMode) {
      const targetRestId = restaurantId || form.restaurant_id
      const restName = restaurants.find((r) => r.id === targetRestId)?.name || 'Restaurant'
      const validFromIso = form.valid_from ? new Date(form.valid_from).toISOString() : new Date().toISOString()
      const validTillIso = form.valid_till ? new Date(form.valid_till).toISOString() : new Date().toISOString()
      if (new Date(validFromIso) >= new Date(validTillIso)) {
        setError('Valid to must be after Valid from.')
        setSaving(false)
        return
      }
      const nextRecord: OfferRecord = {
        id: editing?.id || `preview-offer-${Date.now()}`,
        name: form.name.trim(),
        restaurant_id: targetRestId,
        restaurant_name: restName,
        discount_percent: Number(form.discount_percent),
        minimum_bill: form.minimum_bill ? Number(form.minimum_bill) : 0,
        maximum_saving: form.maximum_saving ? Number(form.maximum_saving) : null,
        valid_from: validFromIso,
        valid_till: validTillIso,
        description: form.description.trim() || null,
        status: form.status,
        approval_status: true,
        expired: new Date(validTillIso).getTime() < Date.now(),
      }
      setOffers((current) =>
        editing ? current.map((item) => (item.id === editing.id ? nextRecord : item)) : [nextRecord, ...current]
      )
      setStatusMessage(editing ? 'Offer updated.' : 'Offer created.')
      setDialogOpen(false)
      setSaving(false)
      return
    }

    try {
      const response = await fetch(editing ? `/api/workspace/offers/${editing.id}` : '/api/workspace/offers', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, restaurant_id: restaurantId || form.restaurant_id }),
      })
      const result = await response.json()
      if (!response.ok) {
        setError(result.error || 'Could not save this offer.')
        return
      }
      setDialogOpen(false)
      setStatusMessage(editing ? 'Offer updated.' : 'Offer created.')
      router.refresh()
    } catch {
      setError('Could not save this offer. Check your connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <WorkspaceHeading
        eyebrow="DISCOUNTS THAT BRING PEOPLE TO THE TABLE"
        title={restaurantId ? 'My offers' : 'Manage offers'}
        action={{ label: '+ Create offer', onClick: openCreate }}
      />
      {statusMessage && (
        <p role="status" aria-live="polite" className="mb-4 rounded-xl bg-[#FBE9E5] px-4 py-3 text-sm font-semibold text-[var(--plum)]">
          {statusMessage}
        </p>
      )}
      <WorkspaceTable
        rows={rows}
        label="Offers"
        fitColumns
        responsiveActions
        columns={[
          { key: 'name', label: 'Offer', minWidth: 60 },
          { key: 'restaurant', label: 'Restaurant', minWidth: 60 },
          { key: 'discount', label: 'Discount', nowrap: true, mobileNoWrap: true },
          { key: 'validity', label: 'Validity', minWidth: 70 },
          { key: 'status', label: 'Status', nowrap: true },
          { key: '_actions', label: 'Actions', minWidth: 72, actions: true },
        ]}
        onAction={(action, row) => {
          if (action.actionId === 'edit') openEdit(row)
          if (action.actionId === 'toggle-preview') togglePreviewOffer(row)
        }}
      />

      <Dialog.Root open={dialogOpen} onOpenChange={setDialogOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--plum)]/55 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[24px] border border-[var(--border)] bg-white p-5 shadow-2xl sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="esr-eyebrow">OFFER DETAILS</p>
                <Dialog.Title className="mt-2 esr-serif text-3xl font-bold text-[var(--plum)]">
                  {editing ? 'Edit offer' : 'Create offer'}
                </Dialog.Title>
              </div>
              <Dialog.Close asChild>
                <button type="button" aria-label="Close" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FBE9E5] text-[var(--plum)] hover:bg-[var(--surface-muted)]">
                  <X aria-hidden="true" size={20} />
                </button>
              </Dialog.Close>
            </div>
            <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2">
              {error && <p role="alert" className="sm:col-span-2 rounded-xl bg-[#FBE9E5] px-4 py-3 text-sm font-semibold text-[var(--plum)]">{error}</p>}
              <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)] sm:col-span-2">
                Offer title*
                <input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="h-12 rounded-xl border border-[var(--input-border)] px-3.5 text-base" />
              </label>
              {!restaurantId && (
                <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)] sm:col-span-2">
                  Restaurant*
                  <span className="relative">
                    <select required value={form.restaurant_id} onChange={(event) => setForm({ ...form, restaurant_id: event.target.value })} className="h-12 w-full appearance-none rounded-xl border border-[var(--input-border)] bg-white px-3.5 pr-10 text-base">
                      {restaurants.map((restaurant) => <option key={restaurant.id} value={restaurant.id}>{restaurant.name}</option>)}
                    </select>
                    <ChevronDown aria-hidden="true" size={18} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--plum)]" />
                  </span>
                </label>
              )}
              <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
                Discount (%)*
                <input required type="number" min="0.01" max="100" step="0.01" value={form.discount_percent} onChange={(event) => setForm({ ...form, discount_percent: event.target.value })} className="h-12 rounded-xl border border-[var(--input-border)] px-3.5 text-base" />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
                Minimum bill (PKR)
                <input type="number" min="0" step="0.01" value={form.minimum_bill} onChange={(event) => setForm({ ...form, minimum_bill: event.target.value })} className="h-12 rounded-xl border border-[var(--input-border)] px-3.5 text-base" />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
                Maximum saving (PKR)
                <input type="number" min="0" step="0.01" value={form.maximum_saving} onChange={(event) => setForm({ ...form, maximum_saving: event.target.value })} className="h-12 rounded-xl border border-[var(--input-border)] px-3.5 text-base" />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
                Valid from*
                <input required type="datetime-local" value={form.valid_from} onChange={(event) => setForm({ ...form, valid_from: event.target.value })} className="h-12 min-w-0 rounded-xl border border-[var(--input-border)] px-3.5 text-base" />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
                Valid to*
                <input required type="datetime-local" value={form.valid_till} onChange={(event) => setForm({ ...form, valid_till: event.target.value })} className="h-12 min-w-0 rounded-xl border border-[var(--input-border)] px-3.5 text-base" />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
                Status
                <span className="relative">
                  <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })} className="h-12 w-full appearance-none rounded-xl border border-[var(--input-border)] bg-white px-3.5 pr-10 text-base">
                    <option value="active">Live</option>
                    <option value="paused">Paused</option>
                  </select>
                  <ChevronDown aria-hidden="true" size={18} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--plum)]" />
                </span>
              </label>
              <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)] sm:col-span-2">
                Terms
                <textarea rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="rounded-xl border border-[var(--input-border)] p-3.5 text-base" />
              </label>
              <div className="flex justify-end gap-3 sm:col-span-2">
                <Dialog.Close asChild>
                  <button type="button" className="min-h-11 rounded-[10px] border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--plum)]">Cancel</button>
                </Dialog.Close>
                <button type="submit" disabled={saving} className="min-h-11 rounded-[10px] bg-[var(--crimson)] px-5 text-sm font-bold text-white disabled:opacity-60">
                  {saving ? 'Saving…' : editing ? 'Save changes' : 'Create offer'}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}
