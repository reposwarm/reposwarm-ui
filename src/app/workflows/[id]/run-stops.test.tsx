import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import WorkflowDetailPage from './page'

const WORKFLOW_ID = 'investigate-daily-1797500000000'
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: WORKFLOW_ID }),
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

const mockFetch = global.fetch as ReturnType<typeof vi.fn>
const SECOND = 1000
const MINUTE = 60 * SECOND
const NOW = Date.parse('2026-12-25T10:00:00Z')
const minutesAgo = (m: number) => new Date(NOW - m * MINUTE).toISOString()

const event = (eventId: string, name: string, eventTime: string, details: object = {}) =>
  ({ eventId, eventTime, eventType: `EVENT_TYPE_${name}`, details })

// 27 minutes in: analyze took 25, clone has been open for 2.
const OPEN_HISTORY = [
  event('1', 'ACTIVITY_TASK_SCHEDULED', minutesAgo(27), { activityType: { name: 'analyze' } }),
  event('2', 'ACTIVITY_TASK_STARTED', minutesAgo(27), { scheduledEventId: '1' }),
  event('3', 'ACTIVITY_TASK_COMPLETED', minutesAgo(2), { scheduledEventId: '1' }),
  event('4', 'ACTIVITY_TASK_SCHEDULED', minutesAgo(2), { activityType: { name: 'clone' } }),
  event('5', 'ACTIVITY_TASK_STARTED', minutesAgo(2), { scheduledEventId: '4' }),
]

// The stand-in API: what it answers now, and how often the history was asked for.
let run: Record<string, unknown>
let events: object[]
let historyFails: boolean
let historyTakes: number
let historyCalls: number
let runFails: boolean

function stopRun(status: string) {
  const closeTime = new Date().toISOString()
  run = { ...run, status, closeTime }
  events = [...events, event('6', `WORKFLOW_EXECUTION_${status.toUpperCase()}`, closeTime)]
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

function clickTerminate() {
  fireEvent.click(screen.getByText('Terminate'))
  fireEvent.click(screen.getAllByText('Terminate').at(-1)!) // the modal's confirm button
}

async function openPage() {
  // The options of src/components/Providers.tsx
  const queries = { staleTime: 5 * SECOND, refetchInterval: 30 * SECOND, retry: false }
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries } })}>
      <WorkflowDetailPage />
    </QueryClientProvider>
  )
  await wait(100)
}

/** Where the bar of an activity starts and ends, in % of its track. */
function barOf(name: string) {
  const bar = screen.getByText(name).closest('button')!.querySelector<HTMLElement>('[style]')!
  const left = parseFloat(bar.style.left)
  return { left, right: left + parseFloat(bar.style.width) }
}

function expectTrueBars() {
  expect(barOf('Analyze').right).toBeCloseTo((100 * 25) / 27, 0)
  expect(barOf('Clone').left).toBeCloseTo((100 * 25) / 27, 0)
  expect(barOf('Clone').right).toBeCloseTo(100)
}

const lastEvent = () => screen.getAllByRole('heading', { level: 4 }).at(-1)!.textContent

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  run = {
    workflowId: WORKFLOW_ID, runId: 'run-1', type: 'InvestigateReposWorkflow', status: 'Running',
    startTime: minutesAgo(27), taskQueueName: 'investigate-task-queue', stale: false, startedAgo: '27m ago',
  }
  events = OPEN_HISTORY
  historyFails = false
  historyTakes = 0
  historyCalls = 0
  runFails = false
  mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      stopRun('Terminated')
      return json({ data: { terminated: true } })
    }
    if (!url.endsWith('/history')) return runFails ? json({ error: 'Temporal is down' }, 503) : json({ data: run })
    historyCalls++
    const answer = historyFails ? json({ error: 'Temporal is busy' }, 503) : json({ data: { events } })
    if (historyTakes) await new Promise((done) => setTimeout(done, historyTakes))
    return answer
  })
})
afterEach(() => { vi.useRealTimers() })

