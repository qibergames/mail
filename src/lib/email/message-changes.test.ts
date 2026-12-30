import { describe, expect, test } from 'bun:test'
import { homeStatus, messageChangesSchema } from './message-changes'

const outbound = { direction: 'outbound' as const, providerMessageId: null, deliveryError: null }

describe('homeStatus', () => {
  test('received mail goes back to the inbox', () => {
    expect(homeStatus({ ...outbound, direction: 'inbound' }, undefined)).toBe('received')
  })
  test('our own mail gets back the state its sending had reached', () => {
    expect(homeStatus({ ...outbound, providerMessageId: '<a@b>' }, undefined)).toBe('sent')
    expect(homeStatus({ ...outbound, providerMessageId: '<a@b>', deliveryError: '550' }, { status: 'sent', scheduledAt: null })).toBe('failed')
    expect(homeStatus(outbound, { status: 'queued', scheduledAt: new Date() })).toBe('scheduled')
    expect(homeStatus(outbound, { status: 'processing', scheduledAt: null })).toBe('queued')
  })
  test('something never queued is still a draft, not a sent message', () => {
    expect(homeStatus(outbound, undefined)).toBe('draft')
  })
})

test('a client can ask to restore, but not claim that a message was sent', () => {
  expect(messageChangesSchema.safeParse({ status: 'restore' }).success).toBe(true)
  expect(messageChangesSchema.safeParse({ status: 'sent' }).success).toBe(false)
})
