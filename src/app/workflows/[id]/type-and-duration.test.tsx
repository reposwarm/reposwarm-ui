import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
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

// GET /workflows/:id as the API sends it (reposwarm-api/src/services/temporal.ts:230-243).
async function openDetail(closeTime?: string) {
  mockFetch.mockImplementation(async (url: string) => {
    if (url.endsWith('/history')) return json({ data: { events: [] } })
    return json({ data: {
      workflowId: WORKFLOW_ID, runId: 'run-1', type: 'InvestigateReposWorkflow',
      status: closeTime ? 'Completed' : 'Running', startTime: '2026-12-17T10:00:00Z',
      ...(closeTime ? { closeTime } : {}),
      taskQueueName: 'investigate-task-queue', stale: false, startedAgo: '5m ago',
    } })
  })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <WorkflowDetailPage />
    </QueryClientProvider>
  )
  await screen.findByText('Task Queue')
}

describe('Workflow detail: type and duration', () => {
  it('labels the type the API sends', async () => {
    await openDetail()
    expect(screen.getByText('Daily workflow')).toBeInTheDocument()
  })

  it('shows the duration of a closed run from its start and close time', async () => {
    await openDetail('2026-12-17T12:30:00Z')
    expect(screen.getByText('Duration').nextElementSibling!.textContent).toBe('2h 30m')
  })

  it('shows no duration while the run is open', async () => {
    await openDetail()
    expect(screen.queryByText('Duration')).toBeNull()
  })
})
