import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import WorkflowDetailPage from './page'

// The daily run starts every repo under one fixed id, so yesterday's and today's run share it.
const WORKFLOW_ID = 'investigate-single-repo-payments'
const query = vi.hoisted(() => ({ text: '' }))
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: WORKFLOW_ID }),
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(query.text),
}))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

const run = (runId: string, status: string) => ({
  workflowId: WORKFLOW_ID, runId, type: 'InvestigateSingleRepoWorkflow', status, startTime: '2026-12-25T10:00:00Z',
  taskQueueName: 'investigate-task-queue', stale: false, startedAgo: '5m ago',
})
const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })

/** The newest run comes first. `readsRunId: false` is an API that always answers with that one. */
let api: { runs: ReturnType<typeof run>[]; readsRunId: boolean }

function openPage(queryText: string) {
  query.text = queryText
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const page = () => <QueryClientProvider client={client}><WorkflowDetailPage /></QueryClientProvider>
  const { rerender } = render(page())
  return Object.assign(client, { rerender: () => rerender(page()) })
}

const requests = () => mockFetch.mock.calls.map(([url]) => url as string).filter((url) => url.startsWith('/v1/workflows/'))
const terminated = () => mockFetch.mock.calls.filter(([, init]) => init?.method === 'POST').map(([, init]) => JSON.parse(init.body).runId)

function clickTerminate() {
  fireEvent.click(screen.getByText('Terminate'))
  fireEvent.click(screen.getAllByText('Terminate').at(-1)!) // the modal's confirm button
}

beforeEach(() => {
  api = { runs: [run('today', 'Running'), run('yesterday', 'Failed')], readsRunId: true }
  mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') return json({ data: { terminated: true } })
    if (!url.startsWith('/v1/workflows/')) return json({ data: {} })
    const asked = new URL(url, 'http://ui').searchParams.get('runId')
    const found = api.runs.find((r) => !api.readsRunId || !asked || r.runId === asked)!
    if (!url.includes('/history')) return json({ data: found })
    return json({ data: { events: [{ eventId: '1', eventTime: found.startTime, eventType: `EventOf ${found.runId}` }] } })
  })
})

describe('Workflow detail: the page of one run', () => {
  it('shows the run the link names, not the newest one', async () => {
    openPage('run=yesterday')
    expect(await screen.findByText('Failed')).toBeTruthy()
    expect(await screen.findByText(/yesterday$/)).toBeTruthy()
    expect(requests().length).toBeGreaterThanOrEqual(2)
    expect(requests().filter((url) => !url.endsWith('?runId=yesterday'))).toEqual([])
  })

  it('shows the newest run when the link names none', async () => {
    openPage('')
    expect(await screen.findByText('Running')).toBeTruthy()
    expect(requests().filter((url) => url.includes('runId'))).toEqual([])
  })

  it('stays on its run when the next one starts, and Terminate ends only its run', async () => {
    const client = openPage('run=today')
    await screen.findByText('Running')
    api.runs.unshift(run('tomorrow', 'Running'))
    await client.invalidateQueries()
    expect(screen.getByText(/today$/)).toBeTruthy()
    clickTerminate()
    await waitFor(() => expect(terminated()).toEqual(['today']))
  })

  it.each([
    ['the next run takes over a page without a run id', '', () => api.runs.unshift(run('tomorrow', 'Running'))],
    ['Back leads to another run of the id', 'run=today', () => { api.runs.unshift(run('tomorrow', 'Running')); query.text = 'run=tomorrow' }],
  ])('an open Terminate box never ends another run: %s', async (_case, link, change) => {
    const client = openPage(link)
    await screen.findByText('Running')
    fireEvent.click(screen.getByText('Terminate'))
    expect(screen.getByText('Terminate Workflow')).toBeTruthy()
    change()
    client.rerender()
    await client.invalidateQueries()
    await screen.findByText(/tomorrow$/)
    expect(screen.queryByText('Terminate Workflow')).toBeNull()
    clickTerminate()
    await waitFor(() => expect(terminated()).toEqual(['tomorrow']))
  })

  it('an API that answers with another run: says so, shows nothing of it, offers no Terminate', async () => {
    api.readsRunId = false
    openPage('run=yesterday')
    expect(await screen.findByText(/another run/)).toBeTruthy()
    expect(screen.queryByText('Running')).toBeNull()
    expect(screen.queryByText('Terminate')).toBeNull()
    expect(screen.getByRole('link', { name: 'Open the newest run' }).getAttribute('href')).toBe(`/workflows/${WORKFLOW_ID}`)
  })
})
