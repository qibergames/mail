import { useSyncExternalStore } from 'react'
import { DEFAULT_PREFERENCES, preferences } from '@/lib/preferences'

export function usePreferences() {
  return useSyncExternalStore(preferences.subscribe, preferences.get, () => DEFAULT_PREFERENCES)
}
