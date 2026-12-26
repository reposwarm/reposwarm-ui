import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import WorkflowDetailPage from './page'

const WORKFLOW_ID = 'investigate-daily-1797500000000'
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: WORKFLOW_ID }),
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

const event = (eventId: string, name: string, eventTime: unknown, details: object) =>
  ({ eventId, eventTime, eventType: `EVENT_TYPE_ACTIVITY_TASK_${name}`, details })

// Two activities; the end of the second one has the time under test.
async function openDetail(badTime: unknown, run: object = {}, more: object[] = []) {
  mockFetch.mockImplementation(async (url: string) => {
    if (url.endsWith('/history')) return json({ data: { events: [
      event('1', 'SCHEDULED', '2026-12-17T10:00:00Z', { activityType: { name: 'clone_repo' } }),
      event('2', 'STARTED', '2026-12-17T10:00:00Z', { scheduledEventId: '1' }),
      event('3', 'COMPLETED', '2026-12-17T10:00:05Z', { scheduledEventId: '1' }),
      event('4', 'SCHEDULED', '2026-12-17T10:00:05Z', { activityType: { name: 'save_wiki' } }),
      event('5', 'STARTED', '2026-12-17T10:00:06Z', { scheduledEventId: '4' }),
      event('6', 'COMPLETED', badTime, { scheduledEventId: '4' }),
      ...more,
    ] } })
    return json({ data: {
      workflowId: WORKFLOW_ID, runId: 'run-1', type: 'InvestigateReposWorkflow', status: 'Running', startTime: '2026-12-17T10:00:00Z',
      taskQueueName: 'investigate-task-queue', stale: false, startedAgo: '5m ago', ...run,
    } })
  })
  const { container } = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <WorkflowDetailPage />
    </QueryClientProvider>
  )
  await screen.findByText('Task Queue')
  return container
}

const BAD_TIMES = [['cut by the API', '[truncated]'], ['missing', undefined], ['null', null], ['empty', '']]

describe('Workflow detail: an event whose time cannot be read', () => {
  it.each(BAD_TIMES)('%s: the page loads and shows the event without a time', async (_case, time) => {
    const page = await openDetail(time)
    const title = screen.getAllByRole('heading', { level: 4 }).at(-1)!
    expect(title.textContent).toBe('Activity Task Completed')
    expect(title.nextElementSibling!.textContent).toBe('')
    // The activity: done, no duration, and no bar with a made-up length.
    const row = screen.getByText('Save Wiki').closest('button')!
    expect(row.textContent).toBe('Save Wiki—')
    fireEvent.click(row)
    expect(page.textContent).toContain('#6')
    expect(page.innerHTML).not.toMatch(/NaN|Invalid Date|1970|1969/)
    // The other activity keeps its duration and its bar.
    const other = screen.getByText('Clone Repo').closest('button')!
    expect(other.textContent).toBe('Clone Repo5.0s')
    expect(other.querySelector('[style]')!.getAttribute('style')).toMatch(/left: 0%; width: \d/)
  })

  it.each(BAD_TIMES)('%s as the start of the run: shown as a dash', async (_case, time) => {
    await openDetail('2026-12-17T10:00:09Z', { startTime: time })
    expect(screen.getByText('Start Time').nextElementSibling!.textContent).toBe('—')
  })

  it('"Show errors only" lists the right events when several share the id [truncated]', async () => {
    const cut = (name: string) => event('[truncated]', name, '[truncated]', {})
    await openDetail('[truncated]', {}, [cut('STARTED'), cut('FAILED'), cut('STARTED'), cut('STARTED')])
    const rows = () => screen.getAllByRole('heading', { level: 4 }).length
    const filter = screen.getByRole('button', { name: /Show errors only/ })
    expect(rows()).toBe(10)
    fireEvent.click(filter)
    expect(rows()).toBe(1)
    fireEvent.click(filter)
    expect(rows()).toBe(10)
  })
})
