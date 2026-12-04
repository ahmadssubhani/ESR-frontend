'use client'

import * as Dialog from '@radix-ui/react-dialog'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Bell, Heart, Menu, MessageSquare, Tag, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { getClientPreviewRole, PREVIEW_RESTAURANT, WORKSPACE_PREVIEW_EVENT } from '@/lib/workspace-preview'

interface Props {
  profile: NavProfile | null
}

type NavProfile = {
  full_name: string | null
  image_url?: string | null
  avatar_url?: string | null
  role: string
  restaurant_id?: string | null
  restaurant_name?: string | null
  status?: string
}

type NotificationItem = { id: string; restaurant: string; message: string; href?: string; read: boolean }
const initialNotifications: NotificationItem[] = []

export default function UserNav({ profile }: Props) {
  const pathname = usePathname()
  const [clientProfile, setClientProfile] = useState<NavProfile | null | undefined>(undefined)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileLoadError, setProfileLoadError] = useState(false)
  const navProfile = clientProfile === undefined ? profile : clientProfile
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [userName, setUserName] = useState(profile?.full_name || 'Diner')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [notifications, setNotifications] = useState(initialNotifications)
  const unreadCount = notifications.filter((notification) => !notification.read).length
  const firstName = userName.trim().split(/\s+/)[0] || 'Account'
  const isSignedIn = Boolean(navProfile)
  const accountLoading = profileLoading

  useEffect(() => {
    let active = true
    let requestId = 0
    const supabase = createClient()

    async function syncProfile(userId: string | null) {
      const currentRequest = ++requestId
      if (!userId) {
        const previewRole = getClientPreviewRole()
        if (active) {
          if (previewRole === 'admin') {
            setClientProfile({
              full_name: 'ESR Admin',
              image_url: null,
              role: 'admin',
              restaurant_id: null,
              status: 'active',
            })
          } else if (previewRole === 'restaurant') {
            setClientProfile({
              full_name: PREVIEW_RESTAURANT.name,
              image_url: null,
              role: 'restaurant',
              restaurant_id: PREVIEW_RESTAURANT.id,
              restaurant_name: PREVIEW_RESTAURANT.name,
              status: 'active',
            })
          } else {
            setClientProfile(null)
          }
          setProfileLoading(false)
          setProfileLoadError(false)
        }
        return
      }

      if (active) {
        setProfileLoading(true)
        setProfileLoadError(false)
      }
      const { data, error } = await supabase
        .from('profiles')
        .select('full_name, image_url, role, restaurant_id, status')
        .eq('id', userId)
        .maybeSingle()
      if (!active || currentRequest !== requestId) return
      if (error || !data) {
        if (error) console.error('Could not load the signed-in workspace profile:', error.message)
        setClientProfile(null)
        setProfileLoadError(true)
        setProfileLoading(false)
        return
      }

      let restaurantName: string | null = null
      if (data.restaurant_id) {
        const { data: restaurant, error: restaurantError } = await supabase
          .from('restaurants')
          .select('name')
          .eq('id', data.restaurant_id)
          .maybeSingle()
        if (restaurantError) console.error('Could not load the restaurant name for the header:', restaurantError.message)
        restaurantName = restaurant?.name || null
      }
      if (!active || currentRequest !== requestId) return
      setClientProfile({ ...data, restaurant_name: restaurantName })
      setProfileLoading(false)
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        void syncProfile(null)
      } else {
        window.setTimeout(() => {
          if (active) void syncProfile(session.user.id)
        }, 0)
      }
    })

    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        if (active) {
          console.error('Could not resolve the signed-in header session:', error.message)
          setProfileLoadError(true)
          setProfileLoading(false)
        }
        return
      }
      void syncProfile(data.session?.user.id || null)
    })

    const onPreviewChange = () => {
      void supabase.auth.getSession().then(({ data }) => {
        if (active && !data.session) void syncProfile(null)
      })
    }
    window.addEventListener(WORKSPACE_PREVIEW_EVENT, onPreviewChange)

    return () => {
      active = false
      subscription.unsubscribe()
      window.removeEventListener(WORKSPACE_PREVIEW_EVENT, onPreviewChange)
    }
  }, [])

  useEffect(() => {
    const updateUserData = () => {
      const localAvatar = localStorage.getItem('user_avatar')
      const localName = localStorage.getItem('user_name')
      setAvatarUrl(localAvatar || navProfile?.image_url || navProfile?.avatar_url || null)
      setUserName(localName || navProfile?.full_name || 'Account')
    }

    updateUserData()
    window.addEventListener('user-avatar-changed', updateUserData)
    window.addEventListener('storage', updateUserData)

    return () => {
      window.removeEventListener('user-avatar-changed', updateUserData)
      window.removeEventListener('storage', updateUserData)
    }
  }, [navProfile])

  const isDiscover = pathname === '/user/offers'
  const isFeed = pathname.startsWith('/user/foodies-feed')
  const isFavourites = pathname.startsWith('/user/favourites')

  return (
    <>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--background)]/95 shadow-sm backdrop-blur">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-5 lg:gap-8">
            <Link href="/user/offers" className="group flex shrink-0 flex-col leading-none" aria-label="ESR Discover">
              <span className="esr-serif text-[1.7rem] font-bold tracking-tight">
                esr<span className="text-[var(--gold)]">.</span>
              </span>
              <span className="mt-1 text-[0.625rem] font-bold tracking-[0.13em] text-[var(--muted)]">
                EAT SLEEP REPEAT
              </span>
            </Link>

            <nav aria-label="Main navigation" className="hidden items-center gap-1 md:flex">
              <Link
                href="/user/offers"
                aria-current={isDiscover ? 'page' : undefined}
                className={`rounded-full px-3 py-2 text-sm font-semibold transition-colors ${
                  isDiscover ? 'text-[var(--crimson)]' : 'text-[var(--plum)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                Discover
              </Link>
              <Link
                href="/user/foodies-feed"
                aria-current={isFeed ? 'page' : undefined}
                className={`rounded-full px-3 py-2 text-sm font-semibold transition-colors ${
                  isFeed ? 'text-[var(--crimson)]' : 'text-[var(--plum)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                Foodie Feed
              </Link>
              <Link
                href="/user/favourites"
                aria-current={isFavourites ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold transition-colors ${
                  isFavourites ? 'text-[var(--crimson)]' : 'text-[var(--plum)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                <Heart aria-hidden="true" size={16} /> Saved offers
              </Link>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {isSignedIn && <Dialog.Root>
              <Dialog.Trigger asChild>
                <button
                  type="button"
                  aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'}
                  className="relative inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--plum)] hover:bg-white"
                >
                  <Bell aria-hidden="true" size={20} />
                  {unreadCount > 0 && (
                    <span className="absolute right-1 top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--crimson)] px-1 text-xs font-bold text-white">
                      {unreadCount}
                    </span>
                  )}
                </button>
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--plum)]/55 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out" />
                <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[85dvh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-[var(--border)] bg-white p-5 shadow-2xl sm:p-7">
                  <div className="mb-4 flex items-start justify-between gap-4">
                    <div>
                      <Dialog.Title className="esr-serif text-3xl font-bold">Notifications</Dialog.Title>
                      <Dialog.Description className="mt-1 text-sm text-[var(--muted)]">
                        Updates about your ESR vouchers and savings.
                      </Dialog.Description>
                    </div>
                    <Dialog.Close asChild>
                      <button
                        type="button"
                        aria-label="Close notifications"
                        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--surface-muted)] text-[var(--plum)] hover:bg-[var(--surface-soft)]"
                      >
                        <X aria-hidden="true" size={20} />
                      </button>
                    </Dialog.Close>
                  </div>

                  <ul className="divide-y divide-[var(--border)]">
                    {notifications.map((notification) => (
                      <li key={notification.id} className="flex items-start justify-between gap-4 py-4">
                        <div className="flex min-w-0 gap-3">
                          {!notification.read && (
                            <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--crimson)]" aria-hidden="true" />
                          )}
                          <div className="min-w-0">
                            <p className="font-bold text-[var(--plum)]">{notification.restaurant}</p>
                            {notification.href ? (
                              <Link href={notification.href} className="mt-1 inline-block min-h-11 py-2 text-sm text-[var(--crimson)] underline-offset-2 hover:underline">
                                {notification.message}
                              </Link>
                            ) : (
                              <p className="mt-1 text-sm text-[var(--muted)]">{notification.message}</p>
                            )}
                            <span className="mt-2 inline-block rounded-full bg-[var(--surface-muted)] px-2.5 py-1 text-xs font-semibold text-[var(--muted)]">
                              ESR update
                            </span>
                            {!notification.read && <span className="sr-only">Unread</span>}
                          </div>
                        </div>
                        {!notification.read && (
                          <button
                            type="button"
                            onClick={() =>
                              setNotifications((current) =>
                                current.map((item) =>
                                  item.id === notification.id ? { ...item, read: true } : item
                                )
                              )
                            }

                            className="min-h-11 shrink-0 rounded-lg px-2 text-left text-sm font-bold text-[var(--crimson)] underline-offset-2 hover:underline"
                          >
                            <span className="sr-only">Mark {notification.restaurant} notification </span>
                            Mark as read
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>}

            <Link href="/business" className="esr-outline-button hidden min-h-11 items-center rounded-[10px] border border-[var(--border)] bg-white px-3.5 text-sm font-semibold text-[var(--plum)] md:inline-flex">
              Business workspace
            </Link>

            {accountLoading ? (
              <span role="status" aria-live="polite" aria-label="Loading account" className="inline-flex min-h-11 max-w-[25vw] items-center truncate rounded-full bg-[var(--surface-muted)] px-2 text-xs font-semibold text-[var(--plum)] sm:max-w-none sm:px-3 sm:text-sm">
                Loading…
              </span>
            ) : isSignedIn ? (
              navProfile?.role === 'admin' ? (
                <Link href="/admin/dashboard" aria-label="ESR Admin workspace" className="inline-flex min-h-11 max-w-[30vw] items-center truncate rounded-[10px] bg-[var(--crimson)] px-3.5 text-sm font-bold text-white hover:bg-[var(--crimson-hover)] sm:max-w-64">
                  ESR · Admin
                </Link>
              ) : navProfile?.role === 'restaurant' && navProfile?.status !== 'suspended' ? (
                <Link href="/restaurant/overview" aria-label={`ESR restaurant workspace: ${navProfile.restaurant_name || 'Restaurant'}`} className="inline-flex min-h-11 max-w-[30vw] min-w-0 items-center truncate rounded-[10px] bg-[var(--crimson)] px-3.5 text-sm font-bold text-white hover:bg-[var(--crimson-hover)] sm:max-w-64">
                  ESR · {navProfile.restaurant_name || 'Restaurant'}
                </Link>
              ) : navProfile?.role === 'restaurant' ? (
                <Link href="/business" aria-label="Restaurant workspace" className="inline-flex min-h-11 max-w-[30vw] min-w-0 items-center truncate rounded-[10px] bg-[var(--surface-muted)] px-3.5 text-sm font-bold text-[var(--plum)] sm:max-w-64">
                  Suspended
                </Link>
              ) : (
                <Link
                  href="/user/profile"
                  aria-label={`Account: ${userName}`}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--crimson)] px-3 text-sm font-bold text-white hover:bg-[var(--crimson-hover)]"
                >
                  <span className="relative flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-white/20">
                    {avatarUrl ? (
                      <Image src={avatarUrl} alt="" fill sizes="28px" unoptimized={avatarUrl.startsWith('data:') || avatarUrl.includes('supabase.co')} className="object-cover" />
                    ) : (
                      <span aria-hidden="true">{firstName.charAt(0).toUpperCase()}</span>
                    )}
                  </span>
                  <span className="hidden max-w-36 truncate sm:inline">{firstName}</span>
                </Link>
              )
            ) : (
              <>
                {profileLoadError && <span role="status" className="hidden text-sm font-semibold text-[var(--muted)] sm:inline">Account unavailable</span>}
                <Link
                  href="/auth/login"
                  className="esr-outline-button hidden min-h-11 items-center rounded-full px-4 text-sm font-semibold md:inline-flex"
                >
                  Login
                </Link>
                <Link
                  href="/auth/signup"
                  className="esr-primary-button hidden min-h-11 items-center rounded-full px-4 text-sm font-semibold md:inline-flex"
                >
                  Sign up
                </Link>
              </>
            )}

            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((open) => !open)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--plum)] hover:bg-white md:hidden"
            >
              {mobileMenuOpen ? <X aria-hidden="true" size={21} /> : <Menu aria-hidden="true" size={21} />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            id="mobile-navigation"
            aria-label="Mobile navigation"
            className="border-t border-[var(--border)] bg-[var(--background)] px-4 py-3 md:hidden"
          >
            <div className="mx-auto flex max-w-7xl flex-col gap-1">
              <Link
                href="/user/offers"
                aria-current={isDiscover ? 'page' : undefined}
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-11 items-center gap-3 rounded-xl px-3 font-semibold text-[var(--plum)] hover:bg-white"
              >
                <Tag aria-hidden="true" size={18} /> Discover
              </Link>
              <Link
                href="/user/foodies-feed"
                aria-current={isFeed ? 'page' : undefined}
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-11 items-center gap-3 rounded-xl px-3 font-semibold text-[var(--plum)] hover:bg-white"
              >
                <MessageSquare aria-hidden="true" size={18} /> Foodie Feed
              </Link>
              <Link
                href="/user/favourites"
                aria-current={isFavourites ? 'page' : undefined}
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-11 items-center gap-3 rounded-xl px-3 font-semibold text-[var(--plum)] hover:bg-white"
              >
                <Heart aria-hidden="true" size={18} /> Saved offers
              </Link>
              <Link href="/business" onClick={() => setMobileMenuOpen(false)} className="flex min-h-11 items-center justify-center rounded-[10px] border border-[var(--border)] bg-white px-3 font-semibold text-[var(--plum)]">
                Business workspace
              </Link>
              {!isSignedIn && !accountLoading && (
                <>
                  <Link
                    href="/auth/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex min-h-11 items-center justify-center rounded-full border border-[var(--border)] bg-white px-3 font-semibold text-[var(--plum)] hover:bg-[var(--surface-soft)]"
                  >
                    Login
                  </Link>
                  <Link
                    href="/auth/signup"
                    onClick={() => setMobileMenuOpen(false)}
                    className="esr-primary-button flex min-h-11 items-center justify-center rounded-full px-3 font-semibold"
                  >
                    Sign up
                  </Link>
                </>
              )}
              {accountLoading && <p role="status" aria-live="polite" className="px-3 py-2 text-sm font-semibold text-[var(--muted)]">Loading account…</p>}
              {!accountLoading && navProfile?.role === 'admin' && (
                <Link href="/admin/dashboard" onClick={() => setMobileMenuOpen(false)} className="flex min-h-11 items-center justify-center rounded-[10px] bg-[var(--crimson)] px-3 font-bold text-white">
                  ESR · Admin
                </Link>
              )}
              {!accountLoading && navProfile?.role === 'restaurant' && navProfile?.status !== 'suspended' && (
                <Link href="/restaurant/overview" onClick={() => setMobileMenuOpen(false)} className="flex min-h-11 items-center justify-center rounded-[10px] bg-[var(--crimson)] px-3 font-bold text-white">
                  ESR · {navProfile.restaurant_name || 'Restaurant'}
                </Link>
              )}
              {!accountLoading && navProfile?.role === 'restaurant' && navProfile?.status === 'suspended' && (
                <Link href="/business" onClick={() => setMobileMenuOpen(false)} className="flex min-h-11 items-center justify-center rounded-[10px] bg-[var(--surface-muted)] px-3 font-bold text-[var(--plum)]">
                  Account suspended
                </Link>
              )}
              {!accountLoading && navProfile && !['admin', 'restaurant'].includes(navProfile.role) && (
                <Link href="/user/profile" onClick={() => setMobileMenuOpen(false)} className="flex min-h-11 items-center gap-2 rounded-full bg-[var(--crimson)] px-3 font-bold text-white">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20">{firstName.charAt(0).toUpperCase()}</span>
                  {firstName}
                </Link>
              )}
            </div>
          </nav>
        )}
      </header>
    </>
  )
}
