import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import DashboardPage from './page'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('Dashboard: the run counts', () => {
  async function open(nextPageToken?: string) {
    mockFetch.mockImplementation(async (url: string) => {
      if (url === '/v1/repos') return json({ data: [] })
      if (!url.startsWith('/v1/workflows?')) return json({ error: 'not found' }, 404)
      return json({ data: { nextPageToken, executions: Array.from({ length: 100 }, (_, i) => ({
        workflowId: `run-${i}`, runId: `${i}`, type: 'InvestigateSingleRepoWorkflow', status: 'Completed', startTime: new Date().toISOString(),
      })) } })
    })
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <DashboardPage />
      </QueryClientProvider>
    )
    await within(screen.getByText('Completed Today').parentElement!).findByText('100')
  }

  it('say which runs they cover when there are more', async () => {
    await open('token-2')
    expect(screen.getByText('The run counts cover only the newest 100 runs.')).toBeInTheDocument()
  })

  it('say nothing when every run is counted', async () => {
    await open()
    expect(screen.queryByText(/newest 100 runs/)).toBeNull()
  })
})
