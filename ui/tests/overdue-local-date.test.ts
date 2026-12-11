import { afterEach, describe, expect, it, vi } from 'vitest'
import { isOverdue, todayIso } from '../src/api'
import type { Status, Task } from '../src/api'

const statuses = [{ id: 1, is_done: false }] as unknown as Status[]
const taskDue = (due_at: string) => ({ status_id: 1, due_at }) as unknown as Task

describe('overdue uses the local calendar date', () => {
  afterEach(() => vi.useRealTimers())

  it('treats a task due yesterday as overdue just after local midnight', () => {
    // 00:30 local on 10 Oct 2026; in UTC+ zones the UTC date is still 9 Oct.
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 9, 10, 0, 30))

    expect(todayIso()).toBe('2026-10-10')
    expect(isOverdue(taskDue('2026-10-09'), statuses)).toBe(true)
    expect(isOverdue(taskDue('2026-10-10'), statuses)).toBe(false)
  })

  it('does not mark a task due today overdue late in the local evening', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 9, 10, 23, 30))

    expect(isOverdue(taskDue('2026-10-10'), statuses)).toBe(false)
  })
})
