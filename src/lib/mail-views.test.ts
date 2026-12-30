import { describe, expect, test } from 'bun:test'
import { mailLocation, parseMailSearch } from './mail-views'

describe('mail addresses', () => {
  test('a path names its view, and a folder is an inbox narrowed to it', () => {
    expect(mailLocation('/sent')).toEqual({ view: 'sent' })
    expect(mailLocation('/folders/fld_1')).toEqual({ view: 'inbox', folderId: 'fld_1' })
    expect(mailLocation('/inbox')).toEqual({ view: 'inbox' })
  })
  test('search values survive the router reading them as numbers', () => {
    expect(parseMailSearch({ q: 2026, message: 'msg_1', mailbox: ' ' })).toEqual({ q: '2026', message: 'msg_1', mailbox: undefined })
  })
})
