import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import toast from 'react-hot-toast'
import ConnectPage from './page'

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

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

const TOKEN = 'f'.repeat(64)

// Opens the page with one saved token; a write gets the given answer.
async function openWithToken(body: unknown, status = 200) {
  mockFetch.mockImplementation(async (_url: string, init?: RequestInit) => init?.method
    ? new Response(JSON.stringify(body), { status })
    : new Response(JSON.stringify({ data: { tokens: [{ id: 't1', prefix: 'abcd1234', label: 'Laptop', createdAt: '2026-12-17T10:00:00Z', createdBy: 'x' }] } })))
  render(<ConnectPage />)
  await screen.findByText('Laptop')
}

describe('Connect page: a new token', () => {
  it('is shown with a readable warning', async () => {
    await openWithToken({ data: { token: TOKEN } }, 201)
    fireEvent.click(screen.getByText('Generate Token'))
    await screen.findByText(TOKEN)
    expect(screen.getByText("Token generated — copy it now, it won't be shown again")).toBeInTheDocument()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('that is refused gives the reason', async () => {
    await openWithToken({ error: 'Token store is not reachable' }, 503)
    fireEvent.click(screen.getByText('Generate Token'))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Failed to generate token: Token store is not reachable'))
    expect(screen.queryByText(/Token generated/)).toBeNull()
  })

  it('a refused revoke gives the reason', async () => {
    await openWithToken({ error: 'Token store is not reachable' }, 503)
    fireEvent.click(screen.getByTitle('Revoke token'))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Failed to revoke token: Token store is not reachable'))
  })

  it('a revoke that works says nothing', async () => {
    await openWithToken({ data: { deleted: true } })
    fireEvent.click(screen.getByTitle('Revoke token'))
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(3))
    expect(toast.error).not.toHaveBeenCalled()
  })
})

describe('Connect page: the copy buttons', () => {
  const writeText = vi.fn()
  const execCommand = vi.fn()
  const checkMark = (button: HTMLElement) => button.querySelector('.lucide-check')
  beforeEach(() => { Object.assign(document, { execCommand }) })
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard')
    Reflect.deleteProperty(document, 'execCommand')
    writeText.mockReset()
    execCommand.mockReset()
  })

  async function openAndCopy() {
    await openWithToken({ data: { token: TOKEN } }, 201)
    fireEvent.click(screen.getByText('Generate Token'))
    const button = within((await screen.findByText(TOKEN)).parentElement!).getByRole('button')
    fireEvent.click(button)
    return button
  }

  it('use the clipboard of the browser where there is one', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const button = await openAndCopy()
    await waitFor(() => expect(checkMark(button)).not.toBeNull())
    expect(writeText).toHaveBeenCalledWith(TOKEN)
    expect(execCommand).not.toHaveBeenCalled()
  })

  // Over plain http on another host the browser gives the page no clipboard.
  it('copy the selected text where there is none', async () => {
    let selected = ''
    execCommand.mockImplementation(() => { selected = getSelection()!.toString(); return true })
    const button = await openAndCopy()
    await waitFor(() => expect(checkMark(button)).not.toBeNull())
    expect(execCommand).toHaveBeenCalledWith('copy')
    expect(selected).toBe(TOKEN)
  })

  it('leave the text selected and say so when the browser refuses both', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: writeText.mockRejectedValue(new Error('denied')) }, configurable: true })
    execCommand.mockReturnValue(false)
    const button = await openAndCopy()
    await waitFor(() => expect(toast).toHaveBeenCalledWith('The text is selected. Copy it with your keyboard.'))
    expect(getSelection()!.toString()).toBe(TOKEN)
    expect(checkMark(button)).toBeNull()
  })

  it('of a block copies that block', async () => {
    let selected = ''
    execCommand.mockImplementation(() => { selected = getSelection()!.toString(); return true })
    await openWithToken({})
    const install = screen.getByText(/^curl -fsSL/)
    fireEvent.click(within(install.closest('div')!).getByTitle('Copy to clipboard'))
    await waitFor(() => expect(selected).toBe(install.textContent))
  })

  it('of the API URL stays inside its box, not over the Refresh button of the page', () => {
    openPage()
    const box = screen.getByText(`${window.location.origin}/v1`).parentElement!
    expect(within(box).getByTitle('Copy to clipboard')).toBeInTheDocument()
    expect(box.className).toMatch(/\brelative\b/)
  })
})
