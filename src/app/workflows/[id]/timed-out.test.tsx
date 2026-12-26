import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import WorkflowDetailPage from './page'

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'investigate-single-repo-payments' }),
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const mockFetch = global.fetch as ReturnType<typeof vi.fn>
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })

async function openRun(status: string, eventTypes: string[]) {
  const time = '2026-12-25T10:00:00Z'
  mockFetch.mockImplementation(async (url: string) => {
    if (url.includes('/history')) return json({ data: { events: eventTypes.map((eventType, i) => ({ eventId: `${i + 1}`, eventTime: time, eventType })) } })
    if (!url.startsWith('/v1/workflows/')) return json({ data: {} })
    return json({ data: {
      workflowId: 'investigate-single-repo-payments', runId: 'run-1', type: 'InvestigateSingleRepoWorkflow', status, startTime: time,
      closeTime: time, taskQueueName: 'investigate-task-queue', stale: false, startedAgo: '5m ago',
    } })
  })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <WorkflowDetailPage />
    </QueryClientProvider>
  )
  await screen.findByText('Event History')
}

const titles = () => screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)
const redTitles = () => screen.getAllByRole('heading', { level: 4 }).filter((h) => h.className.includes('text-red-400')).map((h) => h.textContent)

describe('Workflow detail: events that timed out', () => {
  it('are red, are counted as errors, and stay under "Show errors only"', async () => {
    await openRun('Timed_out', [
      'EVENT_TYPE_WORKFLOW_EXECUTION_STARTED', 'EVENT_TYPE_ACTIVITY_TASK_TIMED_OUT', 'EVENT_TYPE_CHILD_WORKFLOW_EXECUTION_TIMED_OUT',
      'EVENT_TYPE_TIMER_FIRED', 'EVENT_TYPE_WORKFLOW_EXECUTION_TIMED_OUT',
    ])
    const timedOut = ['Activity Task Timed Out', 'Child Workflow Execution Timed Out', 'Workflow Execution Timed Out']
    expect(redTitles()).toEqual(timedOut)
    expect(screen.getByText('3 failed or timed-out events in history')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Show errors only/ }))
    expect(titles()).toEqual(timedOut)
  })

  // The worker was restarted, and Temporal gave the task to the next one: the run is fine.
  it.each(['EVENT_TYPE_WORKFLOW_TASK_TIMED_OUT', 'WorkflowTaskTimedOut'])('a workflow task that timed out is no error: %s', async (type) => {
    await openRun('Completed', ['EVENT_TYPE_WORKFLOW_EXECUTION_STARTED', type, 'EVENT_TYPE_WORKFLOW_EXECUTION_COMPLETED'])
    expect(redTitles()).toEqual([])
    expect(screen.queryByText('Workflow Error')).toBeNull()
    expect(screen.queryByText('Show errors only')).toBeNull()
  })
})
