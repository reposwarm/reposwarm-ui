import { expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import WikiBrowsePage from './page'

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

it.each([
  ['a date', '2026-12-17T10:00:00', 'Updated Dec 17, 2026, 10:00 AM'],
  ['no date', '', 'Updated —'],
  ['null', null, 'Updated —'],
  ['a date that cannot be read', 'not-a-date', 'Updated —'],
])('Wiki list: %s', async (_case, lastUpdated, text) => {
  mockFetch.mockImplementation(async () => new Response(JSON.stringify({
    data: { repos: [{ name: 'my-repo', sectionCount: 1, lastUpdated, highlights: [] }] },
  })))
  render(<WikiBrowsePage />)
  expect((await screen.findByText(/^Updated/)).textContent).toBe(text)
})

it('Wiki list: a request that fails does not read as "no documentation"', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mockFetch.mockImplementation(async () => new Response(JSON.stringify({ error: 'Service unavailable' }), { status: 503 }))
  render(<WikiBrowsePage />)
  expect(await screen.findByText('Could not load the documentation')).toBeTruthy()
  expect(screen.queryByText('No documentation yet')).toBeNull()
  expect(screen.queryByText(/0 repositories/)).toBeNull()
})

it('Wiki list: an empty answer still says that there is no documentation', async () => {
  mockFetch.mockImplementation(async () => new Response(JSON.stringify({ data: { repos: [] } })))
  render(<WikiBrowsePage />)
  expect(await screen.findByText('No documentation yet')).toBeTruthy()
})
