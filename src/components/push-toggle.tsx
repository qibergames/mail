import { Trans, useLingui } from '@lingui/react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Switch } from './ui/checkbox'
import { decodeBase64Url, normalizeVapidKey } from '@/lib/vapid'

function applicationServerKey(value: string) {
  const normalized = normalizeVapidKey(value, 65)
  if (!normalized.key) throw new Error(`Invalid VAPID public key (${normalized.error})`)
  return decodeBase64Url(normalized.key)!.buffer as ArrayBuffer
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms)
    promise.then((value) => { clearTimeout(timer); resolve(value) }, (error: unknown) => { clearTimeout(timer); reject(error instanceof Error ? error : new Error(String(error))) })
  })
}

export function PushToggle() {
  const { i18n } = useLingui()
  // Unknown while rendering on the server, so the page does not claim the browser cannot do it.
  const supported = useSyncExternalStore(() => () => undefined, () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window, () => null)
  const [subscribed, setSubscribed] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')

  useEffect(() => {
    if (!supported) return
    void navigator.serviceWorker.ready
      .then((registration) => registration.pushManager.getSubscription())
      .then((subscription) => {
        setSubscribed(Boolean(subscription))
        if (subscription) return fetch('/api/push', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription: subscription.toJSON(), locale: i18n.locale }),
        })
      })
      .catch((error) => { console.error(error); setSubscribed(false) })
  }, [i18n.locale, supported])

  async function toggle() {
    if (!supported) return
    setBusy(true)
    setFailure('')
    try {
      const registration = await withTimeout(navigator.serviceWorker.ready, 10_000, i18n._('The service worker did not start. Reload the page and try again.'))
      const current = await registration.pushManager.getSubscription()
      if (current) {
        await fetch('/api/push', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: current.endpoint }),
        })
        await current.unsubscribe()
        setSubscribed(false)
        return
      }
      if (await Notification.requestPermission() !== 'granted') { setSubscribed(false); setFailure(i18n._('Notifications are blocked for this site. Allow them in the browser\'s site settings and try again.')); return }
      const response = await fetch('/api/push')
      const body = await response.json<{ publicKey?: string; error?: string }>().catch(() => null)
      if (!response.ok || !body?.publicKey) throw new Error(body?.error || i18n._('Push notifications are not configured on the server.'))
      const publicKey = body.publicKey
      // subscribe() never settles when the browser cannot reach its push service (some webviews, blocked networks).
      const subscription = await withTimeout(registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey(publicKey),
      }), 20_000, i18n._('The browser\'s push service did not respond. Try again in a regular browser window.'))
      const saved = await fetch('/api/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: subscription.toJSON(), locale: i18n.locale }),
      })
      if (!saved.ok) {
        await subscription.unsubscribe()
        throw new Error('Push subscription failed')
      }
      setSubscribed(true)
    } catch (caught) {
      console.error(caught)
      setFailure(caught instanceof Error ? caught.message : i18n._('Push subscription failed'))
    } finally {
      setBusy(false)
    }
  }

  if (supported === false) return <span className="text-[13px] text-muted-foreground"><Trans id="Not supported in this browser" /></span>
  return (
    <div className="flex max-w-sm flex-wrap items-center gap-3">
      <span className="text-[13px] text-muted-foreground">{busy || subscribed === null ? <Trans id="Checking…" /> : <Trans id={subscribed ? 'Notifications on' : 'Notifications off'} />}</span>
      <Switch checked={subscribed === true} disabled={busy || subscribed === null} onChange={() => void toggle()} aria-label={i18n._('Push notifications')} />
      {failure && <span role="alert" className="basis-full text-xs text-pretty text-danger">{failure}</span>}
    </div>
  )
}
