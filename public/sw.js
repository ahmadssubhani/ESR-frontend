self.addEventListener('push', (event) => {
  let payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  } catch (error) {
    console.error('Could not parse push notification payload:', error)
  }

  const title = typeof payload.title === 'string' ? payload.title : 'New restaurant offer'
  const body = typeof payload.body === 'string' ? payload.body : ''
  const icon = typeof payload.icon === 'string' ? payload.icon : '/icon.svg'
  const url = typeof payload.url === 'string' ? payload.url : '/user/offers'

  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon,
    data: { url },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const requestedUrl = event.notification.data && typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/user/offers'
    const target = new URL(requestedUrl, self.location.origin)
    if (target.origin !== self.location.origin) return

    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of windows) {
      if (typeof client.navigate === 'function') await client.navigate(target.href)
      await client.focus()
      return
    }

    await self.clients.openWindow(target.href)
  })())
})
