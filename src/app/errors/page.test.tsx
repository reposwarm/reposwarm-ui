import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import ErrorsPage from './page'

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

// A failed run as GET /workflows?enrichFailed=true lists it
// (reposwarm-api/src/services/temporal.ts: listWorkflows).
const failed = (workflowId: string, type: string) => ({
  workflowId, runId: 'run-1', type, status: 'Failed', startTime: '2026-12-17T10:00:00Z',
  closeTime: '2026-12-17T10:05:00Z', taskQueueName: 'investigate-task-queue', stale: false,
  startedAgo: '5m ago', failure: { message: 'boom' },
})

async function repoLine(workflowId: string, type: string) {
  mockFetch.mockImplementation(async () => json({ data: { executions: [failed(workflowId, type)] } }))
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ErrorsPage />
    </QueryClientProvider>
  )
  await screen.findByText('boom')
  return screen.getByText(/^Repo:/).textContent
}

describe('Errors page: the repo line of a failed run', () => {
  it('names a daily batch run as multi-repo, not by its id', async () => {
    // The API starts the batch as investigate-daily-<ms> (reposwarm-api/src/routes/investigate.ts:802).
    expect(await repoLine('investigate-daily-1797500000000', 'InvestigateReposWorkflow')).toContain('Repo: (multi-repo)')
  })

  it('names a single run by the repo in its id', async () => {
    expect(await repoLine('investigate-single-my-repo-1797500000', 'InvestigateSingleRepoWorkflow')).toContain('Repo: my-repo')
  })

  it("names the daily run's child by its repo, without the id's own repo-", async () => {
    expect(await repoLine('investigate-single-repo-payments', 'InvestigateSingleRepoWorkflow')).toMatch(/^Repo: payments ·/)
  })

  it('shows the whole id of any other workflow', async () => {
    expect(await repoLine('some-other-workflow', 'SomeOtherWorkflow')).toContain('Repo: some-other-workflow')
  })
})

describe('Errors page: the link of a failed run', () => {
  it('opens that run: two runs of one repo share the workflow id', async () => {
    const id = 'investigate-single-repo-payments'
    mockFetch.mockImplementation(async () => json({ data: { executions: ['run-2', 'run-1'].map((runId) => ({ ...failed(id, 'InvestigateSingleRepoWorkflow'), runId })) } }))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ErrorsPage />
      </QueryClientProvider>
    )
    const links = await screen.findAllByRole('link', { name: id })
    expect(links.map((link) => link.getAttribute('href'))).toEqual([`/workflows/${id}?run=run-2`, `/workflows/${id}?run=run-1`])
  })
})

describe('Errors page: which runs it lists', () => {
  async function open(statuses: string[]) {
    mockFetch.mockImplementation(async () => json({ data: { executions: statuses.map((status) => ({
      ...failed(`run-${status}`, 'InvestigateSingleRepoWorkflow'), status, failure: undefined,
    })) } }))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ErrorsPage />
      </QueryClientProvider>
    )
    await screen.findByText(/workflows with debugging info/)
  }

  it('failed, terminated and timed-out runs', async () => {
    await open(['Running', 'Completed', 'Failed', 'Terminated', 'Timed_out', 'Canceled', 'Continued_as_new'])
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(['run-Failed', 'run-Terminated', 'run-Timed_out'])
  })

  it('a timed-out run says that it ran out of time, and the page does not say all is well', async () => {
    await open(['Completed', 'Timed_out'])
    expect(screen.getByText('The run reached its time limit')).toBeTruthy()
    expect(screen.queryByText(/No errors/)).toBeNull()
  })
})

describe('Errors page: when there are more runs than the newest 100', () => {
  // GET /workflows sends nextPageToken while there are more runs.
  async function open(status: string, nextPageToken?: string) {
    mockFetch.mockImplementation(async () => json({ data: {
      executions: Array.from({ length: 100 }, (_, i) => ({ ...failed(`run-${i}`, 'InvestigateSingleRepoWorkflow'), status: i === 0 ? status : 'Completed' })),
      nextPageToken,
    } }))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ErrorsPage />
      </QueryClientProvider>
    )
    await screen.findByText(/workflows with debugging info/)
  }

  it('the list says which runs it covers', async () => {
    await open('Failed', 'token-2')
    expect(screen.getByText('Covers only the newest 100 runs.')).toBeInTheDocument()
  })

  it('an empty list does not say that all is well', async () => {
    await open('Completed', 'token-2')
    expect(screen.getByText('No errors in the newest 100 runs')).toBeInTheDocument()
    expect(screen.queryByText(/all systems go/)).toBeNull()
    expect(screen.queryByText(/There are no failed/)).toBeNull()
  })

  it('says none of this when it has seen every run', async () => {
    await open('Completed')
    expect(screen.getByText('No errors — all systems go!')).toBeInTheDocument()
    expect(screen.queryByText(/newest 100 runs/)).toBeNull()
  })
})
