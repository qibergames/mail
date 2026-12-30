import type { MailView } from '@/lib/mail-views'

export type ShortcutCommand =
  | 'compose' | 'search' | 'next' | 'previous' | 'back' | 'archive' | 'trash' | 'spam' | 'star' | 'select'
  | 'reply' | 'forward' | 'snooze' | 'read' | 'unread' | 'undo' | 'help'

export type Shortcut = { command: ShortcutCommand } | { go: MailView }

/** Gmail's own keys, so there is nothing new to learn. */
const KEYS: Record<string, ShortcutCommand> = {
  c: 'compose', '/': 'search', j: 'next', ArrowDown: 'next', k: 'previous', ArrowUp: 'previous', u: 'back', Escape: 'back',
  e: 'archive', '#': 'trash', Delete: 'trash', '!': 'spam', s: 'star', x: 'select', r: 'reply', f: 'forward', b: 'snooze',
  I: 'read', U: 'unread', z: 'undo', '?': 'help',
}
const GO: Record<string, MailView> = { i: 'inbox', s: 'starred', b: 'snoozed', t: 'sent', d: 'drafts', a: 'archived' }

export type KeyPress = { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }

/** Reads one key press. `g` starts a two-key jump, so the caller keeps `pending` for the press after it. */
export function readShortcut(event: KeyPress, pending: boolean): { shortcut: Shortcut | null; pending: boolean } {
  if (event.ctrlKey || event.metaKey || event.altKey) return { shortcut: null, pending: false }
  if (pending) return { shortcut: event.key in GO ? { go: GO[event.key] } : null, pending: false }
  if (event.key === 'g') return { shortcut: null, pending: true }
  return { shortcut: event.key in KEYS ? { command: KEYS[event.key] } : null, pending: false }
}

/** What the help dialog lists, in its groups. */
export const SHORTCUT_HELP: Array<{ title: string; items: Array<{ keys: Array<string>; label: string }> }> = [
  { title: 'Getting around', items: [
    { keys: ['j', 'k'], label: 'Next or previous conversation' },
    { keys: ['Enter'], label: 'Open conversation' },
    { keys: ['u'], label: 'Back to the list' },
    { keys: ['/'], label: 'Search mail' },
    { keys: ['g', 'i'], label: 'Go to Inbox' },
    { keys: ['g', 's'], label: 'Go to Starred' },
    { keys: ['g', 't'], label: 'Go to Sent' },
    { keys: ['g', 'd'], label: 'Go to Drafts' },
  ] },
  { title: 'Writing', items: [
    { keys: ['c'], label: 'Compose' },
    { keys: ['r'], label: 'Reply' },
    { keys: ['f'], label: 'Forward' },
    { keys: ['Ctrl', 'Enter'], label: 'Send' },
  ] },
  { title: 'Sorting mail', items: [
    { keys: ['e'], label: 'Archive' },
    { keys: ['#'], label: 'Delete' },
    { keys: ['!'], label: 'Report spam' },
    { keys: ['b'], label: 'Snooze' },
    { keys: ['s'], label: 'Star' },
    { keys: ['x'], label: 'Select' },
    { keys: ['Shift', 'i'], label: 'Mark read' },
    { keys: ['Shift', 'u'], label: 'Mark unread' },
    { keys: ['z'], label: 'Undo' },
    { keys: ['?'], label: 'Show this list' },
  ] },
]
