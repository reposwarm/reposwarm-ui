import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Header } from './Header'

const pathname = vi.hoisted(() => ({ current: '/' }))
vi.mock('next/navigation', () => ({ usePathname: () => pathname.current }))

// Every page in the menu (Sidebar.tsx navigation) has its own title.
describe('Header title', () => {
  it.each([
    ['/', 'Dashboard'],
    ['/workflows', 'Workflows'],
    ['/workflows/investigate-single-r-1797500000', 'Workflow Detail'],
    ['/repos', 'Repositories'],
    ['/triggers', 'Triggers'],
    ['/wiki', 'Wiki'],
    ['/errors', 'Errors'],
    ['/connect', 'Connect CLI'],
    ['/settings', 'Settings'],
  ])('%s shows %s', (path, title) => {
    pathname.current = path
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Header />
      </QueryClientProvider>
    )
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
  })
})
