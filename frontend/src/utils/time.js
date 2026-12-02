/** "2026-11-02 10:00:00" or "2026-12-01 21:21:56.335921" -> "10:00:00" */
export function hhmmss(timestamp) {
  if (!timestamp) return '—'
  const match = String(timestamp).match(/(\d{2}:\d{2}:\d{2})/)
  return match ? match[1] : '—'
}

/** "2026-11-02 10:00:00" -> "Nov 2, 2026 • 10:00:00" */
export function friendlyTimestamp(timestamp) {
  if (!timestamp) return '—'
  const normalized = String(timestamp).trim().replace(' ', 'T')
  const date = new Date(normalized)
  if (Number.isNaN(date.getTime())) return String(timestamp)
  return (
    date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }) +
    ' • ' +
    hhmmss(timestamp)
  )
}
