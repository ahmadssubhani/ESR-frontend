'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertCircle, ArrowRight, Camera, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { ButtonLoader } from '@/components/ui/loader'
import { endDemoSession, getDemoRole, subscribeToDemoRole } from '@/lib/demo-session'
import { isProfileGender, PROFILE_GENDER_OPTIONS } from '@/lib/profile-gender'
import { signOutBrowserUser } from '@/lib/auth/browser-session'
import { createClient } from '@/lib/supabase/client'
import { AVATAR_BUCKET } from '@/lib/supabase/avatar-storage'
import type { ProfileGender, Review, UserCoupon } from '@/types/database'
import PushNotifications from '@/components/user/PushNotifications'

type Related<T> = T | T[] | null

type ProfileReview = Pick<Review, 'id' | 'created_at' | 'comment' | 'rating_overall'> & {
  rating?: number | null
  review_text?: string | null
  restaurants?: Related<{ name: string | null }>
}

type ProfileRedemption = Pick<UserCoupon, 'id' | 'used_at'> & {
  created_at?: string | null
  status?: string | null
  offers?: Related<{
    name: string | null
    restaurants?: Related<{ name: string | null }>
  }>
}

function getStoredAvatarPath(imageUrl: string, userId: string) {
  try {
    const url = new URL(imageUrl)
    const prefix = `/storage/v1/object/public/${AVATAR_BUCKET}/${userId}/`
    if (!url.pathname.startsWith(prefix)) return null
    const filename = url.pathname.slice(prefix.length)
    return filename ? `${userId}/${filename}` : null
  } catch {
    return null
  }
}

interface ProfileProps {
  profile: {
    id: string
    full_name?: string
    phone?: string
    gender?: ProfileGender | null
    email?: string
    role?: string
    image_url?: string
  } | null
  reviews: ProfileReview[]
  redemptions: ProfileRedemption[]
  demoMode?: boolean
  showDiningActivity?: boolean
}

