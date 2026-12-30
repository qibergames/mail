import { describe, expect, test } from 'bun:test'
import { readShortcut } from './shortcuts'

const press = (key: string, modifiers = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, ...modifiers })

describe('readShortcut', () => {
  test('knows Gmail’s single keys', () => {
    expect(readShortcut(press('e'), false).shortcut).toEqual({ command: 'archive' })
    expect(readShortcut(press('#'), false).shortcut).toEqual({ command: 'trash' })
    expect(readShortcut(press('U'), false).shortcut).toEqual({ command: 'unread' })
    expect(readShortcut(press('q'), false).shortcut).toBeNull()
  })
  test('g jumps with the next key, and only with that one', () => {
    const first = readShortcut(press('g'), false)
    expect(first).toEqual({ shortcut: null, pending: true })
    expect(readShortcut(press('t'), first.pending)).toEqual({ shortcut: { go: 'sent' }, pending: false })
    expect(readShortcut(press('e'), first.pending)).toEqual({ shortcut: null, pending: false })
  })
  test('leaves the browser’s own combinations alone', () => {
    expect(readShortcut(press('c', { ctrlKey: true }), false).shortcut).toBeNull()
    expect(readShortcut(press('r', { metaKey: true }), false).shortcut).toBeNull()
  })
})
