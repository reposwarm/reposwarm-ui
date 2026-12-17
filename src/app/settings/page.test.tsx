import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import SettingsPage from './page'

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

// The worker part of GET /health (reposwarm-api/src/routes/health.ts:17-20).
async function connectedWorkers(worker: object) {
  mockFetch.mockImplementation(async (url: string) => {
    if (url === '/v1/health') {
      return json({ data: {
        status: 'healthy', api: 'healthy', worker,
        temporal: { connected: true, namespace: 'prod', taskQueue: 'investigate-task-queue' },
      } })
    }
    return json({ data: {} })
  })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SettingsPage />
    </QueryClientProvider>
  )
  await screen.findByText('prod') // /health has loaded
  return screen.getByText('Connected Workers').nextElementSibling!.textContent
}

describe('Settings: Connected Workers', () => {
  it.each([
    ['healthy', { connected: true, count: 2, status: 'healthy' }, 'Healthy, 2 connected'],
    ['stopped', { connected: false, count: 0, status: 'stopped' }, 'Stopped, 0 connected'],
    ['unknown', { connected: false, count: null, status: 'unknown' }, 'Unknown'],
  ])('%s', async (_case, worker, text) => {
    expect(await connectedWorkers(worker)).toBe(text)
  })
})
