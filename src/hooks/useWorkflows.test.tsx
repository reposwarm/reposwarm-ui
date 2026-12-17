import { describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useTerminateWorkflow, useWorkflow, useWorkflowHistory } from './useWorkflows'

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
)

function answerOk() {
  mockFetch.mockImplementation(async () =>
    new Response(JSON.stringify({ data: {} }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  )
}

// The worker's own ids hold the repo name as it is (investigate-single-repo-<name>,
// reposwarm-api/src/routes/investigate.ts:89-90), so an id may hold '?', '#' or a space.
describe('workflow hooks: the id is one encoded path segment', () => {
  it.each([
    ['an API id', 'investigate-single-my-repo-1797500000', 'investigate-single-my-repo-1797500000'],
    ['an id holding ? and #', 'investigate-single-repo-docs?v=2#top', 'investigate-single-repo-docs%3Fv%3D2%23top'],
    ['an id holding a space', 'investigate-single-repo-my repo', 'investigate-single-repo-my%20repo'],
  ])('%s', async (_case, id, segment) => {
    answerOk()
    const one = renderHook(() => useWorkflow(id, 'run 1'), { wrapper })
    await waitFor(() => expect(one.result.current.isSuccess).toBe(true))
    expect(mockFetch.mock.calls[0][0]).toBe(`/v1/workflows/${segment}?runId=run%201`)

    const history = renderHook(() => useWorkflowHistory(id), { wrapper })
    await waitFor(() => expect(history.result.current.isSuccess).toBe(true))
    expect(mockFetch.mock.calls[1][0]).toBe(`/v1/workflows/${segment}/history`)

    const terminate = renderHook(() => useTerminateWorkflow(), { wrapper })
    terminate.result.current.mutate({ workflowId: id })
    await waitFor(() => expect(terminate.result.current.isSuccess).toBe(true))
    expect(mockFetch.mock.calls[2][0]).toBe(`/v1/workflows/${segment}/terminate`)
  })
})