describe('Workflow detail: a run stops while its page is open', () => {
  it('Terminate: the bars keep their size and the last event shows', async () => {
    await openPage()
    expectTrueBars()
    clickTerminate()
    await wait(SECOND)
    expect(historyCalls).toBe(2)
    expect(lastEvent()).toMatch(/Terminated/)
    expectTrueBars()
  })

  it.each(['Completed', 'Failed', 'Timed_out', 'Terminated', 'Canceled'])('it ends by itself (%s): the same', async (status) => {
    await openPage()
    stopRun(status)
    await wait(31 * SECOND)
    expect(lastEvent()).toMatch(new RegExp(status.replace('_', ' '), 'i'))
    expectTrueBars()
  })

  it('the bars keep their size when the last events do not load', async () => {
    await openPage()
    historyFails = true
    stopRun('Failed')
    await wait(31 * SECOND)
    expectTrueBars()
  })

  it('the last events show once the history can be loaded again', async () => {
    await openPage()
    historyFails = true
    stopRun('Failed')
    await wait(2 * MINUTE)
    historyFails = false
    await wait(31 * SECOND)
    expect(lastEvent()).toMatch(/Failed/)
    const calls = historyCalls
    await wait(5 * MINUTE)
    expect(historyCalls).toBe(calls)
  })

  it('the last events show when the run stops during the first load of the history', async () => {
    historyTakes = 40 * SECOND
    await openPage()
    stopRun('Failed')
    await wait(85 * SECOND)
    expect(lastEvent()).toMatch(/Failed/)
  })

  it('a page whose history never loaded stays on screen, and shows it after the stop', async () => {
    historyFails = true
    await openPage()
    historyTakes = 10 * SECOND
    clickTerminate()
    await wait(SECOND)
    expect(screen.queryByText('Loading workflow details...')).toBeNull()
    expect(screen.getByText('Terminated')).toBeTruthy()
    historyFails = false
    await wait(MINUTE)
    expect(lastEvent()).toMatch(/Terminated/)
  })

  it('the next daily run takes over: its events show', async () => {
    await openPage()
    run = { ...run, runId: 'run-2', startTime: minutesAgo(0) }
    events = [event('1', 'WORKFLOW_EXECUTION_STARTED', minutesAgo(0))]
    await wait(31 * SECOND)
    expect(lastEvent()).toMatch(/Workflow Execution Started/i)
    expect(screen.queryByText('Clone')).toBeNull()
  })

  it('a paused run has not stopped: its open bar still reaches to now', async () => {
    await openPage()
    run = { ...run, status: 'Paused' }
    await wait(31 * SECOND)
    expect(screen.getByText('Paused')).toBeTruthy()
    expect(barOf('Clone').left).toBeCloseTo((100 * 25) / 27.5, 0)
    expect(barOf('Clone').right).toBeCloseTo(100)
  })

  it('the history is asked for once more when the run stops, and then no more', async () => {
    await openPage()
    stopRun('Completed')
    await wait(5 * MINUTE)
    expect(historyCalls).toBe(2)
  })
})

describe('Workflow detail: a run goes on while its page is open', () => {
  it('a new event shows by itself', async () => {
    await openPage()
    events = [...events, event('6', 'ACTIVITY_TASK_COMPLETED', minutesAgo(0), { scheduledEventId: '4' })]
    await wait(31 * SECOND)
    expect(lastEvent()).toMatch(/Activity Task Completed/)
  })

  it('the bar of an open activity grows while no event comes', async () => {
    await openPage()
    await wait(27 * MINUTE)
    // 54 minutes in: analyze took 25, clone has been open for 29.
    expect(barOf('Analyze').right).toBeCloseTo((100 * 25) / 54, 0)
    expect(barOf('Clone').left).toBeCloseTo((100 * 25) / 54, 0)
    expect(barOf('Clone').right).toBeCloseTo(100)
  })

  it('the history is asked for as often as the run: every 30 seconds', async () => {
    await openPage()
    expect(historyCalls).toBe(1)
    await wait(5 * MINUTE)
    expect(historyCalls).toBe(11)
  })

  it('a single-repo run, whose progress panel asks every 5 seconds, gets no extra requests', async () => {
    run = { ...run, type: 'InvestigateSingleRepoWorkflow' }
    await openPage()
    await wait(5 * MINUTE)
    expect(historyCalls).toBeLessThanOrEqual(61)
  })

  it('the history of a finished run is asked for once', async () => {
    stopRun('Completed')
    await openPage()
    await wait(5 * MINUTE)
    expect(historyCalls).toBe(1)
  })

  it('a history that cannot be loaded is asked for once per answer about the run', async () => {
    historyFails = true
    await openPage()
    expect(historyCalls).toBe(1)
    await wait(5 * MINUTE)
    expect(historyCalls).toBe(11)
  })

  it.each([MINUTE, 60 * MINUTE])('the clock of the computer is set back by %i ms: no storm of requests, and new events still show', async (back) => {
    historyTakes = 20
    await openPage()
    await wait(20 * SECOND)
    vi.setSystemTime(Date.now() - back)
    await wait(2 * MINUTE)
    expect(historyCalls).toBeLessThanOrEqual(6)
    events = [...events, event('6', 'ACTIVITY_TASK_COMPLETED', minutesAgo(0), { scheduledEventId: '4' })]
    await wait(31 * SECOND)
    expect(lastEvent()).toMatch(/Activity Task Completed/)
  })

  it('the clock is set back while the run no longer answers: no storm of requests', async () => {
    run = { ...run, type: 'InvestigateSingleRepoWorkflow' } // its progress panel asks every 5 seconds
    historyTakes = 20
    await openPage()
    await wait(20 * SECOND)
    runFails = true
    vi.setSystemTime(Date.now() - MINUTE)
    await wait(MINUTE)
    expect(historyCalls).toBeLessThanOrEqual(18)
  })

  it('while the API is down the history is not asked for; once it is back, new events show', async () => {
    await openPage()
    runFails = historyFails = true
    await wait(5 * MINUTE)
    expect(historyCalls).toBe(1)
    runFails = historyFails = false
    events = [...events, event('6', 'ACTIVITY_TASK_COMPLETED', minutesAgo(0), { scheduledEventId: '4' })]
    await wait(31 * SECOND)
    expect(lastEvent()).toMatch(/Activity Task Completed/)
  })
})
