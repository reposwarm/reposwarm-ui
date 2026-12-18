import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import WorkflowsPage from './page'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

// Rows as GET /workflows sends them (reposwarm-api/src/services/temporal.ts:146-161):
// `type` is Temporal's workflow type name; there is no duration field.
const row = (workflowId: string, type: string, closeTime?: string) => ({
  workflowId, runId: `run-${workflowId}`, type, status: closeTime ? 'Completed' : 'Running',
  startTime: '2026-12-17T10:00:00Z', ...(closeTime ? { closeTime } : {}),
  taskQueueName: 'investigate-task-queue', stale: false, startedAgo: '5m ago',
})

const SINGLE = 'investigate-single-my-repo-1797500000'
const DAILY = 'investigate-daily-1797500000000'
const OTHER = 'some-other-workflow'

async function openList() {
  mockFetch.mockImplementation(async (url: string) => {
    if (url.startsWith('/v1/workflows?')) {
      return json({ data: { executions: [
        row(SINGLE, 'InvestigateSingleRepoWorkflow', '2026-12-17T10:05:30Z'),
        row(DAILY, 'InvestigateReposWorkflow'),
        row(OTHER, 'SomeOtherWorkflow', '2026-12-17T11:00:00Z'),
      ] } })
    }
    return json({ error: 'No wiki found for this repo' }, 404)
  })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <WorkflowsPage />
    </QueryClientProvider>
  )
  await screen.findByText(SINGLE)
}

const shown = () => [SINGLE, DAILY, OTHER].filter(id => screen.queryByText(id))
const typeFilter = () => screen.getAllByRole('combobox')[1]
const card = (id: string) => screen.getByText(id).closest('.bg-card') as HTMLElement

describe('Workflows page: Type filter', () => {
  it.each([
    ['Single Repo', [SINGLE]],
    ['Daily', [DAILY]],
    ['All', [SINGLE, DAILY, OTHER]],
  ])('%s shows the runs of that type', async (label, expected) => {
    await openList()
    const option = within(typeFilter()).getByRole('option', { name: label }) as HTMLOptionElement
    fireEvent.change(typeFilter(), { target: { value: option.value } })
    expect(shown()).toEqual(expected)
  })

  it('offers no type the API never sends', async () => {
    await openList()
    expect(screen.queryByRole('option', { name: 'Multi Repo' })).toBeNull()
  })
})

describe('Workflows page: a row', () => {
  it('labels the two known types and shows an unknown type name as it is', async () => {
    await openList()
    expect(card(SINGLE).textContent).toContain('Single Repo')
    expect(card(DAILY).textContent).toContain('Daily')
    expect(card(OTHER).textContent).toContain('SomeOtherWorkflow')
  })

  it('shows how long a closed run took, and nothing for a running one', async () => {
    await openList()
    expect(card(SINGLE).textContent).toContain('5m 30s')
    expect(card(OTHER).textContent).toContain('1h 0m')
    expect(card(DAILY).textContent).not.toMatch(/\d+m \d+s|\d+h \d+m/)
  })
})

describe('Workflows page: pages', () => {
  // GET /workflows sends nextPageToken while there are more runs, and takes it
  // back as pageToken (reposwarm-api/src/routes/workflows.ts:14-18).
  async function openFirstPage() {
    mockFetch.mockImplementation(async (url: string) => {
      if (url.startsWith('/v1/workflows?')) {
        if (url.includes('pageToken=token-3')) {
          return json({ data: { executions: [row('page-three-run', 'SomeOtherWorkflow')] } })
        }
        if (url.includes('pageToken=token-2')) {
          return json({ data: { executions: [row('page-two-run', 'SomeOtherWorkflow')], nextPageToken: 'token-3' } })
        }
        return json({ data: { executions: [row('page-one-run', 'SomeOtherWorkflow')], nextPageToken: 'token-2' } })
      }
      return json({ error: 'No wiki found for this repo' }, 404)
    })
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <WorkflowsPage />
      </QueryClientProvider>
    )
    await screen.findByText('page-one-run')
  }

  it('calls the button by what it does: it shows the next page, it does not add rows', async () => {
    await openFirstPage()
    expect(screen.getByRole('button', { name: 'Next page' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Load More' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'First page' })).toBeNull()
  })

  it('leads back from the next page to the first one', async () => {
    await openFirstPage()
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    await screen.findByText('page-two-run')
    expect(screen.queryByText('page-one-run')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'First page' }))
    await screen.findByText('page-one-run')
    expect(screen.queryByText('page-two-run')).toBeNull()
  })

  it('shows both buttons on a middle page, and only First page on the last one', async () => {
    await openFirstPage()
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    await screen.findByText('page-two-run')
    expect(screen.getByRole('button', { name: 'First page' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    await screen.findByText('page-three-run')
    expect(screen.getByRole('button', { name: 'First page' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next page' })).toBeNull()
  })
})
