import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import SettingsPage from './page'

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

// No API answer holds the region or the table name; both are settings of the
// API with a default (reposwarm-api/src/config.ts:3-4).
describe('Settings: Environment card', () => {
  it.each([
    ['AWS Region', 'Set on the API by AWS_REGION (default us-east-1)'],
    ['DynamoDB Table', 'Set on the API by DYNAMODB_TABLE (default reposwarm-cache)'],
  ])('%s is not shown as a known value', (label, text) => {
    mockFetch.mockImplementation(async () =>
      new Response(JSON.stringify({ data: {} }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    )
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <SettingsPage />
      </QueryClientProvider>
    )
    expect(screen.getByText(label).nextElementSibling!.textContent).toBe(text)
  })
})
