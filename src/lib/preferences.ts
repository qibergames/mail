export type Density = 'comfortable' | 'compact'
export type ReadingPane = 'none' | 'right'
export type Preferences = { density: Density; readingPane: ReadingPane; shortcuts: boolean }

const STORAGE_KEY = 'qibermail:preferences'

/** Gmail's own defaults: one roomy list, with a conversation opening over it. */
export const DEFAULT_PREFERENCES: Preferences = { density: 'comfortable', readingPane: 'none', shortcuts: true }

export function parsePreferences(stored: string | null): Preferences {
  let value: Partial<Record<keyof Preferences, unknown>> = {}
  try { value = (JSON.parse(stored ?? '{}') ?? {}) as typeof value } catch { /* unreadable: fall back to the defaults */ }
  return {
    density: value.density === 'compact' ? 'compact' : 'comfortable',
    readingPane: value.readingPane === 'right' ? 'right' : 'none',
    shortcuts: value.shortcuts !== false,
  }
}

const listeners = new Set<() => void>()
let current: Preferences | null = null

/** Per-device display preferences. They describe this screen, so they stay in the browser. */
export const preferences = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
  get(): Preferences {
    if (current) return current
    let stored: string | null = null
    try { stored = localStorage.getItem(STORAGE_KEY) } catch { /* storage unavailable */ }
    current = parsePreferences(stored)
    return current
  },
  set(changes: Partial<Preferences>) {
    current = { ...preferences.get(), ...changes }
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(current)) } catch { /* storage unavailable */ }
    for (const listener of listeners) listener()
  },
}
