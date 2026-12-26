import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import WorkflowDetailPage from './page'

const WORKFLOW_ID = 'investigate-single-my-repo-1797500000'
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: WORKFLOW_ID }),
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('react-hot-toast', () => {
  const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() })
  return { default: toast }
})

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

async function terminate(answer: Response) {
  mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') return answer
    if (url.endsWith('/history')) return json({ data: { events: [] } })
    if (url.startsWith('/v1/wiki/')) return json({ error: 'No wiki found for this repo' }, 404)
    return json({ data: {
      workflowId: WORKFLOW_ID, runId: 'run-1', type: 'InvestigateSingleRepoWorkflow', status: 'Running',
      startTime: '2026-12-17T10:00:00Z', taskQueueName: 'investigate-task-queue', stale: false, startedAgo: '5m ago',
    } })
  })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <WorkflowDetailPage />
    </QueryClientProvider>
  )
  fireEvent.click(await screen.findByText('Terminate'))
  fireEvent.click(screen.getAllByText('Terminate').at(-1)!) // the modal's confirm button
}

// The API's own texts (reposwarm-api/src/services/temporal.ts:458-460, 472-481).
describe('Workflow detail: a failed terminate shows the API reason', () => {
  it.each([
    ['the run has already closed (409)', 409, 'Workflow run is not running (completed); nothing to terminate'],
    ['Temporal is busy (503)', 503, 'The workflow service (Temporal) is busy (rate limit); the run was not ended. Try again in a few seconds.'],
    ['Temporal did not answer (503)', 503, 'The workflow service (Temporal) did not answer; the run may not have ended. Try again.'],
  ])('%s', async (_case, status, error) => {
    await terminate(json({ error }, status))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(`Failed to terminate workflow: ${error}`))
  })

  it('keeps the success text', async () => {
    await terminate(json({ data: { terminated: true } }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Workflow terminated successfully'))
  })
})
