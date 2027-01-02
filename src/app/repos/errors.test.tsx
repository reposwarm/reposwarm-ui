import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import RepositoriesPage from './page'

vi.mock('react-hot-toast', () => {
  const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() })
  return { default: toast }
})

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

// The API's own 400 texts (reposwarm-api/src/routes/repos.ts:37, 68-69, 89-90).
const NAME_HOLDS_PASSWORD = 'the repo name holds a user or password (user:pw@ in a URL); put it in url only'

async function openPage(repoName: string, writeAnswer: Response) {
  mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
    if (init?.method && init.method !== 'GET') return writeAnswer.clone()
    if (url === '/v1/repos') return json({ data: [{ name: repoName, url: 'https://git.corp/r', enabled: true }] })
    return json({ data: { executions: [] } })
  })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RepositoriesPage />
    </QueryClientProvider>
  )
  await screen.findByRole('heading', { name: repoName })
}

const written = (method: string) => mockFetch.mock.calls.find(c => c[1]?.method === method)?.[0]

describe('Repositories page: a refused write shows the API reason', () => {
  it('add', async () => {
    await openPage('old', json({ error: NAME_HOLDS_PASSWORD }, 400))
    fireEvent.click(screen.getByText('Add Repo'))
    fireEvent.change(screen.getByPlaceholderText('Repository Name'), { target: { value: 'https://u:pw@git.corp/o/r' } })
    fireEvent.change(screen.getByPlaceholderText('Repository URL'), { target: { value: 'https://git.corp/o/r' } })
    fireEvent.click(screen.getByText('Add'))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(`Failed to add repository: ${NAME_HOLDS_PASSWORD}`))
  })

  it('enable / disable', async () => {
    await openPage('old', json({ error: "Repo 'old' not found" }, 404))
    fireEvent.click(screen.getByTitle('Disable'))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to update repository: Repo 'old' not found"))
  })

  it('delete', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await openPage('old', json({ error: 'The workflow service is busy' }, 503))
    fireEvent.click(screen.getByTitle('Delete'))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Failed to delete repository: The workflow service is busy'))
  })
})

describe('Repositories page: a repo name is one encoded path segment', () => {
  // A name may hold '?', '#', a space or '/': unencoded, '?' and '#' cut the
  // URL, so the write hit another repo (reposwarm-api/src/routes/repos.ts:76, 92).
  it.each([
    ['a plain name', 'my-repo', 'my-repo'],
    ['a name holding ? and #', 'docs?v=2#top', 'docs%3Fv%3D2%23top'],
    ['a name holding a space', 'my repo', 'my%20repo'],
    ['a name holding /', 'owner/repo', 'owner%2Frepo'],
  ])('%s', async (_case, name, segment) => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await openPage(name, json({ data: {} }))
    fireEvent.click(screen.getByTitle('Disable'))
    await waitFor(() => expect(written('PATCH')).toBe(`/v1/repos/${segment}`))
    fireEvent.click(screen.getByTitle('Delete'))
    await waitFor(() => expect(written('DELETE')).toBe(`/v1/repos/${segment}`))
  })
})

describe('Repositories page: the list cannot be loaded', () => {
  it('says so, and not that there are no repositories', async () => {
    mockFetch.mockImplementation(async () => json({ error: 'Service unavailable' }, 503))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RepositoriesPage />
      </QueryClientProvider>
    )
    expect(await screen.findByText('Could not load the repositories')).toBeInTheDocument()
    expect(screen.queryByText('No repositories configured')).toBeNull()
    expect(screen.queryByText(/0 total/)).toBeNull()
  })

  it('keeps the list it has when a later request fails', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(['repos'], [{ name: 'my-repo', url: 'https://git.corp/r', enabled: true }], { updatedAt: 1 })
    mockFetch.mockImplementation(async () => json({ error: 'Service unavailable' }, 503))
    render(
      <QueryClientProvider client={client}>
        <RepositoriesPage />
      </QueryClientProvider>
    )
    await waitFor(() => expect(client.getQueryState(['repos'])!.status).toBe('error'))
    expect(screen.getByRole('heading', { name: 'my-repo' })).toBeInTheDocument()
    expect(screen.queryByText('Could not load the repositories')).toBeNull()
  })
})
