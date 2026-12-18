type PushSettings = {
  enabled: boolean
  subscribed: boolean
}

function isIOSDevice() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function isIOSHomeScreenInstallRequired() {
  if (!isIOSDevice()) return false
  return !window.matchMedia('(display-mode: standalone)').matches &&
    !(navigator as Navigator & { standalone?: boolean }).standalone
}

export function supportsWebPush() {
  return window.isSecureContext &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
}

async function registerServiceWorker() {
  return navigator.serviceWorker.register('/sw.js')
}

async function readPushSettings(): Promise<PushSettings> {
  const response = await fetch('/api/push/subscribe', { method: 'GET' })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Could not load notification settings.')
  return {
    enabled: result.enabled === true,
    subscribed: result.subscribed === true,
  }
}

export async function inspectPushSettings(): Promise<PushSettings> {
  if (!supportsWebPush() || Notification.permission === 'denied') {
    return { enabled: false, subscribed: false }
  }
  const registration = await registerServiceWorker()
  const localSubscription = await registration.pushManager.getSubscription()
  const settings = await readPushSettings()
  return {
    enabled: settings.enabled,
    subscribed: Boolean(localSubscription) && settings.subscribed,
  }
}

function toApplicationServerKey(value: string) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64 + '='.repeat((4 - base64.length % 4) % 4)
  const decoded = window.atob(padded)
  const key = new Uint8Array(decoded.length)
  for (let index = 0; index < decoded.length; index += 1) key[index] = decoded.charCodeAt(index)
  return key
}

async function postJson(path: string, body: unknown) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Could not update notification settings.')
}

export async function enablePushNotifications() {
  if (isIOSHomeScreenInstallRequired()) {
    throw new Error('On iPhone or iPad, add ESR to your Home Screen before enabling notifications.')
  }
  if (!supportsWebPush()) throw new Error('Web push notifications are not supported in this browser.')

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('Notification permission was not granted.')

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  if (!publicKey) throw new Error('Notifications are not configured yet. Please try again later.')

  const registration = await registerServiceWorker()
  const subscription = await registration.pushManager.getSubscription() ||
    await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: toApplicationServerKey(publicKey),
    })
  const serialized = subscription.toJSON()
  if (!serialized.endpoint || !serialized.keys?.p256dh || !serialized.keys.auth) {
    throw new Error('The browser returned an incomplete push subscription.')
  }

  await postJson('/api/push/subscribe', {
    endpoint: serialized.endpoint,
    keys: serialized.keys,
    user_agent: navigator.userAgent,
  })
}

export async function disablePushNotifications() {
  const registration = await navigator.serviceWorker.getRegistration()
  const subscription = await registration?.pushManager.getSubscription()
  if (!subscription) throw new Error('No push subscription is active in this browser.')

  await postJson('/api/push/unsubscribe', { endpoint: subscription.endpoint })
  await subscription.unsubscribe()
}
