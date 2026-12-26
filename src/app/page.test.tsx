import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import DashboardPage from './page'

const push = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('Dashboard: Recent Activity', () => {
  it('labels the type, computes the duration the API does not send, and opens that run', async () => {
    // A row as GET /workflows sends it (reposwarm-api/src/services/temporal.ts:146-161).
    mockFetch.mockImplementation(async (url: string) => {
      if (url.startsWith('/v1/workflows?')) {
        return json({ data: { executions: [{
          workflowId: 'investigate-single-my-repo-1797500000', runId: 'run-1',
          type: 'InvestigateSingleRepoWorkflow', status: 'Completed',
          startTime: '2026-12-17T10:00:00Z', closeTime: '2026-12-17T10:05:30Z',
          taskQueueName: 'investigate-task-queue', stale: false, startedAgo: '1h ago',
        }] } })
      }
      if (url === '/v1/repos') return json({ data: [] })
      return json({ error: 'not found' }, 404)
    })
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <DashboardPage />
      </QueryClientProvider>
    )
    const cell = await screen.findByText('investigate-single-my-repo-1797500000')
    const line = within(cell.closest('tr') as HTMLElement)
    expect(line.getByText('Single Repo')).toBeInTheDocument()
    expect(line.getByText('5m 30s')).toBeInTheDocument()

    fireEvent.click(cell)
    expect(push).toHaveBeenCalledWith('/workflows/investigate-single-my-repo-1797500000?run=run-1')
  })
})

describe('Dashboard: Failed Today', () => {
  it('counts the runs that failed or timed out', async () => {
    const startTime = new Date().toISOString()
    mockFetch.mockImplementation(async (url: string) => {
      if (url === '/v1/repos') return json({ data: [] })
      if (!url.startsWith('/v1/workflows?')) return json({ error: 'not found' }, 404)
      return json({ data: { executions: ['Completed', 'Failed', 'Timed_out', 'Terminated'].map((status) => ({
        workflowId: `run-${status}`, runId: status, type: 'InvestigateSingleRepoWorkflow', status, startTime,
      })) } })
    })
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <DashboardPage />
      </QueryClientProvider>
    )
    await screen.findByText('run-Failed')
    expect((await screen.findByText('Failed Today')).parentElement!.textContent).toContain('2')
  })
})
