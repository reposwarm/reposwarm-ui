import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import RepositoriesPage from './page'

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('Repositories page: add form', () => {
  it.each([
    'https://gitlab.com/o/r',
    'https://git.corp.example/o/r.git',
    'git@github.com:o/r.git',
  ])('sends no source for %s, so the API labels it by host', async (url) => {
    mockFetch.mockImplementation(async (u: string, init?: RequestInit) => {
      if (u === '/v1/repos' && init?.method === 'POST') return json({ data: {} }, 201)
      if (u === '/v1/repos') return json({ data: [{ name: 'old', url: 'https://git.corp/old', source: { odd: true }, enabled: true }] })
      return json({ data: { executions: [] } })
    })
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RepositoriesPage />
      </QueryClientProvider>
    )
    await screen.findByText('old')
    fireEvent.click(screen.getByText('Add Repo'))
    expect(screen.queryByRole('combobox')).toBeNull() // no source picker
    expect(screen.getByText("The source label is set from the URL's host.")).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText('Repository Name'), { target: { value: 'new' } })
    fireEvent.change(screen.getByPlaceholderText('Repository URL'), { target: { value: url } })
    fireEvent.click(screen.getByText('Add'))
    await waitFor(() => expect(mockFetch).toHaveBeenCalledWith('/v1/repos', expect.objectContaining({ method: 'POST' })))
    const body = JSON.parse(mockFetch.mock.calls.find(c => c[1]?.method === 'POST')![1].body)
    expect(body).toEqual({ name: 'new', url, enabled: true })
  })
})

describe('Repositories page: which repo shows as investigating', () => {
  // Ids as the API and the worker make them (reposwarm-api/src/routes/investigate.ts:89-90, 543).
  async function investigating(repoNames: string[], runningId: string) {
    mockFetch.mockImplementation(async (u: string) => {
      if (u === '/v1/repos') return json({ data: repoNames.map(name => ({ name, url: `https://git.corp/${name}`, enabled: true })) })
      return json({ data: { executions: [{
        workflowId: runningId, runId: 'run-1', type: 'InvestigateSingleRepoWorkflow', status: 'Running',
        startTime: '2026-12-17T10:00:00Z', taskQueueName: 'q', stale: false, startedAgo: '1m ago',
      }] } })
    })
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RepositoriesPage />
      </QueryClientProvider>
    )
    await screen.findByRole('heading', { name: repoNames[0] })
    await screen.findByText(/1 investigating/)
    return repoNames.filter(name => {
      const card = screen.getByRole('heading', { name }).closest('.bg-card') as HTMLElement
      return card.textContent!.includes('Investigating...')
    })
  }

  it.each([
    ['a run of reposwarm-api is not a run of api', ['api', 'reposwarm-api'], 'investigate-single-reposwarm-api-1797500000', ['reposwarm-api']],
    ['a run of app is not a run of app-2', ['app', 'app-2'], 'investigate-single-app-2-1797500000', ['app-2']],
    ['a name holding / (the id has _)', ['owner/repo', 'repo'], 'investigate-single-owner_repo-1797500000', ['owner/repo']],
    ["the worker's daily child", ['api', 'web'], 'investigate-single-repo-api', ['api']],
    ["the worker client's run", ['api', 'web'], 'investigate-single-repo-api-0a1b2c3d', ['api']],
    ['a run of a repo named repo-api', ['api', 'repo-api'], 'investigate-single-repo-api-1797500000', ['repo-api']],
  ])('%s', async (_case, repoNames, runningId, expected) => {
    expect(await investigating(repoNames, runningId)).toEqual(expected)
  })
})

describe('Repositories page: the header counts repos being investigated', () => {
  const running = (workflowId: string, type: string) => ({
    workflowId, runId: `run-${workflowId}`, type, status: 'Running',
    startTime: '2026-12-19T10:00:00Z', taskQueueName: 'q', stale: false, startedAgo: '5m ago',
  })
  // The worker's daily loop stays Running through its 24 h sleep between cycles.
  const dailyLoop = running('investigate-daily-1797600040000', 'InvestigateReposWorkflow')

  async function renderWith(executions: unknown[]) {
    mockFetch.mockImplementation(async (u: string) => {
      if (u === '/v1/repos') return json({ data: ['api', 'web'].map(name => ({ name, url: `https://git.corp/${name}`, enabled: true })) })
      return json({ data: { executions } })
    })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <RepositoriesPage />
      </QueryClientProvider>
    )
    await screen.findByRole('heading', { name: 'api' })
    await waitFor(() => expect(client.isFetching()).toBe(0)) // the workflow list is in too
  }

  it('says nothing about investigating while only the daily loop is open', async () => {
    await renderWith([dailyLoop])
    expect(screen.queryByText('Investigating...')).toBeNull()
    expect(screen.queryByText(/investigating/)).toBeNull()
  })

  it('says 1 investigating for the daily loop plus one run of a listed repo', async () => {
    await renderWith([dailyLoop, running('investigate-single-api-1797600001', 'InvestigateSingleRepoWorkflow')])
    expect(screen.getAllByText('Investigating...')).toHaveLength(1)
    expect(screen.getByText(/\d+ investigating/)).toHaveTextContent('· 1 investigating')
  })

  it('counts over the whole list, like total and enabled, while a search hides the card', async () => {
    await renderWith([running('investigate-single-api-1797600001', 'InvestigateSingleRepoWorkflow')])
    fireEvent.change(screen.getByPlaceholderText('Search repositories...'), { target: { value: 'web' } })
    expect(screen.queryByRole('heading', { name: 'api' })).toBeNull()
    expect(screen.queryByText('Investigating...')).toBeNull()
    expect(screen.getByText(/2 total · 2 enabled/)).toHaveTextContent('· 1 investigating')
  })
})
