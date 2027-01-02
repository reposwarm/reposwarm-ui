import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import WorkflowsPage from './page'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const run = (workflowId: string, status: string) => ({
  workflowId, runId: `run-${workflowId}`, type: 'SomeOtherWorkflow', status, startTime: '2026-12-17T10:00:00Z',
  taskQueueName: 'investigate-task-queue', stale: false, startedAgo: '5m ago',
})

describe('Workflows page: a filter looks only at the page shown', () => {
  const status = () => screen.getAllByRole('combobox')[0]
  const NOTE = 'Covers only the runs on this page.'

  async function open(nextPageToken?: string) {
    mockFetch.mockImplementation(async (url: string) => url.startsWith('/v1/workflows?')
      ? json({ data: url.includes('pageToken=')
        ? { executions: [run('old-run', 'Failed')] }
        : { executions: [run('new-run', 'Running'), run('slow-run', 'Timed_out')], nextPageToken } })
      : json({ error: 'No wiki found for this repo' }, 404))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <WorkflowsPage />
      </QueryClientProvider>
    )
    await screen.findByText('new-run')
  }

  it('says so while there are more pages, with and without a match', async () => {
    await open('token-2')
    expect(screen.queryByText(NOTE)).toBeNull()
    fireEvent.change(status(), { target: { value: 'running' } })
    expect(screen.getByText('new-run')).toBeInTheDocument()
    expect(screen.getByText(NOTE)).toBeInTheDocument()
    fireEvent.change(status(), { target: { value: 'failed' } })
    expect(screen.getByText('No workflows found on this page')).toBeInTheDocument()
    expect(screen.queryByText('No workflows found')).toBeNull()
  })

  it('says so on the last page too', async () => {
    await open('token-2')
    fireEvent.change(status(), { target: { value: 'running' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(await screen.findByText('No workflows found on this page')).toBeInTheDocument()
    expect(screen.getByText(NOTE)).toBeInTheDocument()
  })

  it('says none of this when there is one page', async () => {
    await open()
    fireEvent.change(status(), { target: { value: 'failed' } })
    expect(screen.getByText('No workflows found')).toBeInTheDocument()
    expect(screen.queryByText(NOTE)).toBeNull()
  })

  it('can pick the runs that timed out', async () => {
    await open()
    const option = screen.getByRole('option', { name: 'Timed out' }) as HTMLOptionElement
    fireEvent.change(status(), { target: { value: option.value } })
    expect(screen.getByText('slow-run')).toBeInTheDocument()
    expect(screen.queryByText('new-run')).toBeNull()
  })
})
