import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import WorkflowsPage from './page'

const push = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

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

  it.each([
    [SINGLE, 'my-repo'],
    ['investigate-single-repo-payments', 'payments'],
    ['investigate-single-repo-payments-0a1b2c3d', 'payments'],
  ])('View Wiki of a finished run opens the wiki of its repo: %s', async (id, repo) => {
    mockFetch.mockImplementation(async (url: string) => url.startsWith('/v1/workflows?')
      ? json({ data: { executions: [row(id, 'InvestigateSingleRepoWorkflow', '2026-12-17T10:05:30Z')] } })
      : json({ error: 'No wiki found for this repo' }, 404))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <WorkflowsPage />
      </QueryClientProvider>
    )
    expect((await screen.findByRole('link', { name: 'View Wiki' })).getAttribute('href')).toBe(`/repos/${repo}/wiki`)
  })

  it('shows how long a closed run took, and nothing for a running one', async () => {
    await openList()
    expect(card(SINGLE).textContent).toContain('5m 30s')
    expect(card(OTHER).textContent).toContain('1h 0m')
    expect(card(DAILY).textContent).not.toMatch(/\d+m \d+s|\d+h \d+m/)
  })

  it('Details opens that very run', async () => {
    await openList()
    fireEvent.click(within(card(SINGLE)).getByText('Details'))
    expect(push).toHaveBeenCalledWith(`/workflows/${SINGLE}?run=run-${SINGLE}`)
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

describe('Workflows page: the side bar and card border of a row', () => {
  // One row per status word the API sends (reposwarm-api/src/services/temporal.ts:24-29),
  // and one it does not know.
  async function openRowsOfEveryStatus(statuses: string[]) {
    mockFetch.mockImplementation(async (url: string) => {
      if (url.startsWith('/v1/workflows?')) {
        return json({ data: { executions: statuses.map(status => ({ ...row(`run-${status}`, 'SomeOtherWorkflow'), status })) } })
      }
      return json({ error: 'No wiki found for this repo' }, 404)
    })
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <WorkflowsPage />
      </QueryClientProvider>
    )
    await screen.findByText(`run-${statuses[0]}`)
  }

  // The colour is the badge's (src/components/StatusBadge.tsx).
  const COLOURS: [status: string, bar: string, border: string][] = [
    ['Running', 'bg-yellow-500', 'border-yellow-500/30'],
    ['Completed', 'bg-green-500', 'border-green-500/30'],
    ['Failed', 'bg-red-500', 'border-red-500/30'],
    ['Terminated', 'bg-purple-500', 'border-purple-500/20'],
    ['Canceled', 'bg-purple-500', 'border-purple-500/20'],
    ['Timed_out', 'bg-orange-500', 'border-orange-500/30'],
    ['Continued_as_new', 'bg-blue-500', 'border-blue-500/30'],
    ['Paused', 'bg-gray-400', 'border-border'],
    // A word that is also a property of every object is still an unknown status.
    ['constructor', 'bg-gray-400', 'border-border'],
  ]

  it.each(COLOURS)('%s: bar %s, border %s', async (status, bar, border) => {
    await openRowsOfEveryStatus(COLOURS.map(([s]) => s))
    const rowCard = card(`run-${status}`)
    const sideBar = rowCard.querySelector('.w-1.h-12') as HTMLElement
    const barColours = [...sideBar.classList].filter(c => /^bg-\w+-\d+$/.test(c))
    const borderColours = [...rowCard.classList].filter(c => /^border-(\w+-\d+\/\d+|border)$/.test(c))
    expect(barColours).toEqual([bar])
    expect(borderColours).toEqual([border])
  })

  it('a running row keeps its pulse and its glow', async () => {
    await openRowsOfEveryStatus(['Running'])
    expect(card('run-Running').className).toContain('shadow-sm shadow-yellow-500/5')
    expect(card('run-Running').querySelector('.w-1.h-12')!.className).toContain('animate-pulse')
  })

  it.each(['Running', 'Timed_out'])('a stale run keeps its amber bar and border, whatever its status: %s', async (status) => {
    mockFetch.mockImplementation(async (url: string) => url.startsWith('/v1/workflows?')
      ? json({ data: { executions: [{ ...row('run-stale', 'SomeOtherWorkflow'), status, stale: true }] } })
      : json({ error: 'No wiki found for this repo' }, 404))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <WorkflowsPage />
      </QueryClientProvider>
    )
    await screen.findByText('run-stale')
    // The amber background replaces bg-card, so card() does not find this one.
    const staleCard = screen.getByText('run-stale').closest('.rounded-lg') as HTMLElement
    expect(staleCard.className).toContain('border-amber-500/40')
    expect(staleCard.querySelector('.w-1.h-12')!.className).toContain('bg-amber-500 animate-pulse')
  })
})

describe('Workflows page: a request that fails', () => {
  it('says so, and not that there are no workflows', async () => {
    mockFetch.mockImplementation(async () => json({ error: 'Unauthorized' }, 401))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <WorkflowsPage />
      </QueryClientProvider>
    )
    expect(await screen.findByText('Could not load the workflows')).toBeInTheDocument()
    expect(screen.queryByText('No workflows found')).toBeNull()
  })

  it('on a later page leaves the way back to the first one', async () => {
    mockFetch.mockImplementation(async (url: string) => url.includes('pageToken=')
      ? json({ error: 'Service unavailable' }, 503)
      : json({ data: { executions: [row('page-one-run', 'SomeOtherWorkflow')], nextPageToken: 'token-2' } }))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <WorkflowsPage />
      </QueryClientProvider>
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Next page' }))
    await screen.findByText('Could not load the workflows')
    fireEvent.click(screen.getByRole('button', { name: 'First page' }))
    expect(await screen.findByText('page-one-run')).toBeInTheDocument()
  })
})
