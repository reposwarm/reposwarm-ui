import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import TriggersPage from './page'
import { FALLBACK_MODEL_CHOICES, modelChoicesFromBundle } from '@/lib/models'

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

// Retired or never-existing IDs (agreed model table, "Never ship").
const BAD_IDS = [
  'claude-sonnet-4-20250514', 'claude-opus-4-20250514', 'claude-3-7-sonnet-20250219',
  'claude-3-5-sonnet-20241022', 'claude-3-5-sonnet-20240620', 'claude-3-5-haiku-20241022',
  'claude-3-opus-20240229', 'claude-3-sonnet-20240229', 'claude-3-haiku-20240307',
  'claude-haiku-4-5-20241022', 'us.anthropic.claude-opus-4-6', 'us.anthropic.claude-opus-4-6-v1:0',
  'us.anthropic.claude-haiku-4-5',
]
function isBad(id: string) {
  const base = id.replace(/^[a-z-]+\.anthropic\./, '').replace(/-v\d+(:\d+)?$/, '')
  return BAD_IDS.includes(id) || BAD_IDS.includes(base) ||
    /^claude-(3-|2|instant)/.test(base) || /haiku-3-5|20250514/.test(id) || !/^claude-/.test(id)
}

// A small API bundle that differs from the built-in list, so the test can
// tell which one the page shows.
const BUNDLE = {
  providers: {
    anthropic: { models: { sonnet: 'claude-sonnet-5-5', opus: 'claude-opus-5-5' }, defaultModel: 'sonnet' },
    bedrock: { models: { sonnet: 'us.anthropic.claude-sonnet-5-5' }, defaultModel: 'sonnet' },
  },
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function fakeApi(providers: 'ok' | 'fail') {
  mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url === '/v1/repos') return json({ data: [{ name: 'repo-a', source: 'GitHub', enabled: true }] })
    if (url === '/v1/providers') return providers === 'ok' ? json({ data: BUNDLE }) : json({ error: 'down' }, 502)
    if (url.startsWith('/v1/investigate/') && init?.method === 'POST') return json({ data: { workflowId: 'w1' } }, 202)
    return json({ error: 'not found' }, 404)
  })
}

async function openCustom() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TriggersPage />
    </QueryClientProvider>
  )
  fireEvent.click(screen.getByText('Show Options'))
  return screen.getByRole('combobox', { name: 'Model' }) as HTMLSelectElement
}

function optionIds(select: HTMLSelectElement) {
  return within(select).getAllByRole('option').map(o => (o as HTMLOptionElement).value)
}

// Start a run from the page and return the JSON body the browser sent.
async function startRun(kind: 'single' | 'custom', pick?: string) {
  const select = await openCustom()
  await waitFor(() => expect(optionIds(select).length).toBeGreaterThan(2))
  if (pick) fireEvent.change(select, { target: { value: pick } })
  if (kind === 'single') {
    const repoSelect = screen.getAllByRole('combobox').find(s => s !== select) as HTMLSelectElement
    await waitFor(() => expect(optionIds(repoSelect)).toContain('repo-a'))
    fireEvent.change(repoSelect, { target: { value: 'repo-a' } })
    fireEvent.click(screen.getByText('Investigate Repository'))
  } else {
    fireEvent.click(await screen.findByText('repo-a'))
    fireEvent.click(screen.getByText('Investigate 1 Repository(s)'))
  }
  const url = kind === 'single' ? '/v1/investigate/single' : '/v1/investigate/daily'
  await waitFor(() => expect(mockFetch).toHaveBeenCalledWith(url, expect.objectContaining({ method: 'POST' })))
  return JSON.parse(mockFetch.mock.calls.find(c => c[0] === url)![1].body)
}

