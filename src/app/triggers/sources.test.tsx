import { describe, it, expect, vi } from 'vitest'
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import TriggersPage from './page'

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

// What /v1/repos answered on the last AWS run, after the API labelled rows by host.
const RUN_ROWS = [
  ...['is-obj', 'is-obj-scp', 'hostpath'].map(name => ({ name, source: 'GitHub', enabled: true })),
  ...Array.from({ length: 11 }, (_, i) => ({ name: `git-${i}`, source: 'Git', enabled: true })),
  { name: 'gl-row', source: 'GitLab', enabled: true },
]

const LONG = `L${'o'.repeat(500)}ng`
const ODD_ROWS = [
  { name: 'gh', source: 'GitHub', enabled: true },
  { name: 'obj', source: { label: 'GitHub' }, enabled: true },
  { name: 'arr', source: ['GitHub'], enabled: true },
  { name: 'nul', source: null, enabled: true },
  { name: 'missing', enabled: true },
  { name: 'empty', source: '', enabled: true },
  { name: 'num', source: 42, enabled: true },
  { name: 'markup', source: '<img src=x onerror="window.__pwned=1">', enabled: true },
  { name: 'long', source: LONG, enabled: true },
  { name: 'bidi', source: 'Git‮baL', enabled: true },
  { name: 'ctrl', source: 'Gi\u0000t\nea', enabled: true },
  { name: 'word-all', source: 'all', enabled: true },
  { name: 'proto', source: '__proto__', enabled: true },
]

function fakeRepos(rows: unknown[]) {
  mockFetch.mockImplementation(async (url: string) => {
    if (url === '/v1/repos') return json({ data: rows })
    if (url === '/v1/providers') return json({ error: 'down' }, 502)
    return json({ error: 'not found' }, 404)
  })
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(
    <QueryClientProvider client={client}>
      <TriggersPage />
    </QueryClientProvider>
  )
  return { client, view }
}

// The two source filters: [single repo, custom] (custom shows after Show Options).
function filterGroups() {
  return screen.getAllByRole('group', { name: 'Source' })
}
function buttonLabels(group: HTMLElement) {
  return within(group).getAllByRole('button').map(b => b.textContent)
}
function singleOptions() {
  const select = screen.getAllByRole('combobox')[0] as HTMLSelectElement
  return within(select).getAllByRole('option').slice(1).map(o => (o as HTMLOptionElement).value)
}
function customNames() {
  return screen.queryAllByRole('checkbox').map(c => c.closest('label')!.querySelector('span')!.textContent)
}
// The Sources items, one per label (joined here with ", " to read them).
function sourceItems() {
  const list = screen.queryByRole('list', { name: 'Sources' })
  return list ? within(list).getAllByRole('listitem').map(li => li.textContent) : []
}
function sourcesLine() {
  const items = sourceItems()
  return items.length ? items.join(', ') : screen.getByText('Sources').nextElementSibling!.textContent
}

