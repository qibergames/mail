import { describe, expect, test } from 'bun:test'
import { formatListDate, schedulePresets, snoozePresets, toLocalInput } from './mail-dates'

const local = (text: string) => new Date(text)

describe('formatListDate', () => {
  const now = local('2026-09-16T15:00:00')
  test('shows the time today, the day this year and the full date before that', () => {
    expect(formatListDate(local('2026-09-16T09:05:00').toISOString(), 'en-GB', now)).toBe('09:05')
    expect(formatListDate(local('2026-03-02T09:05:00').toISOString(), 'en-GB', now)).toBe('2 Mar')
    expect(formatListDate(local('2025-12-31T09:05:00').toISOString(), 'en-GB', now)).toBe('31/12/2025')
    expect(formatListDate('nonsense', 'en-GB', now)).toBe('')
  })
})

describe('snoozePresets', () => {
  const choices = (text: string) => Object.fromEntries(snoozePresets(local(text)).map((preset) => [preset.id, toLocalInput(preset.at)]))
  test('offers every choice early in the week', () => {
    // 2026-09-14 is a Monday.
    expect(choices('2026-09-14T10:00:00')).toEqual({ today: '2026-09-14T18:00', tomorrow: '2026-09-15T08:00', week: '2026-09-16T08:00', weekend: '2026-09-19T08:00', nextWeek: '2026-09-21T08:00' })
  })
  test('drops what has passed or would repeat tomorrow', () => {
    expect(choices('2026-09-18T19:00:00')).toEqual({ tomorrow: '2026-09-19T08:00', nextWeek: '2026-09-21T08:00' })
    expect(choices('2026-09-20T19:00:00')).toEqual({ tomorrow: '2026-09-21T08:00' })
  })
})

test('schedulePresets offers Monday only when tomorrow is not Monday already', () => {
  expect(schedulePresets(local('2026-09-18T19:00:00')).map((preset) => toLocalInput(preset.at))).toEqual(['2026-09-19T08:00', '2026-09-19T13:00', '2026-09-21T08:00'])
  expect(schedulePresets(local('2026-09-20T19:00:00'))).toHaveLength(2)
})
