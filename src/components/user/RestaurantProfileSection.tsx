'use client'

import { useState, type FormEvent } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertCircle, ArrowRight, Store } from 'lucide-react'
import { toast } from 'sonner'
import { ButtonLoader } from '@/components/ui/loader'
import { DETAIL_LIMITS, type DetailErrors, type RestaurantDetails } from '@/lib/restaurant-details'

export type RestaurantProfile = RestaurantDetails & {
  id: string
  cover_url: string | null
  needs_review: boolean | null
}

const FIELDS = [
  { key: 'name', label: 'Restaurant name', type: 'text', autoComplete: 'organization', max: DETAIL_LIMITS.name, wide: false },
  { key: 'phone_number', label: 'Restaurant phone', type: 'tel', autoComplete: 'tel', max: 40, wide: false },
  { key: 'city', label: 'City', type: 'text', autoComplete: 'address-level2', max: DETAIL_LIMITS.city, wide: false },
  { key: 'area', label: 'Area', type: 'text', autoComplete: 'address-level3', max: DETAIL_LIMITS.area, wide: false },
  { key: 'address', label: 'Street address', type: 'text', autoComplete: 'street-address', max: DETAIL_LIMITS.address, wide: true },
] as const

type EditableKey = (typeof FIELDS)[number]['key']

/**
 * The restaurant part of a restaurant owner's profile: the details asked for at sign-up.
 * Saving sends the full current details with these five changed, so nothing else is touched.
 */
export default function RestaurantProfileSection({ restaurant }: { restaurant: RestaurantProfile }) {
  const router = useRouter()
  const [values, setValues] = useState<Record<EditableKey, string>>({
    name: restaurant.name || '',
    phone_number: restaurant.phone_number || '',
    city: restaurant.city || '',
    area: restaurant.area || '',
    address: restaurant.address || '',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<DetailErrors>({})
  const [saved, setSaved] = useState(false)

  const visibility = restaurant.needs_review
    ? 'Under ESR review: not visible to diners yet'
    : restaurant.is_active ? 'Visible to diners' : 'Paused: hidden from diners'

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setFieldErrors({})
    setSaved(false)
    try {
      const current: RestaurantDetails = {
        name: restaurant.name, city: restaurant.city, area: restaurant.area, address: restaurant.address,
        category_names: restaurant.category_names, lat: restaurant.lat, lng: restaurant.lng,
        phone_number: restaurant.phone_number, email: restaurant.email, website: restaurant.website,
        average_spend: restaurant.average_spend, opening_hours: restaurant.opening_hours,
        is_active: restaurant.is_active, amenities: restaurant.amenities, description: restaurant.description,
      }
      const response = await fetch(`/api/restaurants/${restaurant.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...current, ...values }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) {
        setFieldErrors(result.fields || {})
        throw new Error(result.error || 'Could not save the restaurant details.')
      }
      setSaved(true)
      toast.success('Restaurant details saved')
      router.refresh()
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : 'Could not save the restaurant details.'
      setError(message)
      toast.error(message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section aria-labelledby="restaurant-profile-heading" className="esr-card mb-4 p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center gap-4">
        <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-[var(--surface-muted)]">
          {restaurant.cover_url ? (
            <Image src={restaurant.cover_url} alt="" fill sizes="64px" unoptimized className="object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[var(--muted)]"><Store aria-hidden="true" size={28} /></div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h2 id="restaurant-profile-heading" className="esr-serif text-2xl font-semibold text-[var(--plum)]">Your restaurant</h2>
          <p className="text-sm text-[var(--muted)]">{visibility}</p>
        </div>
      </div>
      <form onSubmit={save} className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2" noValidate>
        {FIELDS.map((field) => (
          <div key={field.key} className={field.wide ? 'sm:col-span-2' : undefined}>
            <label htmlFor={`restaurant-profile-${field.key}`} className="mb-2 block text-sm font-medium text-[var(--muted)]">{field.label}</label>
            <input
              id={`restaurant-profile-${field.key}`}
              type={field.type}
              autoComplete={field.autoComplete}
              maxLength={field.max}
              required
              value={values[field.key]}
              onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
              aria-invalid={fieldErrors[field.key] ? true : undefined}
              aria-describedby={fieldErrors[field.key] ? `restaurant-profile-${field.key}-error` : undefined}
              className="esr-auth-input min-h-11 w-full rounded-lg px-3 text-sm"
            />
            {fieldErrors[field.key] && (
              <p id={`restaurant-profile-${field.key}-error`} className="mt-1 text-sm text-[var(--crimson)]">{fieldErrors[field.key]}</p>
            )}
          </div>
        ))}
        {error && (
          <p role="alert" className="col-span-full flex items-start gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-sm text-[var(--plum)]">
            <AlertCircle aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--crimson)]" size={17} />
            <span>Error: {error}</span>
          </p>
        )}
        <p role="status" aria-live="polite" className="sr-only">{saved ? 'Restaurant details saved' : ''}</p>
        <div className="col-span-full flex flex-wrap items-center gap-3 pt-1">
          <button type="submit" disabled={saving} className="esr-primary-button inline-flex min-h-12 items-center justify-center rounded-lg px-6 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60">
            {saving ? <ButtonLoader label="Saving…" /> : 'Save restaurant details'}
          </button>
          <Link href="/restaurant/my-restaurant" className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-[var(--border)] bg-white px-4 text-sm font-medium text-[var(--plum)] hover:bg-[var(--surface-muted)]">
            Photos, hours and more <ArrowRight aria-hidden="true" size={15} />
          </Link>
          <Link href="/restaurant/overview" className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-[var(--border)] bg-white px-4 text-sm font-medium text-[var(--plum)] hover:bg-[var(--surface-muted)]">
            Restaurant portal <ArrowRight aria-hidden="true" size={15} />
          </Link>
        </div>
      </form>
    </section>
  )
}
