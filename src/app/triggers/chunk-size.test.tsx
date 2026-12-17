import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import TriggersPage from './page'

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

// chunk_size is how many repos the batch run does in parallel: 1-20, and only
// the batch run uses it (reposwarm-api/src/routes/investigate.ts:686, 709, 751-755).
async function openOptions() {
  mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url === '/v1/repos') return json({ data: [{ name: 'repo-a', source: 'GitHub', enabled: true }] })
    if (url.startsWith('/v1/investigate/') && init?.method === 'POST') return json({ data: { workflowId: 'w1', status: 'started' } }, 202)
    return json({ error: 'not found' }, 404)
  })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TriggersPage />
    </QueryClientProvider>
  )
  fireEvent.click(screen.getByText('Show Options'))
  await screen.findByText('repo-a')
  return screen.getByRole('spinbutton') as HTMLInputElement
}

async function sentBody(url: string) {
  await waitFor(() => expect(mockFetch).toHaveBeenCalledWith(url, expect.objectContaining({ method: 'POST' })))
  return JSON.parse(mockFetch.mock.calls.find(c => c[0] === url)![1].body)
}

describe('Triggers page: Chunk Size', () => {
  it('allows 1 to 20, the range the API takes', async () => {
    const field = await openOptions()
    expect([field.min, field.max]).toEqual(['1', '20'])
  })

  it('says which run uses it', async () => {
    await openOptions()
    expect(screen.getByText('Used by the daily run only: how many repos it investigates at a time.')).toBeInTheDocument()
  })

  it('is not sent with a single-repo run', async () => {
    await openOptions()
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'repo-a' } })
    fireEvent.click(screen.getByText('Investigate Repository'))
    expect(await sentBody('/v1/investigate/single')).toEqual({ repoName: 'repo-a' })
  })

  it('is not sent with a run of picked repos', async () => {
    await openOptions()
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByText('Investigate 1 Repository(s)'))
    expect(await sentBody('/v1/investigate/daily')).toEqual({ repos: ['repo-a'] })
  })

  it.each([
    ['the default', undefined, 10],
    ['a typed value', '5', 5],
  ])('is sent with the daily run: %s', async (_case, typed, sent) => {
    const field = await openOptions()
    if (typed) fireEvent.change(field, { target: { value: typed } })
    fireEvent.click(screen.getByText('Run All Repositories'))
    fireEvent.click(screen.getByText('Run Investigation'))
    expect(await sentBody('/v1/investigate/daily')).toEqual({ chunkSize: sent })
  })
})
