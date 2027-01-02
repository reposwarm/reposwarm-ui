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

describe('Dashboard: a request that fails', () => {
  it('says so, in place of zeros and "no activity"', async () => {
    mockFetch.mockImplementation(async () => json({ error: 'Service unavailable' }, 503))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <DashboardPage />
      </QueryClientProvider>
    )
    for (const title of ['Total Repositories', 'Active Runs', 'Completed Today', 'Failed Today']) {
      const card = screen.getByText(title).parentElement!
      expect(await within(card).findByText('Could not load')).toBeInTheDocument()
      expect(card.textContent).not.toContain('0')
    }
    expect(screen.getByText('Could not load the recent runs')).toBeInTheDocument()
    expect(screen.queryByText('No recent workflow activity')).toBeNull()
  })

  it('shows no zeros while the first answer is still open', () => {
    mockFetch.mockImplementation(() => new Promise(() => {}))
    render(
      <QueryClientProvider client={new QueryClient()}>
        <DashboardPage />
      </QueryClientProvider>
    )
    expect(screen.getByText('Total Repositories').parentElement!.textContent).not.toContain('0')
    expect(screen.queryByText('No recent workflow activity')).toBeNull()
  })

  it('still shows zeros when there is nothing', async () => {
    mockFetch.mockImplementation(async (url: string) => json({ data: url === '/v1/repos' ? [] : { executions: [] } }))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <DashboardPage />
      </QueryClientProvider>
    )
    expect(await within(screen.getByText('Total Repositories').parentElement!).findByText('0')).toBeInTheDocument()
    expect(await screen.findByText('No recent workflow activity')).toBeInTheDocument()
  })
})
