import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ActivityGantt } from './ActivityGantt'
import type { WorkflowEvent } from '@/lib/types'

const NOW = Date.parse('2026-12-25T10:00:00Z')
const secondsAgo = (s: number) => new Date(NOW - s * 1000).toISOString()

let lastId = 0
const event = (eventType: string, age: number, details: object = {}): WorkflowEvent =>
  ({ eventId: String(++lastId), eventTime: secondsAgo(age), eventType: `EVENT_TYPE_${eventType}`, details })

// One activity; without `to` it is still open.
function activity(name: string, from: number, to?: number): WorkflowEvent[] {
  const scheduled = event('ACTIVITY_TASK_SCHEDULED', from, { activityType: { name } })
  const ids = { scheduledEventId: scheduled.eventId }
  return [
    scheduled,
    event('ACTIVITY_TASK_STARTED', from, ids),
    ...(to === undefined ? [] : [event('ACTIVITY_TASK_COMPLETED', to, ids)]),
  ]
}

/** Where the bar of an activity starts and ends, in % of its track. */
function barOf(name: string) {
  const bar = screen.getByText(name).closest('button')!.querySelector<HTMLElement>('[style]')!
  const left = parseFloat(bar.style.left)
  return { left, right: left + parseFloat(bar.style.width) }
}

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW) })
afterEach(() => { vi.useRealTimers() })

describe('ActivityGantt: the bar of an open activity', () => {
  it('ends at the end of the track while the run is running', () => {
    render(<ActivityGantt isOpen events={[...activity('check', 41, 40), ...activity('clone', 40)]} />)
    expect(barOf('Clone').right).toBeCloseTo(100)
    expect(barOf('Clone').left).toBeCloseTo(100 / 41)
    expect(barOf('Check').right).toBeCloseTo(100 / 41)
  })

  it('fills the track when it is the only activity', () => {
    render(<ActivityGantt isOpen events={activity('check', 20)} />)
    expect(barOf('Check')).toEqual({ left: 0, right: 100 })
  })

  it('ends with the run when the run is over: the time since then is not run time', () => {
    const terminated = event('WORKFLOW_EXECUTION_TERMINATED', 86_400)
    render(<ActivityGantt events={[...activity('check', 86_500, 86_450), ...activity('clone', 86_450), terminated]} />)
    expect(barOf('Check').right).toBeCloseTo(50)
    expect(barOf('Clone').left).toBeCloseTo(50)
    expect(barOf('Clone').right).toBeCloseTo(100)
  })

  it('ends when the run stopped, also when the last event is older or has no readable time', () => {
    const cut = { ...event('WORKFLOW_EXECUTION_TERMINATED', 0), eventTime: '[truncated]' }
    render(<ActivityGantt closeTime={secondsAgo(100)} events={[...activity('check', 300, 200), ...activity('clone', 200), cut]} />)
    expect(barOf('Check').right).toBeCloseTo(50)
    expect(barOf('Clone').left).toBeCloseTo(50)
    expect(barOf('Clone').right).toBeCloseTo(100)
  })

  it("stays inside the track when the reader's clock is behind the server's", () => {
    render(<ActivityGantt isOpen events={[...activity('check', -50, -59), ...activity('clone', -60)]} />)
    expect(barOf('Clone').right).toBeLessThanOrEqual(100)
  })
})

it('ActivityGantt: an activity whose start is stamped before its schedule stays inside the track', () => {
  const [scheduled] = activity('clone', 60)
  const started = event('ACTIVITY_TASK_STARTED', 100, { scheduledEventId: scheduled.eventId })
  render(<ActivityGantt isOpen events={[scheduled, started]} />)
  expect(barOf('Clone')).toEqual({ left: 0, right: 100 })
})

it('ActivityGantt: a very short last activity stays inside the track', () => {
  render(<ActivityGantt events={[...activity('analyze', 1000, 1), ...activity('cleanup', 1, 0)]} />)
  expect(barOf('Cleanup').right).toBeLessThanOrEqual(100)
})
