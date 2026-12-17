import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import ConnectPage from './page'

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

function openPage() {
  mockFetch.mockImplementation(async () =>
    new Response(JSON.stringify({ data: { tokens: [] } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  )
  const { container } = render(<ConnectPage />)
  return container.textContent!
}

describe('Connect page: install lines', () => {
  // The CLI lives at github.com/reposwarm/reposwarm-cli (reposwarm-cli/go.mod:1,
  // reposwarm-cli/README.md:10, 20-22).
  it('installs from the reposwarm org', () => {
    expect(openPage()).toContain('curl -fsSL https://raw.githubusercontent.com/reposwarm/reposwarm-cli/main/install.sh | sh')
  })

  it('builds from source the way the CLI README does', () => {
    expect(openPage()).toContain(
      'git clone https://github.com/reposwarm/reposwarm-cli.git && cd reposwarm-cli && go build -o reposwarm ./cmd/reposwarm'
    )
  })

  it('names the old org nowhere, and has no go install line that cannot work', () => {
    const text = openPage()
    expect(text).not.toContain('loki-bedlam')
    expect(text).not.toContain('go install')
  })
})

describe('Connect page: API Token', () => {
  // Tokens are made on this page (POST /tokens, reposwarm-api/src/routes/tokens.ts:14);
  // the Settings page has none.
  it('says where to get a token', () => {
    openPage()
    expect(screen.getByText('Bearer token for authentication. Generate one below.')).toBeInTheDocument()
  })
})
