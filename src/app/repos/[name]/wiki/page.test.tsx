import { describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Suspense } from 'react'
import WikiPage from './page'

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

// The section list has createdAt per section (reposwarm-api/src/services/dynamodb.ts:313-320);
// a section answer is { repo, section, content } only (reposwarm-api/src/routes/wiki.ts:65-70).
async function openWiki(createdAt: string) {
  mockFetch.mockImplementation(async (url: string) => {
    if (url === '/v1/wiki/my-repo') {
      return json({ data: { repo: 'my-repo', hasDocs: true, sections: [
        { id: 'hl_overview', stepName: 'hl_overview', label: 'Overview', createdAt, hasContent: true },
      ] } })
    }
    if (url === '/v1/wiki/my-repo/hl_overview') {
      return json({ data: { repo: 'my-repo', section: 'hl_overview', content: 'The overview text.' } })
    }
    return json({ error: 'not found' }, 404)
  })
  await act(async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Suspense fallback={null}>
          <WikiPage params={Promise.resolve({ name: 'my-repo' })} />
        </Suspense>
      </QueryClientProvider>
    )
  })
  await screen.findByText('The overview text.')
}

describe('Wiki page: Last updated', () => {
  it('shows when the open section was made, from the section list', async () => {
    await openWiki('2026-12-17T10:00:00')
    expect(screen.getByText('Last updated: Dec 17, 2026, 10:00 AM')).toBeInTheDocument()
  })

  it('shows a dash for a date that cannot be read', async () => {
    await openWiki('not-a-date')
    expect(screen.getByText('Last updated: —')).toBeInTheDocument()
  })

  it('shows no line when the list has no date for the section', async () => {
    await openWiki('')
    expect(screen.queryByText(/Last updated/)).toBeNull()
  })
})

describe('Wiki page: a request that fails', () => {
  async function open(answer: (url: string) => Response) {
    mockFetch.mockImplementation(async (url: string) => answer(url))
    await act(async () => {
      render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <Suspense fallback={null}>
            <WikiPage params={Promise.resolve({ name: 'my-repo' })} />
          </Suspense>
        </QueryClientProvider>
      )
    })
  }

  it.each([401, 500, 503])('does not read as "no documentation": %s', async (status) => {
    await open(() => json({ error: 'no' }, status))
    expect(await screen.findByText('Could not load the documentation')).toBeInTheDocument()
    expect(screen.queryByText('No documentation yet')).toBeNull()
  })

  // The API answers 404 for a repo with no docs (reposwarm-api/src/routes/wiki.ts:36).
  it('a repo with no docs still says so', async () => {
    await open(() => json({ error: 'No wiki found for this repo' }, 404))
    expect(await screen.findByText('No documentation yet')).toBeInTheDocument()
  })

  it('a section that cannot be loaded says so', async () => {
    await open((url) => url === '/v1/wiki/my-repo'
      ? json({ data: { repo: 'my-repo', hasDocs: true, sections: [{ id: 'hl_overview', label: 'Overview', createdAt: '' }] } })
      : json({ error: 'Service unavailable' }, 503))
    expect(await screen.findByText('Could not load this section')).toBeInTheDocument()
  })
})
