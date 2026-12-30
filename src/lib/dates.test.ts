import { describe, expect, it } from 'vitest'
import { formatClock, formatLongDate, todayISO } from './dates.ts'

describe('date formatting', () => {
  it('formats the current local calendar day as an ISO date', () => {
    expect(todayISO(new Date(2026, 0, 9, 12))).toBe('2026-01-09')
  })

  it('formats valid dates in UTC and preserves incomplete values', () => {
    expect(formatLongDate('2026-12-30')).toBe('Wed, Dec 30')
    expect(formatLongDate('2026-00-00')).toBe('2026-00-00')
    expect(formatLongDate('not-a-date')).toBe('not-a-date')
  })

  it('rounds up positive seconds and clamps negative timer values', () => {
    expect(formatClock(60.1)).toBe('1:01')
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(-0.2)).toBe('0:00')
  })
})
