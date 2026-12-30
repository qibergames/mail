import { useLingui } from '@lingui/react'
import { Laptop, Moon, Sun } from 'lucide-react'
import { useTheme } from './theme-provider'
import { Switch } from './ui/checkbox'
import { Segmented } from './ui/segmented'
import { usePreferences } from '@/hooks/use-preferences'
import { isLocale } from '@/lib/locale'
import type { Locale } from '@/lib/locale'
import { preferences } from '@/lib/preferences'

/** The controls behind the display settings, shared by the quick settings panel, the settings page and the sign-in page. */
export function ThemeControl({ className }: { className?: string }) {
  const { i18n } = useLingui()
  const { theme, setTheme } = useTheme()
  return <Segmented className={className} label={i18n._('Theme')} value={theme} onChange={setTheme} options={[{ value: 'light', label: i18n._('Light'), icon: Sun }, { value: 'dark', label: i18n._('Dark'), icon: Moon }, { value: 'system', label: i18n._('System'), icon: Laptop }]} />
}

function changeLocale(locale: Locale) {
  document.cookie = `qibermail-locale=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`
  location.reload()
}

export function LocaleControl({ className }: { className?: string }) {
  const { i18n } = useLingui()
  return <Segmented className={className} label={i18n._('Language')} value={isLocale(i18n.locale) ? i18n.locale : 'hu'} onChange={changeLocale} options={[{ value: 'hu', label: 'Magyar' }, { value: 'en', label: 'English' }]} />
}

export function DensityControl({ className }: { className?: string }) {
  const { i18n } = useLingui()
  return <Segmented className={className} label={i18n._('Density')} value={usePreferences().density} onChange={(density) => preferences.set({ density })} options={[{ value: 'comfortable', label: i18n._('Comfortable') }, { value: 'compact', label: i18n._('Compact') }]} />
}

export function ReadingPaneControl({ className }: { className?: string }) {
  const { i18n } = useLingui()
  return <Segmented className={className} label={i18n._('Reading pane')} value={usePreferences().readingPane} onChange={(readingPane) => preferences.set({ readingPane })} options={[{ value: 'none', label: i18n._('No split') }, { value: 'right', label: i18n._('Right of the list') }]} />
}

export function ShortcutsControl() {
  const { i18n } = useLingui()
  return <Switch aria-label={i18n._('Keyboard shortcuts')} checked={usePreferences().shortcuts} onChange={(event) => preferences.set({ shortcuts: event.target.checked })} />
}
