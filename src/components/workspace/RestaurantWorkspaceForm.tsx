'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronDown, ExternalLink, Loader2 } from 'lucide-react'
import RestaurantPhotos, { type RestaurantPhoto } from '@/components/workspace/RestaurantPhotos'
import { DETAIL_LIMITS, parseRestaurantDetails, type DetailErrors, type DetailField } from '@/lib/restaurant-details'
import { hiddenReason } from '@/lib/restaurant-visibility'

const inputClass =
  'h-12 w-full rounded-xl border border-[var(--input-border)] bg-white px-3.5 text-base text-[var(--foreground)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)] disabled:bg-[var(--surface-soft)] aria-[invalid=true]:border-[var(--crimson)]'

export type WorkspaceRestaurant = {
  id: string
  name: string | null
  city: string | null
  area: string | null
  address: string | null
  category_names: string[] | null
  lat: number | null
  lng: number | null
  phone_number: string | null
  email: string | null
  website: string | null
  average_spend: number | null
  opening_hours: string | null
  is_active: boolean
  needs_review: boolean | null
  amenities: string[] | null
  description: string | null
}

function toForm(restaurant: WorkspaceRestaurant) {
  return {
    name: restaurant.name || '',
    city: restaurant.city || '',
    area: restaurant.area || '',
    address: restaurant.address || '',
    category_names: restaurant.category_names || [],
    lat: restaurant.lat?.toString() || '',
    lng: restaurant.lng?.toString() || '',
    phone_number: restaurant.phone_number || '',
    email: restaurant.email || '',
    website: restaurant.website || '',
    average_spend: restaurant.average_spend?.toString() || '',
    opening_hours: restaurant.opening_hours || '',
    is_active: restaurant.is_active !== false,
    amenities: restaurant.amenities || [],
    description: restaurant.description || '',
  }
}
type FormState = ReturnType<typeof toForm>

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={id} className="text-sm font-medium text-[var(--crimson)]">{message}</p> : null
}

