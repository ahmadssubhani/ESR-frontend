/** web-push needs a mailto: or https: contact; a plain email address is accepted and prefixed. */
export function vapidSubject(raw: string | undefined): string | null {
  const value = raw?.trim()
  if (!value) return null
  if (value.startsWith('mailto:') || value.startsWith('https://')) return value
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? `mailto:${value}` : null
}