describe('Triggers page: every source label the API sends', () => {
  it('the last AWS run: filter offers each label, Sources counts each', async () => {
    fakeRepos(RUN_ROWS)
    renderPage()
    await waitFor(() => expect(sourcesLine()).toBe('3 GitHub, 1 GitLab, 11 Git'))
    expect(buttonLabels(filterGroups()[0])).toEqual(['All', 'GitHub', 'GitLab', 'Git'])
    expect(singleOptions()).toHaveLength(15)

    fireEvent.click(within(filterGroups()[0]).getByRole('button', { name: 'Git' }))
    expect(singleOptions()).toEqual(RUN_ROWS.filter(r => r.source === 'Git').map(r => r.name))
    fireEvent.click(within(filterGroups()[0]).getByRole('button', { name: 'GitLab' }))
    expect(singleOptions()).toEqual(['gl-row'])
    fireEvent.click(within(filterGroups()[0]).getByRole('button', { name: 'All' }))
    expect(singleOptions()).toHaveLength(15)
  })

  it('the custom list filters the same way, on its own', async () => {
    fakeRepos(RUN_ROWS)
    renderPage()
    fireEvent.click(screen.getByText('Show Options'))
    await waitFor(() => expect(customNames()).toHaveLength(15))
    const custom = filterGroups()[1]
    expect(buttonLabels(custom)).toEqual(['All', 'GitHub', 'GitLab', 'Git'])
    fireEvent.click(within(custom).getByRole('button', { name: 'Git' }))
    expect(customNames()).toHaveLength(11)
    expect(singleOptions()).toHaveLength(15) // the single filter did not move
    fireEvent.click(screen.getByText('Select all'))
    expect(screen.getByText('11 selected')).toBeInTheDocument()
  })

  it('every API label is offered and counted when present', async () => {
    const labels = ['CodeCommit', 'AzureDevOps', 'Bitbucket', 'GitLab', 'GitHub', 'Git', 'Gitea']
    fakeRepos(labels.map((source, i) => ({ name: `r${i}`, source, enabled: true })))
    renderPage()
    await waitFor(() => expect(sourcesLine()).toBe('1 GitHub, 1 GitLab, 1 Bitbucket, 1 AzureDevOps, 1 CodeCommit, 1 Git, 1 Gitea'))
    expect(buttonLabels(filterGroups()[0])).toEqual(['All', 'GitHub', 'GitLab', 'Bitbucket', 'AzureDevOps', 'CodeCommit', 'Git', 'Gitea'])
    for (const [i, source] of labels.entries()) {
      fireEvent.click(within(filterGroups()[0]).getByRole('button', { name: source }))
      expect(singleOptions()).toEqual([`r${i}`])
    }
  })

  it('odd sources: page renders, nothing as HTML, each row found under a label', async () => {
    fakeRepos(ODD_ROWS)
    const { view } = renderPage()
    await waitFor(() => expect(singleOptions()).toHaveLength(ODD_ROWS.length))
    expect(view.container.querySelector('img')).toBeNull()
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined()

    const group = filterGroups()[0]
    const shownLong = `L${'o'.repeat(39)}…`
    expect(buttonLabels(group)).toEqual([
      'All', 'GitHub', '<img src=x onerror="window.__pwned=1">', 'GitbaL', 'Gitea', shownLong, '__proto__', '“all”', 'Unknown',
    ])
    expect(sourcesLine()).toBe(`1 GitHub, 1 <img src=x onerror="window.__pwned=1">, 1 GitbaL, 1 Gitea, 1 ${shownLong}, 1 __proto__, 1 all, 6 Unknown`)

    const pick = (name: string) => fireEvent.click(within(filterGroups()[0]).getByRole('button', { name }))
    pick('Unknown')
    expect(singleOptions()).toEqual(['obj', 'arr', 'nul', 'missing', 'empty', 'num'])
    pick('<img src=x onerror="window.__pwned=1">')
    expect(singleOptions()).toEqual(['markup'])
    pick(shownLong)
    expect(singleOptions()).toEqual(['long'])
    expect(within(filterGroups()[0]).getByRole('button', { name: shownLong })).toHaveAttribute('title', `L${'o'.repeat(299)}…`)
    pick('GitbaL')
    expect(singleOptions()).toEqual(['bidi'])
    pick('Gitea')
    expect(singleOptions()).toEqual(['ctrl'])
    pick('__proto__')
    expect(singleOptions()).toEqual(['proto'])
    // A row labelled "all" is one label, not every row.
    pick('“all”')
    expect(singleOptions()).toEqual(['word-all'])
    pick('All')
    expect(singleOptions()).toHaveLength(ODD_ROWS.length)

    // Row text: the cleaned, cut label, never the raw one.
    const text = view.container.textContent || ''
    expect(text).not.toContain('‮')
    expect(text).not.toContain('\u0000')
    expect(text).not.toContain(LONG)
    expect(screen.getAllByRole('combobox')[0]).toHaveTextContent('obj (Unknown)')

    // The custom list shows the same cleaned label under each name.
    fireEvent.click(screen.getByText('Show Options'))
    await waitFor(() => expect(customNames()).toHaveLength(ODD_ROWS.length))
    const labelOf = (name: string) => screen.getAllByRole('checkbox')
      .map(c => c.closest('label')!.querySelectorAll('span'))
      .find(spans => spans[0].textContent === name)![1].textContent
    expect(labelOf('obj')).toBe('Unknown')
    expect(labelOf('long')).toBe(shownLong)
    expect(labelOf('bidi')).toBe('GitbaL')
    expect(view.container.querySelector('img')).toBeNull()
  })

  it('a picked label that leaves the data shows all again', async () => {
    fakeRepos(RUN_ROWS)
    const { client } = renderPage()
    await waitFor(() => expect(singleOptions()).toHaveLength(15))
    fireEvent.click(within(filterGroups()[0]).getByRole('button', { name: 'GitLab' }))
    expect(singleOptions()).toEqual(['gl-row'])
    act(() => { client.setQueryData(['repos'], RUN_ROWS.filter(r => r.source !== 'GitLab')) })
    await waitFor(() => expect(singleOptions()).toHaveLength(14))
    const group = filterGroups()[0]
    expect(buttonLabels(group)).toEqual(['All', 'GitHub', 'Git'])
    expect(within(group).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true')
    // The label comes back: the old pick does not come back with it.
    act(() => { client.setQueryData(['repos'], RUN_ROWS) })
    await waitFor(() => expect(buttonLabels(filterGroups()[0])).toEqual(['All', 'GitHub', 'GitLab', 'Git']))
    expect(singleOptions()).toHaveLength(15)
    expect(within(filterGroups()[0]).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('a label "All" gets its own, quoted button', async () => {
    fakeRepos([{ name: 'a', source: 'All', enabled: true }, { name: 'g', source: 'GitHub', enabled: true }])
    renderPage()
    await waitFor(() => expect(buttonLabels(filterGroups()[0])).toEqual(['All', 'GitHub', '“All”']))
    fireEvent.click(within(filterGroups()[0]).getByRole('button', { name: '“All”' }))
    expect(singleOptions()).toEqual(['a'])
  })

  it.each([
    ['All + zero-width joiner', 'All\u200d'],
    ['All + zero-width non-joiner', 'A\u200cll'],
    ['All + variation selector', 'All\ufe0f'],
    ['fullwidth', '\uff21ll'],
    ['fullwidth, upper case', '\uff21\uff2c\uff2c'],
    ['upper case', 'ALL'],
    ['inner no-break space at the end', 'All\u00a0'],
  ])('a label that reads as All is quoted too: %s', async (_label, source) => {
    fakeRepos([{ name: 'a', source, enabled: true }, { name: 'g', source: 'GitHub', enabled: true }])
    renderPage()
    await waitFor(() => expect(buttonLabels(filterGroups()[0])).toHaveLength(3))
    const shown = buttonLabels(filterGroups()[0])[2]!
    expect(shown.startsWith('“') && shown.endsWith('”')).toBe(true)
    fireEvent.click(within(filterGroups()[0]).getByRole('button', { name: shown }))
    expect(singleOptions()).toEqual(['a'])
  })

  it('a label already in curly quotes never shows the same text as a quoted All', async () => {
    fakeRepos([
      { name: 'a', source: 'All', enabled: true },
      { name: 'q', source: '“All”', enabled: true },
      { name: 'qq', source: '““All””', enabled: true },
      { name: 's', source: '"all"', enabled: true },
    ])
    renderPage()
    await waitFor(() => expect(buttonLabels(filterGroups()[0])).toHaveLength(5))
    const labels = buttonLabels(filterGroups()[0])
    expect(new Set(labels).size).toBe(5)
    expect(labels).toContain('“All”')
    expect(labels).toContain('““All””')
    expect(labels).toContain('“““All”””')
    for (const [name, text] of [['a', '“All”'], ['q', '““All””'], ['qq', '“““All”””'], ['s', '“"all"”']]) {
      fireEvent.click(within(filterGroups()[0]).getByRole('button', { name: text }))
      expect(singleOptions()).toEqual([name])
    }
  })

  it('a label holding ", 9 GitLab" stays one Sources item, not a fake count', async () => {
    fakeRepos([{ name: 'a', source: 'GitHub, 9 GitLab', enabled: true }, { name: 'g', source: 'Git', enabled: true }])
    renderPage()
    await waitFor(() => expect(sourceItems()).toEqual(['1 Git', '1 GitHub, 9 GitLab']))
    expect(screen.getByRole('list', { name: 'Sources' }).childNodes).toHaveLength(2) // no text between items
  })

  it('custom filter: odd and cleaned labels filter right there too', async () => {
    fakeRepos([
      ...ODD_ROWS,
      { name: 'spaced', source: ' GitHub', enabled: true },
      { name: 'zw', source: 'Git\u200bHub', enabled: true },
    ])
    renderPage()
    fireEvent.click(screen.getByText('Show Options'))
    await waitFor(() => expect(customNames()).toHaveLength(ODD_ROWS.length + 2))
    const pick = (name: string) => fireEvent.click(within(filterGroups()[1]).getByRole('button', { name }))
    pick('GitHub')
    expect(customNames()).toEqual(['gh', 'spaced', 'zw'])
    pick('Unknown')
    expect(customNames()).toEqual(['obj', 'arr', 'nul', 'missing', 'empty', 'num'])
    pick('GitbaL')
    expect(customNames()).toEqual(['bidi'])
    pick('Gitea')
    expect(customNames()).toEqual(['ctrl'])
    pick('“all”')
    expect(customNames()).toEqual(['word-all'])
    expect(singleOptions()).toHaveLength(ODD_ROWS.length + 2) // the single filter did not move
  })

  it('custom filter: a pick whose label is gone is forgotten', async () => {
    fakeRepos(RUN_ROWS)
    const { client } = renderPage()
    fireEvent.click(screen.getByText('Show Options'))
    await waitFor(() => expect(customNames()).toHaveLength(15))
    fireEvent.click(within(filterGroups()[1]).getByRole('button', { name: 'GitLab' }))
    expect(customNames()).toEqual(['gl-row'])
    act(() => { client.setQueryData(['repos'], RUN_ROWS.filter(r => r.source !== 'GitLab')) })
    await waitFor(() => expect(customNames()).toHaveLength(14))
    act(() => { client.setQueryData(['repos'], RUN_ROWS) })
    await waitFor(() => expect(buttonLabels(filterGroups()[1])).toEqual(['All', 'GitHub', 'GitLab', 'Git']))
    expect(customNames()).toHaveLength(15)
    expect(within(filterGroups()[1]).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('the pressed button keeps keyboard focus (buttons are not rebuilt)', async () => {
    fakeRepos(RUN_ROWS)
    renderPage()
    await waitFor(() => expect(buttonLabels(filterGroups()[0])).toContain('GitLab'))
    const btn = within(filterGroups()[0]).getByRole('button', { name: 'GitLab' })
    btn.focus()
    fireEvent.click(btn)
    await waitFor(() => expect(singleOptions()).toEqual(['gl-row']))
    expect(btn.isConnected).toBe(true)
    expect(document.activeElement).toBe(btn)
    expect(btn).toHaveAttribute('aria-pressed', 'true')
  })

  it('a 5 MB label: typing in the name search stays quick', async () => {
    fakeRepos([...RUN_ROWS, { name: 'huge', source: 'H'.repeat(5_000_000), enabled: true }])
    renderPage()
    await waitFor(() => expect(singleOptions()).toHaveLength(16))
    const search = screen.getByPlaceholderText('Filter by name...')
    const t = performance.now()
    for (const value of ['g', 'gi', 'git', 'git-', 'git-1']) fireEvent.change(search, { target: { value } })
    await waitFor(() => expect(singleOptions()).toEqual(['git-1', 'git-10']))
    expect(performance.now() - t).toBeLessThan(1500)
  })

  it('no rows: Sources reads None', async () => {
    fakeRepos([])
    renderPage()
    await waitFor(() => expect(sourcesLine()).toBe('None'))
    expect(buttonLabels(filterGroups()[0])).toEqual(['All'])
  })
})