/** Chips with an input: Enter or comma adds, × removes. Used for categories and amenities. */
function ChipInput({
  id,
  label,
  values,
  onChange,
  placeholder,
  suggestions,
  max,
  error,
}: {
  id: string
  label: string
  values: string[]
  onChange: (next: string[]) => void
  placeholder: string
  suggestions?: string[]
  max: number
  error?: string
}) {
  const [draft, setDraft] = useState('')
  function add(raw: string) {
    const value = raw.trim().replace(/,$/, '').trim()
    if (!value) return
    if (!values.some((item) => item.toLowerCase() === value.toLowerCase()) && values.length < max) onChange([...values, value])
    setDraft('')
  }
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-[var(--plum)]">{label}</label>
      <input
        id={id}
        value={draft}
        list={suggestions ? `${id}-options` : undefined}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ',') {
            event.preventDefault()
            add(draft)
          } else if (event.key === 'Backspace' && !draft && values.length) {
            onChange(values.slice(0, -1))
          }
        }}
        onBlur={() => add(draft)}
        placeholder={values.length >= max ? `Maximum ${max} reached` : placeholder}
        disabled={values.length >= max}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-hint${error ? ` ${id}-err` : ''}`}
        className={inputClass}
      />
      {suggestions && (
        <datalist id={`${id}-options`}>
          {suggestions.map((item) => <option key={item} value={item} />)}
        </datalist>
      )}
      <p id={`${id}-hint`} className="text-sm text-[var(--muted)]">Press Enter to add. {values.length}/{max}</p>
      {values.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={`${label} added`}>
          {values.map((item) => (
            <li key={item}>
              <button
                type="button"
                onClick={() => onChange(values.filter((value) => value !== item))}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#FBE9E5] px-3.5 text-sm font-semibold text-[var(--plum)] hover:bg-[#F6D9D2]"
              >
                {item}
                <span aria-hidden="true">×</span>
                <span className="sr-only">Remove {item}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <FieldError id={`${id}-err`} message={error} />
    </div>
  )
}

export default function RestaurantWorkspaceForm({
  restaurant,
  images,
  cityOptions,
  categoryOptions,
}: {
  restaurant: WorkspaceRestaurant
  images: RestaurantPhoto[]
  cityOptions: string[]
  categoryOptions: string[]
}) {
  const router = useRouter()
  const [saved, setSaved] = useState<FormState>(() => toForm(restaurant))
  const [form, setForm] = useState<FormState>(saved)
  const [savedVisibility, setSavedVisibility] = useState({ is_active: restaurant.is_active, needs_review: restaurant.needs_review })
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<DetailErrors>({})

  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(saved), [form, saved])
  const cities = useMemo(() => {
    const list = [...cityOptions]
    if (saved.city && !list.some((city) => city.toLowerCase() === saved.city.toLowerCase())) list.unshift(saved.city)
    return list
  }, [cityOptions, saved.city])
  const hidden = hiddenReason(savedVisibility)

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }))
    setMessage('')
    if (fieldErrors[key as DetailField]) setFieldErrors((current) => ({ ...current, [key]: undefined }))
  }

  function describedBy(field: DetailField, id: string) {
    return fieldErrors[field] ? `${id}-err` : undefined
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setMessage('')
    const checked = parseRestaurantDetails(form)
    if ('errors' in checked) {
      setFieldErrors(checked.errors)
      setError('Check the highlighted fields below.')
      document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
      return
    }
    setFieldErrors({})
    setError('')
    setLoading(true)
    try {
      const response = await fetch(`/api/restaurants/${restaurant.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(checked.details),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        if (result?.fields) setFieldErrors(result.fields)
        setError(result?.error || 'Could not save the restaurant details. Try again.')
        return
      }
      const next = toForm(result as WorkspaceRestaurant)
      setSaved(next)
      setForm(next)
      setSavedVisibility({ is_active: result.is_active, needs_review: result.needs_review })
      setMessage('Restaurant details saved.')
      router.refresh()
    } catch {
      setError('Could not save the restaurant details. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="esr-eyebrow">RESTAURANT DETAILS</p>
          <h1 className="mt-2 esr-serif text-3xl font-bold text-[var(--plum)] sm:text-4xl">{saved.name || 'My restaurant'}</h1>
        </div>
        <Link
          href={`/restaurants/${restaurant.id}`}
          target="_blank"
          className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-soft)]"
        >
          <ExternalLink aria-hidden="true" size={16} />
          View public page
        </Link>
      </header>

      {hidden && (
        <p role="note" className="mb-4 rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3 text-sm font-semibold text-[var(--plum)]">
          {hidden}
        </p>
      )}

      <form onSubmit={save} noValidate>
        {error && <p role="alert" className="mb-4 rounded-xl bg-[#FBE9E5] px-4 py-3 text-sm font-semibold text-[var(--crimson)]">{error}</p>}

        <fieldset disabled={loading} className="grid gap-5 rounded-[20px] border border-[var(--border)] bg-white p-5 sm:grid-cols-2 sm:p-7">
          <legend className="sr-only">Restaurant details</legend>

          <div className="grid gap-1.5">
            <label htmlFor="rest-name" className="text-sm font-semibold text-[var(--plum)]">
              Restaurant name <span aria-hidden="true">*</span><span className="sr-only">(required)</span>
            </label>
            <input id="rest-name" required maxLength={DETAIL_LIMITS.name} aria-invalid={Boolean(fieldErrors.name)} aria-describedby={describedBy('name', 'rest-name')} value={form.name} onChange={(event) => setField('name', event.target.value)} className={inputClass} />
            <FieldError id="rest-name-err" message={fieldErrors.name} />
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="rest-city" className="text-sm font-semibold text-[var(--plum)]">
              City <span aria-hidden="true">*</span><span className="sr-only">(required)</span>
            </label>
            <div className="relative">
              <select id="rest-city" required aria-invalid={Boolean(fieldErrors.city)} aria-describedby={describedBy('city', 'rest-city')} value={form.city} onChange={(event) => setField('city', event.target.value)} className={`${inputClass} appearance-none pr-10`}>
                <option value="">Select a city</option>
                {cities.map((city) => <option key={city}>{city}</option>)}
              </select>
              <ChevronDown aria-hidden="true" size={18} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--plum)]" />
            </div>
            <FieldError id="rest-city-err" message={fieldErrors.city} />
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="rest-area" className="text-sm font-semibold text-[var(--plum)]">
              Area / neighbourhood <span aria-hidden="true">*</span><span className="sr-only">(required)</span>
            </label>
            <input id="rest-area" required maxLength={DETAIL_LIMITS.area} aria-invalid={Boolean(fieldErrors.area)} aria-describedby={describedBy('area', 'rest-area')} value={form.area} onChange={(event) => setField('area', event.target.value)} className={inputClass} />
            <FieldError id="rest-area-err" message={fieldErrors.area} />
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="rest-status" className="text-sm font-semibold text-[var(--plum)]">Status</label>
            <div className="relative">
              <select id="rest-status" value={form.is_active ? 'active' : 'paused'} onChange={(event) => setField('is_active', event.target.value === 'active')} className={`${inputClass} appearance-none pr-10`}>
                <option value="active">Active: diners can see it</option>
                <option value="paused">Paused: hidden from diners</option>
              </select>
              <ChevronDown aria-hidden="true" size={18} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--plum)]" />
            </div>
          </div>

          <div className="grid gap-1.5 sm:col-span-2">
            <label htmlFor="rest-address" className="text-sm font-semibold text-[var(--plum)]">
              Full street address <span aria-hidden="true">*</span><span className="sr-only">(required)</span>
            </label>
            <input id="rest-address" required maxLength={DETAIL_LIMITS.address} aria-invalid={Boolean(fieldErrors.address)} aria-describedby={describedBy('address', 'rest-address')} value={form.address} onChange={(event) => setField('address', event.target.value)} className={inputClass} />
            <FieldError id="rest-address-err" message={fieldErrors.address} />
          </div>

          <div className="sm:col-span-2">
            <ChipInput
              id="rest-categories"
              label="Categories"
              values={form.category_names}
              onChange={(next) => setField('category_names', next)}
              placeholder="e.g. BBQ, then press Enter"
              suggestions={categoryOptions}
              max={DETAIL_LIMITS.categories}
              error={fieldErrors.category_names}
            />
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="rest-lat" className="text-sm font-semibold text-[var(--plum)]">Latitude</label>
            <input id="rest-lat" type="number" step="any" inputMode="decimal" aria-invalid={Boolean(fieldErrors.lat)} aria-describedby={describedBy('lat', 'rest-lat')} value={form.lat} onChange={(event) => setField('lat', event.target.value)} className={inputClass} />
            <FieldError id="rest-lat-err" message={fieldErrors.lat} />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="rest-lng" className="text-sm font-semibold text-[var(--plum)]">Longitude</label>
            <input id="rest-lng" type="number" step="any" inputMode="decimal" aria-invalid={Boolean(fieldErrors.lng)} aria-describedby={describedBy('lng', 'rest-lng')} value={form.lng} onChange={(event) => setField('lng', event.target.value)} className={inputClass} />
            <FieldError id="rest-lng-err" message={fieldErrors.lng} />
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="rest-phone" className="text-sm font-semibold text-[var(--plum)]">
              Restaurant phone <span aria-hidden="true">*</span><span className="sr-only">(required)</span>
            </label>
            <input id="rest-phone" required type="tel" autoComplete="tel" maxLength={DETAIL_LIMITS.phone_number} aria-invalid={Boolean(fieldErrors.phone_number)} aria-describedby={describedBy('phone_number', 'rest-phone')} value={form.phone_number} onChange={(event) => setField('phone_number', event.target.value)} className={inputClass} />
            <FieldError id="rest-phone-err" message={fieldErrors.phone_number} />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="rest-email" className="text-sm font-semibold text-[var(--plum)]">Contact email</label>
            <input id="rest-email" type="email" autoComplete="email" maxLength={DETAIL_LIMITS.email} aria-invalid={Boolean(fieldErrors.email)} aria-describedby={describedBy('email', 'rest-email')} value={form.email} onChange={(event) => setField('email', event.target.value)} className={inputClass} />
            <FieldError id="rest-email-err" message={fieldErrors.email} />
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="rest-website" className="text-sm font-semibold text-[var(--plum)]">Website</label>
            <input id="rest-website" type="url" inputMode="url" placeholder="https://" maxLength={DETAIL_LIMITS.website} aria-invalid={Boolean(fieldErrors.website)} aria-describedby={describedBy('website', 'rest-website')} value={form.website} onChange={(event) => setField('website', event.target.value)} className={inputClass} />
            <FieldError id="rest-website-err" message={fieldErrors.website} />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="rest-spend" className="text-sm font-semibold text-[var(--plum)]">Average spend per person (PKR)</label>
            <input id="rest-spend" type="number" min="0" step="1" inputMode="numeric" aria-invalid={Boolean(fieldErrors.average_spend)} aria-describedby={describedBy('average_spend', 'rest-spend')} value={form.average_spend} onChange={(event) => setField('average_spend', event.target.value)} className={inputClass} />
            <FieldError id="rest-spend-err" message={fieldErrors.average_spend} />
          </div>

          <div className="grid gap-1.5 sm:col-span-2">
            <label htmlFor="rest-hours" className="text-sm font-semibold text-[var(--plum)]">Opening hours (PKT)</label>
            <input id="rest-hours" maxLength={DETAIL_LIMITS.opening_hours} placeholder="e.g. Mon–Sun 12 pm – 11 pm" aria-invalid={Boolean(fieldErrors.opening_hours)} aria-describedby={describedBy('opening_hours', 'rest-hours')} value={form.opening_hours} onChange={(event) => setField('opening_hours', event.target.value)} className={inputClass} />
            <FieldError id="rest-hours-err" message={fieldErrors.opening_hours} />
          </div>

          <div className="sm:col-span-2">
            <ChipInput
              id="rest-amenities"
              label="Amenities"
              values={form.amenities}
              onChange={(next) => setField('amenities', next)}
              placeholder="e.g. Parking, then press Enter"
              max={DETAIL_LIMITS.amenities}
              error={fieldErrors.amenities}
            />
          </div>

          <div className="grid gap-1.5 sm:col-span-2">
            <label htmlFor="rest-description" className="text-sm font-semibold text-[var(--plum)]">Description</label>
            <textarea
              id="rest-description"
              rows={5}
              maxLength={DETAIL_LIMITS.description}
              value={form.description}
              onChange={(event) => setField('description', event.target.value)}
              aria-invalid={Boolean(fieldErrors.description)}
              aria-describedby={`rest-description-count${fieldErrors.description ? ' rest-description-err' : ''}`}
              placeholder="What makes your restaurant special: signature dishes, atmosphere, who it suits."
              className="w-full rounded-xl border border-[var(--input-border)] bg-white p-3.5 text-base text-[var(--foreground)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--focus)] disabled:bg-[var(--surface-soft)]"
            />
            <p id="rest-description-count" className="text-right text-sm text-[var(--muted)]">{form.description.length}/{DETAIL_LIMITS.description}</p>
            <FieldError id="rest-description-err" message={fieldErrors.description} />
          </div>
        </fieldset>

        <div className="sticky bottom-3 z-10 mt-4 flex flex-wrap items-center justify-end gap-3 rounded-[20px] border border-[var(--border)] bg-white/95 p-3 shadow-lg backdrop-blur">
          <p role="status" aria-live="polite" className="mr-auto px-2 text-sm font-semibold text-[var(--plum)]">
            {loading ? 'Saving…' : message || (dirty ? 'You have unsaved changes.' : 'All changes saved.')}
          </p>
          <button
            type="button"
            disabled={!dirty || loading}
            onClick={() => {
              setForm(saved)
              setFieldErrors({})
              setError('')
            }}
            className="min-h-11 rounded-[10px] border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-soft)] disabled:opacity-50"
          >
            Discard changes
          </button>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[var(--crimson)] px-5 text-sm font-bold text-white hover:bg-[var(--crimson-hover)] disabled:opacity-60"
          >
            {loading && <Loader2 aria-hidden="true" size={16} className="animate-spin" />}
            {loading ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>

      <RestaurantPhotos initialPhotos={images} />
    </div>
  )
}
