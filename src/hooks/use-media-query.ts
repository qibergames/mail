import { useCallback, useSyncExternalStore } from 'react'

/** Whether a media query matches. False while rendering on the server. */
export function useMediaQuery(query: string) {
  const subscribe = useCallback((listener: () => void) => {
    const media = matchMedia(query)
    media.addEventListener('change', listener)
    return () => media.removeEventListener('change', listener)
  }, [query])
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches, () => false)
}

/** Tailwind's `md` breakpoint: from here on the sidebar and the one-line list fit. */
export const useIsDesktop = () => useMediaQuery('(width >= 48rem)')
