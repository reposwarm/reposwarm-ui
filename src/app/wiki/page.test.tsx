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
