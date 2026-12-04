'use client'

import { useMemo, useState } from 'react'
import { ChevronDown, Pencil } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { WorkspaceHeading } from '@/components/workspace/WorkspaceUI'

const CITIES = ['Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar']
const CATEGORIES = ['Pakistani', 'Burgers', 'Continental', 'BBQ', 'Cafés', 'Pizza']
const inputClass =
  'h-12 w-full rounded-xl border border-[var(--input-border)] bg-white px-3.5 text-base text-[var(--foreground)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)] disabled:bg-[var(--surface-soft)]'

type RestaurantData = {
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
  average_spend: number | null
  opening_hours: string | null
  is_active: boolean
  amenities: string[] | null
  description: string | null
  image_url: string | null
}

type ImageRecord = { id: string; image_url: string; storage_path: string | null; cover: boolean; sort_order: number }
type PendingImage = { id: string; file: File; url: string }
type FieldErrors = Partial<Record<'name' | 'city' | 'area' | 'address' | 'phone_number' | 'email', string>>

export default function RestaurantWorkspaceForm({
  restaurant,
  images = [],
  readOnlyToggle = false,
  startEditing = false,
  headingEyebrow,
  headingTitle,
  previewMode = false,
  onSaved,
}: {
  restaurant: RestaurantData | null
  images?: ImageRecord[]
  readOnlyToggle?: boolean
  startEditing?: boolean
  headingEyebrow?: string
  headingTitle?: string
  previewMode?: boolean
  onSaved?: () => void
}) {
  const [editing, setEditing] = useState(!readOnlyToggle || startEditing)
  const [form, setForm] = useState({
    name: restaurant?.name || '',
    city: restaurant?.city || '',
    area: restaurant?.area || '',
    address: restaurant?.address || '',
    category_names: restaurant?.category_names || [],
    lat: restaurant?.lat?.toString() || '',
    lng: restaurant?.lng?.toString() || '',
    phone_number: restaurant?.phone_number || '',
    email: restaurant?.email || '',
    average_spend: restaurant?.average_spend?.toString() || '',
    opening_hours: restaurant?.opening_hours || '',
    is_active: restaurant?.is_active !== false,
    amenities: restaurant?.amenities || [],
    description: restaurant?.description || '',
  })
  const [amenityInput, setAmenityInput] = useState('')
  const [selectedImages, setSelectedImages] = useState<PendingImage[]>([])
  const [keptImages, setKeptImages] = useState(images)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})

  const visibleImages = useMemo(
    () => [
      ...keptImages.map((image) => ({ id: image.id, url: image.image_url, existing: true })),
      ...selectedImages.map((image) => ({ id: image.id, url: image.url, existing: false })),
    ],
    [keptImages, selectedImages]
  )

  function setField<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }))
    if (key in fieldErrors) {
      setFieldErrors((current) => ({ ...current, [key]: undefined }))
    }
  }

  function validateForm(): FieldErrors {
    const errors: FieldErrors = {}
    if (!form.name.trim()) errors.name = 'Enter the restaurant name.'
    if (!form.city.trim()) errors.city = 'Choose a city.'
    if (!form.area.trim()) errors.area = 'Enter the area or neighbourhood.'
    if (!form.address.trim()) errors.address = 'Enter the full street address.'
    if (!form.phone_number.trim()) errors.phone_number = 'Enter the restaurant phone number.'
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      errors.email = 'Enter a valid email address.'
    }
    return errors
  }

  function addAmenities(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter' && event.key !== ',') return
    event.preventDefault()
    const value = amenityInput.trim().replace(/,$/, '')
    if (value && !form.amenities.includes(value)) setField('amenities', [...form.amenities, value])
    setAmenityInput('')
  }

  function addImages(files: FileList | null) {
    if (!files) return
    const next = Array.from(files)
    if (keptImages.length + selectedImages.length + next.length > 5) {
      setError('You can upload up to five restaurant images.')
      return
    }
    const invalid = next.find((file) => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 1024 * 1024)
    if (invalid) {
      setError('Images must be JPG, PNG or WebP and no larger than 1 MB each.')
      return
    }
    setError('')
    setSelectedImages((current) => [
      ...current,
      ...next.map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file) })),
    ])
  }

  function removeImage(id: string) {
    setKeptImages((current) => current.filter((image) => image.id !== id))
    setSelectedImages((current) => {
      const removed = current.find((image) => image.id === id)
      if (removed) URL.revokeObjectURL(removed.url)
      return current.filter((image) => image.id !== id)
    })
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    const errors = validateForm()
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) {
      setError('Check the highlighted required fields below.')
      return
    }

    setLoading(true)
    setError('')
    setMessage('')

    if (previewMode) {
      setKeptImages([
        ...keptImages,
        ...selectedImages.map((img, index) => ({
          id: img.id,
          image_url: img.url,
          storage_path: null,
          cover: keptImages.length === 0 && index === 0,
          sort_order: keptImages.length + index,
        })),
      ])
      setSelectedImages([])
      setMessage('Restaurant details saved.')
      if (readOnlyToggle) setEditing(false)
      setLoading(false)
      onSaved?.()
      return
    }

    const payload = {
      ...form,
      lat: form.lat ? Number(form.lat) : null,
      lng: form.lng ? Number(form.lng) : null,
      average_spend: form.average_spend ? Number(form.average_spend) : null,
      image_url: keptImages[0]?.image_url || restaurant?.image_url || null,
    }
    try {
      const endpoint = restaurant ? `/api/restaurants/${restaurant.id}` : '/api/restaurants'
      const response = await fetch(endpoint, {
        method: restaurant ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const result = await response.json()
      if (!response.ok) {
        setError(result.error || 'Could not save this restaurant.')
        return
      }
      const restaurantId = restaurant?.id || result.id
      if (!restaurantId) {
        setError('The restaurant was saved, but its identifier was not returned.')
        return
      }
      const supabase = createClient()
      const imageRows: ImageRecord[] = [...keptImages]
      for (const [index, pending] of selectedImages.entries()) {
        const path = `${restaurantId}/${crypto.randomUUID()}-${pending.file.name.replace(/[^\w.-]/g, '-')}`
        const { error: uploadError } = await supabase.storage
          .from('restaurant-images')
          .upload(path, pending.file, { contentType: pending.file.type, upsert: false })
        if (uploadError) {
          setError(`Restaurant details were saved, but an image could not be uploaded: ${uploadError.message}`)
          return
        }
        const { data: urlData } = supabase.storage.from('restaurant-images').getPublicUrl(path)
        const { data: savedImage, error: imageError } = await supabase
          .from('restaurant_images')
          .insert({
            restaurant_id: restaurantId,
            image_url: urlData.publicUrl,
            storage_path: path,
            cover: imageRows.length === 0 && index === 0,
            sort_order: imageRows.length,
          })
          .select('id, image_url, storage_path, cover, sort_order')
          .single()
        if (imageError || !savedImage) {
          setError(`Restaurant details were saved, but image metadata could not be saved: ${imageError?.message || 'Unknown error.'}`)
          return
        }
        imageRows.push(savedImage)
      }
      for (const removed of images.filter((image) => !keptImages.some((kept) => kept.id === image.id))) {
        if (removed.storage_path) {
          const { error: storageError } = await supabase.storage.from('restaurant-images').remove([removed.storage_path])
          if (storageError) {
            setError(`Restaurant details were saved, but an image could not be removed: ${storageError.message}`)
            return
          }
        }
        const { error: removeError } = await supabase.from('restaurant_images').delete().eq('id', removed.id)
        if (removeError) {
          setError(`Restaurant details were saved, but image metadata could not be removed: ${removeError.message}`)
          return
        }
      }
      const coverUrl = imageRows[0]?.image_url || null
      const coverResponse = await fetch(`/api/restaurants/${restaurantId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, image_url: coverUrl }),
      })
      if (!coverResponse.ok) {
        const coverResult = await coverResponse.json()
        setError(coverResult.error || 'Details saved, but the cover image could not be updated.')
        return
      }
      setSelectedImages([])
      setKeptImages(imageRows.sort((a, b) => a.sort_order - b.sort_order))
      setMessage('Restaurant details saved.')
      if (readOnlyToggle) setEditing(false)
      onSaved?.()
    } catch {
      setError('Could not save restaurant details. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      {headingEyebrow && headingTitle && (
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="esr-eyebrow">{headingEyebrow}</p>
            <h1 className="mt-2 esr-serif text-3xl font-bold text-[var(--plum)] sm:text-4xl">
              {form.name.trim() || headingTitle}
            </h1>
          </div>
          {readOnlyToggle && !editing && (
            <button
              type="button"
              onClick={() => { setEditing(true); setMessage(''); setError('') }}
              className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-soft)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
            >
              <Pencil aria-hidden="true" size={16} />
              Edit restaurant
            </button>
          )}
        </header>
      )}
      {!headingEyebrow && headingTitle && (
        <WorkspaceHeading eyebrow="YOUR PARTNER NETWORK" title={headingTitle} />
      )}

      <form onSubmit={save} noValidate className="pb-24">
        {error && (
          <p role="alert" className="mb-4 rounded-xl bg-[#FBE9E5] px-4 py-3 text-sm font-semibold text-[var(--plum)]">
            {error}
          </p>
        )}
        {message && (
          <p role="status" aria-live="polite" className="mb-4 rounded-xl bg-[#FBE9E5] px-4 py-3 text-sm font-semibold text-[var(--plum)]">
            {message}
          </p>
        )}

        <fieldset disabled={!editing || loading} className="grid gap-5 rounded-[20px] border border-[var(--border)] bg-white p-5 sm:grid-cols-2 sm:p-7">
          <legend className="sr-only">Restaurant details</legend>

          <div className="grid gap-1.5">
            <label htmlFor="rest-name" className="text-sm font-semibold text-[var(--plum)]">
              Restaurant name <span aria-hidden="true">*</span>
              <span className="sr-only">(required)</span>
            </label>
            <input
              id="rest-name"
              required
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? 'rest-name-err' : undefined}
              value={form.name}
              onChange={(event) => setField('name', event.target.value)}
              className={inputClass}
            />
            {fieldErrors.name && <p id="rest-name-err" className="text-sm font-medium text-[var(--crimson)]">{fieldErrors.name}</p>}
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="rest-city" className="text-sm font-semibold text-[var(--plum)]">
              City <span aria-hidden="true">*</span>
              <span className="sr-only">(required)</span>
            </label>
            <div className="relative">
              <select
                id="rest-city"
                required
                aria-invalid={Boolean(fieldErrors.city)}
                aria-describedby={fieldErrors.city ? 'rest-city-err' : undefined}
                value={form.city}
                onChange={(event) => setField('city', event.target.value)}
                className={`${inputClass} appearance-none pr-10`}
              >
                <option value="">Select a city</option>
                {CITIES.map((city) => <option key={city}>{city}</option>)}
              </select>
              <ChevronDown aria-hidden="true" size={18} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--plum)]" />
            </div>
            {fieldErrors.city && <p id="rest-city-err" className="text-sm font-medium text-[var(--crimson)]">{fieldErrors.city}</p>}
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="rest-area" className="text-sm font-semibold text-[var(--plum)]">
              Area / neighbourhood <span aria-hidden="true">*</span>
              <span className="sr-only">(required)</span>
            </label>
            <input
              id="rest-area"
              required
              aria-invalid={Boolean(fieldErrors.area)}
              aria-describedby={fieldErrors.area ? 'rest-area-err' : undefined}
              value={form.area}
              onChange={(event) => setField('area', event.target.value)}
              className={inputClass}
            />
            {fieldErrors.area && <p id="rest-area-err" className="text-sm font-medium text-[var(--crimson)]">{fieldErrors.area}</p>}
          </div>

          <fieldset className="grid gap-2 sm:col-span-2">
            <legend className="text-sm font-semibold text-[var(--plum)]">Categories</legend>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((category) => {
                const checked = form.category_names.includes(category)
                return (
                  <label
                    key={category}
                    className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors ${
                      checked
                        ? 'border-[var(--plum)] bg-[var(--plum)] text-white'
                        : 'border-[var(--border)] bg-white text-[var(--plum)] hover:bg-[var(--surface-soft)]'
                    } ${!editing ? 'cursor-default opacity-90' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(event) =>
                        setField(
                          'category_names',
                          event.target.checked
                            ? [...form.category_names, category]
                            : form.category_names.filter((item) => item !== category)
                        )
                      }
                      className="h-4 w-4 accent-[var(--crimson)]"
                    />
                    {category}
                  </label>
                )
              })}
            </div>
          </fieldset>

          <div className="grid gap-1.5 sm:col-span-2">
            <label htmlFor="rest-address" className="text-sm font-semibold text-[var(--plum)]">
              Full street address <span aria-hidden="true">*</span>
              <span className="sr-only">(required)</span>
            </label>
            <input
              id="rest-address"
              required
              aria-invalid={Boolean(fieldErrors.address)}
              aria-describedby={fieldErrors.address ? 'rest-address-err' : undefined}
              value={form.address}
              onChange={(event) => setField('address', event.target.value)}
              className={inputClass}
            />
            {fieldErrors.address && <p id="rest-address-err" className="text-sm font-medium text-[var(--crimson)]">{fieldErrors.address}</p>}
          </div>

          <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
            Latitude
            <input type="number" step="any" value={form.lat} onChange={(event) => setField('lat', event.target.value)} className={inputClass} />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
            Longitude
            <input type="number" step="any" value={form.lng} onChange={(event) => setField('lng', event.target.value)} className={inputClass} />
          </label>

          <div className="grid gap-1.5">
            <label htmlFor="rest-phone" className="text-sm font-semibold text-[var(--plum)]">
              Restaurant phone <span aria-hidden="true">*</span>
              <span className="sr-only">(required)</span>
            </label>
            <input
              id="rest-phone"
              required
              type="tel"
              autoComplete="tel"
              aria-invalid={Boolean(fieldErrors.phone_number)}
              aria-describedby={fieldErrors.phone_number ? 'rest-phone-err' : undefined}
              value={form.phone_number}
              onChange={(event) => setField('phone_number', event.target.value)}
              className={inputClass}
            />
            {fieldErrors.phone_number && <p id="rest-phone-err" className="text-sm font-medium text-[var(--crimson)]">{fieldErrors.phone_number}</p>}
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="rest-email" className="text-sm font-semibold text-[var(--plum)]">Contact email</label>
            <input
              id="rest-email"
              type="email"
              autoComplete="email"
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? 'rest-email-err' : undefined}
              value={form.email}
              onChange={(event) => setField('email', event.target.value)}
              className={inputClass}
            />
            {fieldErrors.email && <p id="rest-email-err" className="text-sm font-medium text-[var(--crimson)]">{fieldErrors.email}</p>}
          </div>

          <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
            Average spend per person (PKR)
            <input type="number" min="0" step="1" value={form.average_spend} onChange={(event) => setField('average_spend', event.target.value)} className={inputClass} />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
            Opening hours (PKT)
            <input value={form.opening_hours} onChange={(event) => setField('opening_hours', event.target.value)} placeholder="e.g. 12 pm – 11 pm" className={inputClass} />
          </label>

          <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
            Status
            <span className="relative">
              <select value={form.is_active ? 'active' : 'paused'} onChange={(event) => setField('is_active', event.target.value === 'active')} className={`${inputClass} appearance-none pr-10`}>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
              </select>
              <ChevronDown aria-hidden="true" size={18} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--plum)]" />
            </span>
          </label>

          <div className="sm:col-span-2">
            <label htmlFor="restaurant-amenities" className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
              Amenities
              <input
                id="restaurant-amenities"
                value={amenityInput}
                onChange={(event) => setAmenityInput(event.target.value)}
                onKeyDown={addAmenities}
                placeholder="Type an amenity and press Enter"
                className={inputClass}
              />
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              {form.amenities.map((amenity) => (
                <button
                  key={amenity}
                  type="button"
                  disabled={!editing}
                  onClick={() => setField('amenities', form.amenities.filter((item) => item !== amenity))}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#FBE9E5] px-3.5 text-sm font-semibold text-[var(--plum)] disabled:opacity-80"
                >
                  {amenity}
                  {editing && <span aria-hidden="true">×</span>}
                  <span className="sr-only">Remove {amenity}</span>
                </button>
              ))}
            </div>
          </div>

          <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)] sm:col-span-2">
            Description
            <textarea
              rows={4}
              value={form.description || ''}
              onChange={(event) => setField('description', event.target.value)}
              className="w-full rounded-xl border border-[var(--input-border)] bg-white p-3.5 text-base text-[var(--foreground)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--focus)] disabled:bg-[var(--surface-soft)]"
            />
          </label>

          <div className="grid gap-2.5 sm:col-span-2">
            <span className="text-sm font-semibold text-[var(--plum)]">Images (up to 5, JPG / PNG / WebP, max 1 MB each)</span>
            {editing && (
              <label className="inline-flex min-h-11 w-fit cursor-pointer items-center rounded-[10px] border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-soft)]">
                Upload images
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={(event) => {
                    addImages(event.target.files)
                    event.currentTarget.value = ''
                  }}
                  disabled={!editing || loading}
                  className="sr-only"
                />
              </label>
            )}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {visibleImages.map((image, index) => (
                <div key={image.id} className="overflow-hidden rounded-xl border border-[var(--border)] bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={image.url} alt={index === 0 ? 'Restaurant cover image' : `Restaurant image ${index + 1}`} className="h-24 w-full object-cover" />
                  <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                    <span className="text-sm font-semibold text-[var(--plum)]">{index === 0 ? 'Cover' : `Image ${index + 1}`}</span>
                    {editing && (
                      <button
                        type="button"
                        onClick={() => removeImage(image.id)}
                        aria-label={`Remove restaurant image ${index + 1}`}
                        className="min-h-9 rounded-lg px-2 text-sm font-semibold text-[var(--crimson)] underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </fieldset>

        {(!readOnlyToggle || editing) && (
          <div className="sticky bottom-3 z-10 mt-4 flex flex-wrap justify-end gap-3 rounded-[20px] border border-[var(--border)] bg-white/95 p-3 shadow-lg backdrop-blur">
            {readOnlyToggle && (
              <button
                type="button"
                onClick={() => {
                  setEditing(false)
                  setError('')
                  setMessage('')
                  setFieldErrors({})
                }}
                className="min-h-11 rounded-[10px] border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-soft)]"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={loading}
              className="min-h-11 rounded-[10px] bg-[var(--crimson)] px-5 text-sm font-bold text-white hover:bg-[var(--crimson-hover)] disabled:opacity-60"
            >
              {loading ? 'Saving…' : restaurant ? 'Save changes' : 'Add restaurant'}
            </button>
          </div>
        )}
      </form>
    </div>
  )
}
