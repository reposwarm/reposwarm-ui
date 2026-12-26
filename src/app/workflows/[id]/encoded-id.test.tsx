import { describe, expect, it, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import WorkflowDetailPage from './page'

// Next hands the [id] segment over still percent-encoded.
const params = { id: '' }
vi.mock('next/navigation', () => ({
  useParams: () => params,
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

describe('Workflow detail: the id in API paths', () => {
  it.each([
    ['a plain id', 'investigate-single-my-repo-1797500000'],
    ['an id holding a space', 'investigate-single-repo-my%20repo'],
    ['an id holding ? and #', 'investigate-single-repo-docs%3Fv%3D2%23top'],
  ])('is encoded once, not twice: %s', async (_case, segment) => {
    params.id = segment
    mockFetch.mockImplementation(async () =>
      new Response(JSON.stringify({ error: 'Workflow not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } })
    )
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <WorkflowDetailPage />
      </QueryClientProvider>
    )
    const asked = () => [...new Set(mockFetch.mock.calls.map(c => c[0] as string))].filter(url => url.startsWith('/v1/workflows/')).sort()
    await waitFor(() => expect(asked()).toEqual([
      `/v1/workflows/${segment}`,
      `/v1/workflows/${segment}/history`,
    ]))
  })
})
