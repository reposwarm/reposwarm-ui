import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import WorkflowDetailPage from './page'

const WORKFLOW_ID = 'investigate-daily-1797500000000'
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: WORKFLOW_ID }),
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

// GET /health names the namespace the API uses (reposwarm-api/src/routes/health.ts:26-30).
async function temporalLink(health: Response) {
  mockFetch.mockImplementation(async (url: string) => {
    if (url === '/v1/health') return health
    if (url.endsWith('/history')) return json({ data: { events: [] } })
    return json({ data: {
      workflowId: WORKFLOW_ID, runId: 'run-1', type: 'InvestigateReposWorkflow', status: 'Completed',
      startTime: '2026-12-17T10:00:00Z', taskQueueName: 'investigate-task-queue', stale: false, startedAgo: '5m ago',
    } })
  })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <WorkflowDetailPage />
    </QueryClientProvider>
  )
  return (await screen.findByText('Temporal UI')).closest('a') as HTMLAnchorElement
}

const healthWith = (namespace: string) =>
  json({ data: { api: 'healthy', temporal: { connected: true, namespace, taskQueue: 'investigate-task-queue' } } })

describe('Workflow detail: Temporal UI link', () => {
  it.each([
    ['the default namespace', 'default', 'default'],
    ['another namespace', 'reposwarm-prod', 'reposwarm-prod'],
    ['a namespace that needs encoding', 'team a/b', 'team%20a%2Fb'],
  ])('opens the run in the namespace the API uses: %s', async (_case, namespace, segment) => {
    const link = await temporalLink(healthWith(namespace))
    await waitFor(() => expect(link.getAttribute('href')).toBe(
      `http://localhost:8233/namespaces/${segment}/workflows/${WORKFLOW_ID}/run-1`
    ))
  })

  it('falls back to default when /health cannot be read', async () => {
    const link = await temporalLink(json({ error: 'down' }, 502))
    expect(link.getAttribute('href')).toContain('/namespaces/default/workflows/')
  })

  it('says the link is for a local Temporal', async () => {
    const link = await temporalLink(healthWith('default'))
    expect(link.title).toBe("Opens Temporal's own UI on this host, port 8233 (a local install)")
  })
})
