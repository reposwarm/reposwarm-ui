import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import TriggersPage from './page'

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

// The page sends no sleep_hours with a daily run, so the batch loop repeats at
// the API's default, 24 hours: reposwarm-api src/routes/investigate.ts:708.
describe('Triggers page schedule line', () => {
  it('shows the interval the daily run really repeats at', () => {
    mockFetch.mockImplementation(async () =>
      new Response(JSON.stringify({ data: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <TriggersPage />
      </QueryClientProvider>
    )
    expect(screen.getByText('Current Schedule').nextElementSibling).toHaveTextContent('Every 24 hours')
  })
})
