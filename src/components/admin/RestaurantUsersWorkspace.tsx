'use client'

import * as Dialog from '@radix-ui/react-dialog'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown, X } from 'lucide-react'
import { WorkspaceHeading, WorkspaceTable, type WorkspaceRow } from '@/components/workspace/WorkspaceUI'

export type UserRecord = {
  id: string
  full_name: string | null
  email: string | null
  restaurant_id: string | null
  restaurant_name: string
  status: string
}
type RestaurantOption = { id: string; name: string }

export default function RestaurantUsersWorkspace({
  users: initialUsers,
  restaurants,
  previewMode = false,
}: {
  users: UserRecord[]
  restaurants: RestaurantOption[]
  previewMode?: boolean
}) {
  const router = useRouter()
  const [users, setUsers] = useState<UserRecord[]>(initialUsers)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<UserRecord | null>(null)
  const [form, setForm] = useState({ name: '', email: '', restaurant_id: '' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState('')

  const rows: WorkspaceRow[] = users.map((user) => ({
    id: user.id,
    name: user.full_name || '—',
    email: user.email || '—',
    restaurant: user.restaurant_name || '—',
    status: user.status === 'suspended' ? 'Suspended' : 'Active',
    _actions: [
      { label: 'Edit', ariaLabel: `Edit ${user.full_name || user.email || 'restaurant user'}`, actionId: 'edit' },
      {
        label: user.status === 'suspended' ? 'Reactivate' : 'Suspend',
        ariaLabel: `${user.status === 'suspended' ? 'Reactivate' : 'Suspend'} ${user.full_name || user.email || 'restaurant user'}`,
        actionId: previewMode ? 'toggle-preview' : undefined,
        endpoint: previewMode ? undefined : '/api/admin/restaurant-users',
        method: 'PATCH' as const,
        body: { profile_id: user.id, status: user.status === 'suspended' ? 'active' : 'suspended' },
        destructive: user.status !== 'suspended',
      },
    ],
  }))

  function openCreate() {
    setEditing(null)
    setForm({ name: '', email: '', restaurant_id: restaurants[0]?.id || '' })
    setError('')
    setDialogOpen(true)
  }

  function openEdit(row: WorkspaceRow) {
    const user = users.find((item) => item.id === row.id)
    if (!user) return
    setEditing(user)
    setForm({ name: user.full_name || '', email: user.email || '', restaurant_id: user.restaurant_id || '' })
    setError('')
    setDialogOpen(true)
  }

  function togglePreviewUser(row: WorkspaceRow) {
    setUsers((current) =>
      current.map((item) =>
        item.id === row.id ? { ...item, status: item.status === 'suspended' ? 'active' : 'suspended' } : item
      )
    )
    setStatus('Restaurant user status updated.')
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError('')

    if (previewMode) {
      const restName = restaurants.find((r) => r.id === form.restaurant_id)?.name || '—'
      if (editing) {
        setUsers((current) =>
          current.map((item) =>
            item.id === editing.id
              ? { ...item, full_name: form.name.trim(), restaurant_id: form.restaurant_id, restaurant_name: restName }
              : item
          )
        )
        setStatus('Restaurant user updated.')
      } else {
        setUsers((current) => [
          {
            id: `preview-user-${Date.now()}`,
            full_name: form.name.trim(),
            email: form.email.trim().toLowerCase(),
            restaurant_id: form.restaurant_id,
            restaurant_name: restName,
            status: 'active',
          },
          ...current,
        ])
        setStatus('Invitation prepared for preview user.')
      }
      setDialogOpen(false)
      setSaving(false)
      return
    }

    try {
      const response = await fetch('/api/admin/restaurant-users', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, profile_id: editing?.id }),
      })
      const result = await response.json()
      if (!response.ok) {
        setError(result.error || 'Could not save this restaurant user.')
        return
      }
      setDialogOpen(false)
      setStatus(result.message || 'Restaurant user saved.')
      router.refresh()
    } catch {
      setError('Could not save this restaurant user. Check your connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <WorkspaceHeading
        eyebrow="GIVE RESTAURANTS THEIR OWN SPACE"
        title="Restaurant users"
        action={{ label: '+ Create restaurant user', onClick: openCreate }}
      />
      {status && (
        <p role="status" aria-live="polite" className="mb-4 rounded-xl bg-[#FBE9E5] px-4 py-3 text-sm font-semibold text-[var(--plum)]">
          {status}
        </p>
      )}
      <WorkspaceTable
        rows={rows}
        label="Restaurant users"
        columns={[
          { key: 'name', label: 'Name', minWidth: 150 },
          { key: 'email', label: 'Email', minWidth: 190, nowrap: true },
          { key: 'restaurant', label: 'Restaurant', minWidth: 160 },
          { key: 'status', label: 'Status', nowrap: true },
          { key: '_actions', label: 'Actions', minWidth: 210, actions: true },
        ]}
        onAction={(action, row) => {
          if (action.actionId === 'edit') openEdit(row)
          if (action.actionId === 'toggle-preview') togglePreviewUser(row)
        }}
      />
      <Dialog.Root open={dialogOpen} onOpenChange={setDialogOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--plum)]/55 backdrop-blur-sm" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[24px] border border-[var(--border)] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <Dialog.Title className="esr-serif text-3xl font-bold text-[var(--plum)]">
                {editing ? 'Edit restaurant user' : 'Create restaurant user'}
              </Dialog.Title>
              <Dialog.Close asChild>
                <button type="button" aria-label="Close" className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#FBE9E5] text-[var(--plum)] hover:bg-[var(--surface-muted)]">
                  <X aria-hidden="true" size={20} />
                </button>
              </Dialog.Close>
            </div>
            <form onSubmit={submit} className="mt-5 space-y-4">
              {error && <p role="alert" className="rounded-xl bg-[#FBE9E5] px-4 py-3 text-sm font-semibold text-[var(--plum)]">{error}</p>}
              <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
                Name*
                <input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="h-12 rounded-xl border border-[var(--input-border)] px-3.5 text-base" />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
                Email*
                <input required type="email" disabled={Boolean(editing)} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} className="h-12 rounded-xl border border-[var(--input-border)] px-3.5 text-base disabled:bg-[var(--surface-soft)]" />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
                Restaurant*
                <span className="relative">
                  <select required value={form.restaurant_id} onChange={(event) => setForm({ ...form, restaurant_id: event.target.value })} className="h-12 w-full appearance-none rounded-xl border border-[var(--input-border)] bg-white px-3.5 pr-10 text-base">
                    {restaurants.map((restaurant) => <option key={restaurant.id} value={restaurant.id}>{restaurant.name}</option>)}
                  </select>
                  <ChevronDown aria-hidden="true" size={18} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--plum)]" />
                </span>
              </label>
              {!editing && <p className="text-sm text-[var(--muted)]">An invitation link will be sent to this address.</p>}
              <div className="flex justify-end gap-3 pt-2">
                <Dialog.Close asChild>
                  <button type="button" className="min-h-11 rounded-[10px] border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--plum)]">Cancel</button>
                </Dialog.Close>
                <button disabled={saving} className="min-h-11 rounded-[10px] bg-[var(--crimson)] px-5 text-sm font-bold text-white disabled:opacity-60">
                  {saving ? 'Saving…' : editing ? 'Save changes' : 'Create restaurant user'}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}