export default function ProfileClient({ profile, reviews, redemptions, demoMode = false, showDiningActivity = true }: ProfileProps) {
  const router = useRouter()
  const demoRole = useSyncExternalStore(subscribeToDemoRole, getDemoRole, () => null)
  const [fullName, setFullName] = useState(profile?.full_name || '')
  const [phone, setPhone] = useState(profile?.phone || '')
  const [gender, setGender] = useState<ProfileGender | ''>(profile?.gender || '')
  const [avatarUrl, setAvatarUrl] = useState(profile?.image_url || '')
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false)
  const [avatarError, setAvatarError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [saveSuccess, setSaveSuccess] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const avatarInputRef = useRef<HTMLInputElement>(null)
  const isSignOutNavigation = useRef(false)

  useEffect(() => {
    if (demoMode && !demoRole && !isSignOutNavigation.current) {
      router.replace('/auth/login?next=%2Fuser%2Fprofile')
    }
  }, [demoMode, demoRole, router])

  async function handleSignOut() {
    isSignOutNavigation.current = true
    setIsSigningOut(true)
    try {
      if (demoMode) {
        endDemoSession()
      } else {
        await signOutBrowserUser()
      }

      if (demoMode) {
        localStorage.removeItem('user_name')
        localStorage.removeItem('user_phone')
        localStorage.removeItem('user_avatar')
        window.dispatchEvent(new Event('user-avatar-changed'))
      }
      router.replace('/')
      router.refresh()
    } catch (error) {
      isSignOutNavigation.current = false
      setIsSigningOut(false)
      const message = error instanceof Error ? error.message : 'Could not sign out. Please try again.'
      toast.error(message)
    }
  }

  async function handleAvatarChange(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return
    input.value = ''
    setAvatarError(null)

    const extensionByType: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    }
    const extension = extensionByType[file.type]
    if (!extension) {
      const message = 'Choose a JPG, PNG, or WebP image.'
      setAvatarError(message)
      toast.error(message)
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      const message = 'Profile photos must be 5 MB or smaller.'
      setAvatarError(message)
      toast.error(message)
      return
    }

    setIsUploadingAvatar(true)
    let uploadedPath: string | null = null
    let profileUpdated = false
    let supabase: ReturnType<typeof createClient> | null = null

    try {
      if (demoMode) {
        if (file.size > 2 * 1024 * 1024) {
          throw new Error('Demo profile photos must be 2 MB or smaller.')
        }
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => {
            if (typeof reader.result === 'string') resolve(reader.result)
            else reject(new Error('Could not read the selected image.'))
          }
          reader.onerror = () => reject(reader.error ?? new Error('Could not read the selected image.'))
          reader.readAsDataURL(file)
        })
        localStorage.setItem('user_avatar', dataUrl)
        setAvatarUrl(dataUrl)
        window.dispatchEvent(new Event('user-avatar-changed'))
        toast.success('Profile photo updated')
        return
      }

      supabase = createClient()
      const { data: { user }, error: userError } = await supabase.auth.getUser()
      if (userError) throw userError
      if (!user) throw new Error('Sign in again before changing your profile photo.')

      const previousAvatarPath = avatarUrl ? getStoredAvatarPath(avatarUrl, user.id) : null
      uploadedPath = `${user.id}/${Date.now()}-${file.name}`
      const { error: uploadError } = await supabase.storage
        .from(AVATAR_BUCKET)
        .upload(uploadedPath, file, {
          cacheControl: '3600',
          contentType: file.type,
          upsert: true,
        })
      if (uploadError) {
        if (uploadError.message.toLowerCase().includes('bucket not found')) {
          throw new Error(`Profile photo storage bucket "${AVATAR_BUCKET}" was not found. Check NEXT_PUBLIC_AVATAR_BUCKET in Vercel and run supabase/avatars-bucket.sql in the matching Supabase project.`)
        }
        throw new Error(`Could not upload your profile photo: ${uploadError.message}`)
      }

      const { data: { publicUrl } } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(uploadedPath)
      const response = await fetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName,
          phone,
          gender: gender || null,
          image_url: publicUrl,
        }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'Failed to save the profile photo.')

      profileUpdated = true
      if (previousAvatarPath && previousAvatarPath !== uploadedPath) {
        const { error: removeError } = await supabase.storage.from(AVATAR_BUCKET).remove([previousAvatarPath])
        if (removeError) {
          console.error('Could not remove the previous profile photo:', removeError.message)
          toast.error('Profile photo saved, but the previous photo could not be removed.')
        }
      }
      setAvatarUrl(publicUrl)
      try {
        localStorage.setItem('user_avatar', publicUrl)
      } catch (storageError) {
        console.error('Could not cache the profile photo in this browser:', storageError)
      }
      window.dispatchEvent(new Event('user-avatar-changed'))
      toast.success('Profile photo updated')
      router.refresh()
    } catch (error) {
      if (uploadedPath && !profileUpdated && supabase) {
        const { error: cleanupError } = await supabase.storage.from(AVATAR_BUCKET).remove([uploadedPath])
        if (cleanupError) console.error('Could not remove the unlinked profile photo:', cleanupError.message)
      }
      console.error('Error updating profile photo:', error)
      const message = error instanceof Error ? error.message : 'Failed to update profile photo.'
      setAvatarError(message)
      toast.error(message)
    } finally {
      setIsUploadingAvatar(false)
    }
  }

  async function handleSaveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSaving(true)
    setSaveError(null)
    setSaveSuccess(false)

    try {
      if (demoMode) {
        localStorage.setItem('user_name', fullName)
        localStorage.setItem('user_phone', phone)
        setSaveSuccess(true)
        toast.success('Profile updated')
        return
      }

      const response = await fetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName,
          phone,
          gender: gender || null,
          image_url: avatarUrl || null,
        }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'Failed to update profile')

      localStorage.setItem('user_name', fullName)
      localStorage.setItem('user_phone', phone)
      if (avatarUrl) localStorage.setItem('user_avatar', avatarUrl)
      window.dispatchEvent(new Event('user-avatar-changed'))
      setSaveSuccess(true)
      toast.success('Profile updated')
      router.refresh()
    } catch (error) {
      console.error('Error updating profile:', error)
      const message = error instanceof Error ? error.message : 'Failed to update profile'
      setSaveError(message)
      toast.error(message)
    } finally {
      setIsSaving(false)
    }
  }

  if (demoMode && !demoRole) {
    return (
      <p role="status" className="py-12 text-center text-base font-medium text-[var(--plum)]">
        {isSigningOut ? 'Signing out…' : 'Redirecting to sign in…'}
      </p>
    )
  }

  const roleLabel = demoMode || profile?.role === 'customer' || profile?.role === 'diner'
    ? 'Customer'
    : profile?.role === 'restaurant' || profile?.role === 'owner'
      ? 'Restaurant owner'
      : profile?.role || 'Customer'

  return (
    <div className="min-h-[calc(100vh-8rem)] bg-[var(--background)] px-4 pb-12 pt-12 sm:px-6 sm:pt-16">
      <div className="mx-auto max-w-[870px]">
        <div className="mb-6 flex flex-col items-center">
          <div className="relative h-28 w-28 overflow-hidden rounded-full border-4 border-white bg-[var(--surface-muted)] shadow-md">
            {avatarUrl ? (
              <Image src={avatarUrl} alt="Profile photo" fill sizes="112px" unoptimized className="object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[var(--muted)]">
                <UserRound aria-hidden="true" size={48} strokeWidth={1.5} />
              </div>
            )}
          </div>
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            aria-label="Choose a profile photo"
            onChange={(event) => void handleAvatarChange(event)}
          />
          <button
            type="button"
            onClick={() => avatarInputRef.current?.click()}
            disabled={isUploadingAvatar || isSaving}
            className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-full border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Camera aria-hidden="true" size={16} />
            {isUploadingAvatar ? 'Uploading photo…' : 'Edit profile photo'}
          </button>
          {avatarError && <p role="alert" className="mt-2 text-center text-sm text-[var(--crimson)]">{avatarError}</p>}
        </div>

        <header className="mb-7 flex items-end justify-between gap-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--crimson)]">
              Your ESR account
            </p>
            <h1 className="esr-serif mt-2 text-3xl font-semibold text-[var(--plum)] sm:text-[30px]">
              Welcome, {fullName || 'Foodie'}.
            </h1>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            disabled={isSigningOut}
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-white px-5 text-sm font-medium text-[var(--plum)] hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSigningOut ? 'Signing out…' : 'Sign out'}
          </button>
        </header>

        <section aria-label="Profile details" className="esr-card p-5 sm:p-6">
          <form onSubmit={handleSaveProfile} className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
            <div>
              <label htmlFor="profile-full-name" className="mb-2 block text-sm font-medium text-[var(--muted)]">
                Full name
              </label>
              <input
                id="profile-full-name"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                className="esr-auth-input min-h-11 w-full rounded-lg px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="profile-phone" className="mb-2 block text-sm font-medium text-[var(--muted)]">
                Mobile
              </label>
              <input
                id="profile-phone"
                type="tel"
                autoComplete="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="+92 300 1234567"
                className="esr-auth-input min-h-11 w-full rounded-lg px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="profile-gender" className="mb-2 block text-sm font-medium text-[var(--muted)]">
                Gender <span className="font-normal">(optional)</span>
              </label>
              <select
                id="profile-gender"
                value={gender}
                onChange={(event) => {
                  const value = event.target.value
                  setGender(value === '' || isProfileGender(value) ? value : '')
                }}
                className="esr-auth-input min-h-11 w-full rounded-lg px-3 text-sm"
              >
                <option value="">Not specified</option>
                {PROFILE_GENDER_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="profile-email" className="mb-2 block text-sm font-medium text-[var(--muted)]">
                Email
              </label>
              <input
                id="profile-email"
                type="email"
                value={profile?.email || ''}
                readOnly
                aria-readonly="true"
                className="esr-auth-input min-h-11 w-full rounded-lg px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="profile-role" className="mb-2 block text-sm font-medium text-[var(--muted)]">
                Role
              </label>
              <input
                id="profile-role"
                type="text"
                value={roleLabel}
                readOnly
                aria-readonly="true"
                className="esr-auth-input min-h-11 w-full rounded-lg px-3 text-sm"
              />
            </div>

            {saveError && (
              <p role="alert" className="col-span-full flex items-start gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-sm text-[var(--plum)]">
                <AlertCircle aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--crimson)]" size={17} />
                <span>Error: {saveError}</span>
              </p>
            )}
            <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
              {saveSuccess ? 'Profile updated' : ''}
            </p>
            <div className="col-span-full pt-1">
              <button
                type="submit"
                disabled={isSaving || isUploadingAvatar}
                className="esr-primary-button inline-flex min-h-12 items-center justify-center rounded-lg px-6 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSaving ? <ButtonLoader label="Saving…" /> : 'Save profile'}
              </button>
            </div>
          </form>
        </section>

        {!demoMode && <PushNotifications mode="settings" />}

        {showDiningActivity && <section aria-labelledby="dining-activity-heading" className="esr-card mt-4 p-6 sm:px-6 sm:py-10">
          <h2 id="dining-activity-heading" className="esr-serif text-2xl font-semibold text-[var(--plum)]">
            Your dining activity
          </h2>
          <div className="mt-4 flex flex-wrap gap-2">
            <p className="basis-full text-sm text-[var(--muted)]">
              {reviews.length} {reviews.length === 1 ? 'review' : 'reviews'} · {redemptions.length} {redemptions.length === 1 ? 'discount claimed' : 'discounts claimed'}
            </p>
            <Link
              href="/user/reviews"
              className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-[var(--border)] bg-white px-4 text-sm font-medium text-[var(--plum)] hover:bg-[var(--surface-muted)]"
            >
              My reviews <ArrowRight aria-hidden="true" size={15} />
            </Link>
            <Link
              href="/user/vouchers"
              className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-[var(--border)] bg-white px-4 text-sm font-medium text-[var(--plum)] hover:bg-[var(--surface-muted)]"
            >
              My discounts <ArrowRight aria-hidden="true" size={15} />
            </Link>
            <Link
              href="/user/favourites"
              className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-[var(--border)] bg-white px-4 text-sm font-medium text-[var(--plum)] hover:bg-[var(--surface-muted)]"
            >
              Saved offers <ArrowRight aria-hidden="true" size={15} />
            </Link>
          </div>
        </section>}
      </div>
    </div>
  )
}
