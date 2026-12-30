import { useEffect } from 'react'
import { checkForUpdate } from '@/lib/app-update'
import { mailStore } from '@/lib/mail-store'

/**
 * Keeps mail current: a WebSocket to the user's hub that reconnects with backoff when it drops (deploys, sleep,
 * network changes) and is kept alive with pings, plus polling as a safety net while the tab is visible.
 */
export function useRealtime() {
  useEffect(() => {
    const state: { socket: WebSocket | null; attempts: number; closed: boolean; timer?: ReturnType<typeof setTimeout>; ping?: ReturnType<typeof setInterval> } = { socket: null, attempts: 0, closed: false }
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const connect = () => {
      if (state.closed || (state.socket && state.socket.readyState <= WebSocket.OPEN)) return
      const socket = new WebSocket(`${protocol}//${location.host}/api/realtime`)
      state.socket = socket
      socket.onopen = () => {
        if (state.attempts > 0) void checkForUpdate({ force: true })
        state.attempts = 0
        void mailStore.sync()
        state.ping = setInterval(() => { if (socket.readyState === WebSocket.OPEN) socket.send('ping') }, 25_000)
      }
      socket.onmessage = (event) => { if (event.data !== 'pong') void mailStore.sync() }
      socket.onerror = () => socket.close()
      socket.onclose = () => {
        if (state.ping) clearInterval(state.ping)
        if (state.socket === socket) state.socket = null
        if (state.closed) return
        const delay = Math.min(30_000, 1_000 * 2 ** state.attempts)
        state.attempts += 1
        state.timer = setTimeout(connect, delay)
      }
    }
    const wake = () => {
      if (document.visibilityState !== 'visible') return
      void mailStore.sync()
      if (!state.socket) { clearTimeout(state.timer); state.attempts = 0; connect() }
    }
    connect()
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)
    window.addEventListener('focus', wake)
    const poll = setInterval(() => { if (document.visibilityState === 'visible') void mailStore.sync() }, 60_000)
    if ('clearAppBadge' in navigator) void navigator.clearAppBadge()
    return () => {
      state.closed = true
      clearTimeout(state.timer)
      if (state.ping) clearInterval(state.ping)
      clearInterval(poll)
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('online', wake)
      window.removeEventListener('focus', wake)
      state.socket?.close()
    }
  }, [])
}
