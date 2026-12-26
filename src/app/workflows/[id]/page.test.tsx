import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import WorkflowDetailPage from './page'

const params = { id: '' }
vi.mock('next/navigation', () => ({
  useParams: () => params,
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

// The run input as Temporal's HTTP API shows it in the first history event:
// the JSON value itself, or { metadata, data: base64 }.
const plain = (input: unknown) => input
const base64 = (input: unknown) => ({ metadata: { encoding: 'anNvbi9wbGFpbg==' }, data: btoa(JSON.stringify(input)) })

// Answers shaped as the API sends them (reposwarm-api/src/services/temporal.ts:
// getWorkflow, getWorkflowHistory).
function fakeApi(workflowId: string, type: string, payload: unknown) {
  mockFetch.mockImplementation(async (url: string) => {
    if (url === `/v1/workflows/${workflowId}`) {
      return json({ data: {
        workflowId, runId: 'run-1', type, status: 'Running', startTime: '2026-12-17T10:00:00Z',
        taskQueueName: 'investigate-task-queue', stale: false, startedAgo: '5m ago',
      } })
    }
    if (url === `/v1/workflows/${workflowId}/history`) {
      return json({ data: { events: [{
        eventId: '1', eventTime: '2026-12-17T10:00:00Z', eventType: 'EVENT_TYPE_WORKFLOW_EXECUTION_STARTED',
        details: payload === undefined ? {} : { input: { payloads: [payload] } },
      }] } })
    }
    return json({ error: 'No wiki found for this repo' }, 404)
  })
}

async function wikiRequests(workflowId: string, type: string, payload: unknown) {
  params.id = workflowId
  fakeApi(workflowId, type, payload)
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <WorkflowDetailPage />
    </QueryClientProvider>
  )
  await screen.findByText('Task Queue')
  // Give the progress panel time to ask for the wiki.
  await waitFor(() => expect(mockFetch.mock.calls.length).toBeGreaterThanOrEqual(2))
  await new Promise(resolve => setTimeout(resolve, 50))
  return mockFetch.mock.calls.map(c => c[0] as string).filter(url => url.startsWith('/v1/wiki/'))
}

const SINGLE = 'InvestigateSingleRepoWorkflow'

describe('Workflow detail: which wiki the progress panel reads', () => {
  it.each([
    ['a run started by name', 'investigate-single-my-repo-1797500000', plain({ repo_name: 'my-repo' }), 'my-repo'],
    ['a run started by URL', 'investigate-single-github.com_o_r-1797500000', plain({ repo_name: 'github.com~o~r', repo_url: 'https://github.com/o/r' }), 'github.com~o~r'],
    ['a base64 payload', 'investigate-single-github.com_o_r-1797500000', base64({ repo_name: 'github.com~o~r' }), 'github.com~o~r'],
    ['a name holding / (the id has _)', 'investigate-single-owner_repo-1797500000', plain({ repo_name: 'owner/repo' }), 'owner/repo'],
    ['a name ending in digits', 'investigate-single-app-20261217-1797500000', plain({ repo_name: 'app-20261217' }), 'app-20261217'],
    ["the worker's daily child", 'investigate-single-repo-my-repo', plain({ repo_name: 'my-repo' }), 'my-repo'],
    ['a history with no input (falls back to the id)', 'investigate-single-my-repo-1797500000', undefined, 'my-repo'],
  ])('%s', async (_case, workflowId, payload, repo) => {
    const asked = await wikiRequests(workflowId, SINGLE, payload)
    expect([...new Set(asked)]).toEqual([`/v1/wiki/${encodeURIComponent(repo)}`])
  })

  it('a daily batch run reads no wiki', async () => {
    const asked = await wikiRequests('investigate-daily-1797500000000', 'InvestigateReposWorkflow', plain({ force: false }))
    expect(asked).toEqual([])
  })
})
