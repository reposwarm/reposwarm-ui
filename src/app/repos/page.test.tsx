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
