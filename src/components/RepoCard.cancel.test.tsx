import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import toast from 'react-hot-toast'
import { RepoCard } from './RepoCard'
import { WorkflowExecution } from '@/lib/types'

vi.mock('react-hot-toast', () => {
  const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() })
  return { default: toast }
})

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const RUNNING = {
  workflowId: 'investigate-single-my-repo-1797500000', runId: 'run-1', status: 'Running',
} as WorkflowExecution

async function cancel(answer: Response | Error) {
  mockFetch.mockImplementation(async () => {
    if (answer instanceof Error) throw answer
    return answer
  })
  render(<RepoCard repo={{ name: 'my-repo', url: 'https://git.corp/r', enabled: true }} runningWorkflow={RUNNING} />)
  fireEvent.click(screen.getByText('Cancel'))
  await waitFor(() => expect(mockFetch).toHaveBeenCalled())
}

describe('RepoCard: Cancel', () => {
  // With runId the API ends only that run, and refuses a closed one with 409
  // (reposwarm-api/src/routes/workflows.ts:48-56).
  it('names the run it cancels', async () => {
    await cancel(json({ error: 'x' }, 409))
    const [url, init] = mockFetch.mock.calls[0]
    expect(url).toBe('/v1/workflows/investigate-single-my-repo-1797500000/terminate')
    expect(JSON.parse(init.body)).toEqual({ runId: 'run-1', reason: 'Cancelled from repo card' })
  })

  // The API's own texts (reposwarm-api/src/services/temporal.ts:458-460, 472-481).
  it.each([
    ['the run has already closed (409)', json({ error: 'Workflow run is not running (completed); nothing to terminate' }, 409), 'Workflow run is not running (completed); nothing to terminate'],
    ['Temporal is busy (503)', json({ error: 'The workflow service (Temporal) is busy (rate limit); the run was not ended. Try again in a few seconds.' }, 503), 'The workflow service (Temporal) is busy (rate limit); the run was not ended. Try again in a few seconds.'],
    ['an answer with no JSON body', new Response('Bad Gateway', { status: 502 }), 'API error 502'],
    ['the request itself fails', new Error('Failed to fetch'), 'Failed to fetch'],
  ])('says why it failed: %s', async (_case, answer, reason) => {
    await cancel(answer)
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(`Could not cancel the investigation: ${reason}`))
  })
})
