import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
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
