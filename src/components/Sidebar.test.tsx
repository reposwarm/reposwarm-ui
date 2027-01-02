import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Sidebar } from './Sidebar'
import { version } from '../../package.json'

vi.mock('next/navigation', () => ({ usePathname: () => '/' }))

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

describe('Sidebar footer', () => {
  it('shows the version from package.json', () => {
    mockFetch.mockImplementation(async () =>
      new Response(JSON.stringify({ data: { executions: [] } }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Sidebar />
      </QueryClientProvider>
    )
    expect(screen.getAllByText(`v${version}`).length).toBeGreaterThan(0)
    expect(screen.queryByText('v2.0.0')).toBeNull()
  })
})

describe('Sidebar menu', () => {
  it('counts failed, terminated and timed-out runs as errors', async () => {
    const statuses = ['Running', 'Completed', 'Failed', 'Terminated', 'Timed_out', 'Canceled']
    mockFetch.mockImplementation(async () =>
      new Response(JSON.stringify({ data: { executions: statuses.map((status) => ({ status })) } }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Sidebar />
      </QueryClientProvider>
    )
    expect((await screen.findAllByText('Errors (3)')).length).toBeGreaterThan(0)
  })
})

describe('Sidebar menu: when there are more runs than the newest 100', () => {
  it.each([
    ['no failed run among them', { executions: [{ status: 'Completed' }], nextPageToken: 'token-2' }, 'Covers only the newest 1 runs.'],
    ['an answer with no list', { nextPageToken: 'token-2' }, 'Covers only the newest 0 runs.'],
  ])('the tooltip is there without a count too: %s', async (_case, data, title) => {
    mockFetch.mockImplementation(async () => new Response(JSON.stringify({ data })))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Sidebar />
      </QueryClientProvider>
    )
    await waitFor(() => expect(screen.getAllByText('Errors')[0].title).toBe(title))
  })

  it('marks both counts as "at least", and says why', async () => {
    mockFetch.mockImplementation(async () =>
      new Response(JSON.stringify({ data: { executions: [{ status: 'Running' }, { status: 'Failed' }, { status: 'Failed' }], nextPageToken: 'token-2' } })))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Sidebar />
      </QueryClientProvider>
    )
    for (const name of ['Errors (2+)', 'Workflows (1+)']) {
      for (const link of await screen.findAllByText(name)) expect(link.title).toBe('Covers only the newest 3 runs.')
    }
    expect(screen.getAllByText('Wiki')[0].title).toBe('')
  })
})
