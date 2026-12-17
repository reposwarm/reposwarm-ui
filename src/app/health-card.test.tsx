import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import DashboardPage from './page'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

// GET /health as the API sends it (reposwarm-api/src/routes/health.ts:17-33).
const WORKER = {
  healthy: { connected: true, count: 2, status: 'healthy' },
  stopped: { connected: false, count: 0, status: 'stopped' },
  unread: { connected: false, count: null, status: 'unknown' },
  listedButQuiet: { connected: false, count: null, status: 'unknown', listed: 3 },
}

function health(worker: object, dynamodbConnected = true) {
  const state = dynamodbConnected ? 'healthy' : 'degraded'
  return {
    status: state, version: '1.0.0', api: state,
    temporal: { connected: true, namespace: 'default', taskQueue: 'investigate-task-queue' },
    dynamodb: { connected: dynamodbConnected, startLease: { usable: dynamodbConnected } },
    worker,
  }
}

async function cardLine(title: string, answer: object | 'down') {
  mockFetch.mockImplementation(async (url: string) => {
    if (url === '/v1/health') return answer === 'down' ? json({ error: 'down' }, 502) : json({ data: answer })
    if (url === '/v1/repos') return json({ data: [] })
    if (url.startsWith('/v1/workflows?')) return json({ data: { executions: [] } })
    return json({ error: 'not found' }, 404)
  })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DashboardPage />
    </QueryClientProvider>
  )
  if (answer !== 'down') await screen.findByText('Connected') // the Temporal line: /health has loaded
  return screen.getByText(title).nextElementSibling!.textContent
}

describe('Dashboard health card: Workers', () => {
  it.each([
    ['healthy', WORKER.healthy, 'Healthy, 2 connected'],
    ['stopped', WORKER.stopped, 'Stopped, 0 connected'],
    ['unknown (workers not read)', WORKER.unread, 'Unknown'],
    ['unknown (listed, no recent poll)', WORKER.listedButQuiet, 'Unknown'],
    // An API built before worker.status existed sends connected and count only.
    ['no status word, count 2', { connected: true, count: 2 }, '2 connected'],
    ['no status word, count 0', { connected: false, count: 0 }, '0 connected'],
    ['no status word, count null', { connected: false, count: null }, 'Unknown'],
    // A word this UI does not know must not read as Stopped.
    ['a status word the UI does not know, count 2', { connected: true, count: 2, status: 'degraded' }, '2 connected'],
    ['a status word the UI does not know, count 0', { connected: false, count: 0, status: 'degraded' }, '0 connected'],
    ['a status word the UI does not know, count null', { connected: false, count: null, status: 'degraded' }, 'Unknown'],
  ])('%s', async (_case, worker, text) => {
    expect(await cardLine('Workers', health(worker))).toBe(text)
  })

  it('says Unknown, not 0, when /health cannot be read', async () => {
    expect(await cardLine('Workers', 'down')).toBe('Unknown')
  })
})

describe('Dashboard health card: API Status', () => {
  it('says why it is degraded when DynamoDB is not connected', async () => {
    expect(await cardLine('API Status', health(WORKER.healthy, false))).toBe('degraded (DynamoDB not connected)')
  })

  it('says only healthy when all is well', async () => {
    expect(await cardLine('API Status', health(WORKER.healthy))).toBe('healthy')
  })
})
