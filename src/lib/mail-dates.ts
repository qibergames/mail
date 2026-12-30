/** List dates the way Gmail shortens them: the time today, the day this year, the full date before that. */
export function formatListDate(value: string, locale: string, now = new Date()) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  if (date.toDateString() === now.toDateString()) return date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
  if (date.getFullYear() === now.getFullYear()) return date.toLocaleDateString(locale, { month: 'short', day: 'numeric' })
  return date.toLocaleDateString(locale, { year: 'numeric', month: '2-digit', day: '2-digit' })
}

export function relativeTime(date: Date, locale: string, now = Date.now()) {
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  const minutes = Math.round((date.getTime() - now) / 60_000)
  if (Math.abs(minutes) < 60) return formatter.format(minutes, 'minute')
  const hours = Math.round(minutes / 60)
  if (Math.abs(hours) < 24) return formatter.format(hours, 'hour')
  const days = Math.round(hours / 24)
  if (Math.abs(days) < 30) return formatter.format(days, 'day')
  const months = Math.round(days / 30)
  if (Math.abs(months) < 12) return formatter.format(months, 'month')
  return formatter.format(Math.round(months / 12), 'year')
}

export type SnoozePreset = { id: 'today' | 'tomorrow' | 'week' | 'weekend' | 'nextWeek'; label: string; at: Date }

const at = (now: Date, days: number, hour: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour)

/** Gmail's snooze choices, leaving out the ones that would land in the past or repeat another. */
export function snoozePresets(now = new Date()): Array<SnoozePreset> {
  const weekday = now.getDay()
  const presets: Array<SnoozePreset> = []
  if (now.getHours() < 17) presets.push({ id: 'today', label: 'Later today', at: at(now, 0, 18) })
  presets.push({ id: 'tomorrow', label: 'Tomorrow', at: at(now, 1, 8) })
  if (weekday >= 1 && weekday <= 3) presets.push({ id: 'week', label: 'Later this week', at: at(now, 2, 8) })
  if (weekday >= 1 && weekday <= 4) presets.push({ id: 'weekend', label: 'This weekend', at: at(now, 6 - weekday, 8) })
  // On Sunday "tomorrow" already is Monday.
  if (weekday !== 0) presets.push({ id: 'nextWeek', label: 'Next week', at: at(now, 8 - weekday, 8) })
  return presets
}

/** Times mail is usually put off to: the next working morning rather than the middle of the night. */
export function schedulePresets(now = new Date()): Array<{ label: string; at: Date }> {
  const weekday = now.getDay()
  return [
    { label: 'Tomorrow morning', at: at(now, 1, 8) },
    { label: 'Tomorrow afternoon', at: at(now, 1, 13) },
    ...(weekday === 0 ? [] : [{ label: 'Monday morning', at: at(now, 8 - weekday, 8) }]),
  ]
}

/** Value of a datetime-local input for a moment in the device's own time zone. */
export function toLocalInput(value: Date | string) {
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}