describe('Triggers page model choices', () => {
  it('lists "Worker default" first, then the /v1/providers models (plain IDs), with Worker default selected', async () => {
    fakeApi('ok')
    const select = await openCustom()
    await waitFor(() => expect(optionIds(select)).toEqual(['', 'claude-sonnet-5-5', 'claude-opus-5-5']))
    expect(select.value).toBe('')
    expect(within(select).getAllByRole('option')[0]).toHaveTextContent('Worker default')
  })

  it('falls back to the built-in list when /v1/providers fails, still with Worker default selected', async () => {
    fakeApi('fail')
    const select = await openCustom()
    await waitFor(() => expect(mockFetch).toHaveBeenCalledWith('/v1/providers', expect.anything()))
    expect(optionIds(select)).toEqual(['', ...FALLBACK_MODEL_CHOICES.options.map(o => o.id)])
    expect(select.value).toBe('')
  })

  for (const api of ['ok', 'fail'] as const) {
    describe(`with /v1/providers ${api === 'ok' ? 'answering' : 'failing'}`, () => {
      it('single-repo run with Worker default sends no model', async () => {
        fakeApi(api)
        const body = await startRun('single')
        expect(body).not.toHaveProperty('model')
        expect(body).toEqual({ repoName: 'repo-a', chunkSize: 10 })
      })

      it('custom run with Worker default sends no model', async () => {
        fakeApi(api)
        const body = await startRun('custom')
        expect(body).not.toHaveProperty('model')
        expect(body).toEqual({ repos: ['repo-a'], chunkSize: 10 })
      })

      it('single-repo run sends the picked model ID', async () => {
        fakeApi(api)
        expect(await startRun('single', 'claude-opus-5-5')).toEqual({ repoName: 'repo-a', model: 'claude-opus-5-5', chunkSize: 10 })
      })

      it('custom run sends the picked model ID', async () => {
        fakeApi(api)
        expect(await startRun('custom', 'claude-opus-5-5')).toEqual({ repos: ['repo-a'], model: 'claude-opus-5-5', chunkSize: 10 })
      })
    })
  }
})

describe('modelChoicesFromBundle', () => {
  it('built-in list equals the agreed model table (sweep-1/model-table.md, anthropic column)', () => {
    expect(FALLBACK_MODEL_CHOICES).toEqual({
      options: [
        { alias: 'sonnet', id: 'claude-sonnet-5-5' },
        { alias: 'opus', id: 'claude-opus-5-5' },
        { alias: 'haiku', id: 'claude-haiku-5-5' },
        { alias: 'fable', id: 'claude-fable-5-2' },
        { alias: 'sonnet-4.6', id: 'claude-sonnet-4-6' },
        { alias: 'opus-4.6', id: 'claude-opus-4-6' },
      ],
      defaultId: 'claude-sonnet-5-5',
    })
  })

  it('uses the fallback when models is an array', () => {
    expect(modelChoicesFromBundle({ providers: { anthropic: { models: ['claude-opus-5-5'] } } })).toBe(FALLBACK_MODEL_CHOICES)
  })

  it('never offers a retired or fake ID in the built-in list', () => {
    expect(FALLBACK_MODEL_CHOICES.options.filter(o => isBad(o.id))).toEqual([])
    expect(isBad('us.anthropic.claude-sonnet-4-20250514-v1:0')).toBe(true)
    expect(isBad('us.anthropic.claude-haiku-3-5-20241022-v1:0')).toBe(true)
    expect(isBad('amazon.nova-pro-v1:0')).toBe(true)
  })

  it('uses the fallback for an empty or malformed bundle', () => {
    expect(modelChoicesFromBundle(undefined)).toBe(FALLBACK_MODEL_CHOICES)
    expect(modelChoicesFromBundle({ providers: {} })).toBe(FALLBACK_MODEL_CHOICES)
    expect(modelChoicesFromBundle({ providers: { anthropic: { models: { x: 3 } } } })).toBe(FALLBACK_MODEL_CHOICES)
  })

  it('falls back to the first model when defaultModel is unknown', () => {
    const c = modelChoicesFromBundle({ providers: { anthropic: { models: { opus: 'claude-opus-5-5' }, defaultModel: 'nope' } } })
    expect(c).toEqual({ options: [{ alias: 'opus', id: 'claude-opus-5-5' }], defaultId: 'claude-opus-5-5' })
  })
})

// Discovery picks the provider from the tokens the API has (GitHub, GitLab,
// Azure DevOps, Bitbucket, else CodeCommit): reposwarm-api src/routes/repos.ts:121-128.
describe('Triggers page with no repos', () => {
  it('does not promise CodeCommit: discovery uses the configured git provider', async () => {
    mockFetch.mockImplementation(async (url: string) =>
      url === '/v1/repos' ? json({ data: [] }) : json({ error: 'not found' }, 404))
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <TriggersPage />
      </QueryClientProvider>
    )
    expect(await screen.findByText(/will auto-discover from your git provider first/)).toBeInTheDocument()
    fireEvent.click(screen.getByText('Discover & Run All'))
    expect(await screen.findByText(/auto-discover all repositories from your git provider/)).toBeInTheDocument()
    expect(screen.queryByText(/CodeCommit/)).toBeNull()
  })
})
