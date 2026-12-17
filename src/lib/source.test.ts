import { describe, expect, it } from 'vitest'
import { countSources, filterButtonText, KNOWN_SOURCES, looksLikeAll, shownSource, sourceOf, UNKNOWN_SOURCE } from './source'

describe('sourceOf: the label pages filter and count by', () => {
  it.each(KNOWN_SOURCES)('keeps the API label %s', label => {
    expect(sourceOf(label)).toBe(label)
  })

  it.each([
    ['a caller label', 'Gitea', 'Gitea'],
    ['markup, kept as text', '<img src=x onerror=alert(1)>', '<img src=x onerror=alert(1)>'],
    ['the word all', 'all', 'all'],
    ['__proto__', '__proto__', '__proto__'],
    ['spaces at the ends', '  GitLab  ', 'GitLab'],
    ['inner space kept', 'My Forge', 'My Forge'],
    ['NUL and newline taken out', 'Git\u0000La\nb', 'GitLab'],
    ['DEL and C1 taken out', 'Git\u007f\u0085Hub', 'GitHub'],
    ['bidi override taken out', '‮GitLab‬', 'GitLab'],
    ['zero-width space and BOM taken out', 'Git\u200bLab\ufeff', 'GitLab'],
    ['zero-width joiner kept (emoji)', '👨\u200d👩\u200d👧', '👨\u200d👩\u200d👧'],
    ['zero-width non-joiner kept (scripts)', 'می\u200cخواهم', 'می\u200cخواهم'],
    ['line separators taken out', 'Git Lab ', 'GitLab'],
  ])('%s', (_label, given, label) => {
    expect(sourceOf(given)).toBe(label)
  })

  it.each([
    ['missing', undefined],
    ['null', null],
    ['a number', 42],
    ['an object', { label: 'GitHub' }],
    ['an array', ['GitHub']],
    ['true', true],
    ['empty', ''],
    ['only spaces', '   '],
    ['only control and format characters', '\u0000​‮\n'],
  ])('%s → the fallback label', (_label, given) => {
    expect(sourceOf(given)).toBe(UNKNOWN_SOURCE)
  })
})

describe('shownSource: cut to fit', () => {
  it('keeps a short label', () => {
    expect(shownSource('AzureDevOps')).toBe('AzureDevOps')
    expect(shownSource('x'.repeat(40))).toBe('x'.repeat(40))
  })
  it('cuts a long one at 40 characters with …', () => {
    expect(shownSource('x'.repeat(41))).toBe(`${'x'.repeat(40)}…`)
    expect(shownSource('y'.repeat(100000))).toHaveLength(41)
  })
  it('never splits a character in two', () => {
    expect(shownSource('😀'.repeat(50))).toBe(`${'😀'.repeat(40)}…`)
  })
  it.each([
    ['a flag', '🇺🇸'],
    ['a skin tone', '👍🏽'],
    ['an accent made of two code points', 'e\u0301'],
    ['a joined family', '👨\u200d👩\u200d👧'],
  ])('never cuts %s in half', (_label, g) => {
    expect(shownSource(`${'a'.repeat(39)}${g}x`)).toBe(`${'a'.repeat(39)}${g}…`)
    expect(shownSource(`${'a'.repeat(39)}${g}`)).toBe(`${'a'.repeat(39)}${g}`)
  })
  it('a 5 MB label is cut quickly', () => {
    const big = 'b'.repeat(5_000_000)
    const t = performance.now()
    for (let i = 0; i < 20; i++) expect(shownSource(big)).toBe(`${'b'.repeat(40)}…`)
    expect(performance.now() - t).toBeLessThan(200)
  })
  it('a label of few, heavy characters is still cut', () => {
    expect(shownSource(`a${'\u0301'.repeat(10000)}`).endsWith('…')).toBe(true)
  })
  it('takes its own limit', () => {
    expect(shownSource('x'.repeat(301), 300)).toBe(`${'x'.repeat(300)}…`)
  })
})

describe('countSources: every label present, in a stable order', () => {
  const rows = (labels: unknown[]) => labels.map(source => ({ source }))

  it('API labels first in their order, others sorted, the fallback last', () => {
    const got = countSources(rows(['zeta', 'Git', 'GitHub', undefined, 'Alpha', 'Git', 'CodeCommit', 'GitLab', 'AzureDevOps', 'Bitbucket', 42]))
    expect(got).toEqual([
      ['GitHub', 1], ['GitLab', 1], ['Bitbucket', 1], ['AzureDevOps', 1], ['CodeCommit', 1], ['Git', 2],
      ['Alpha', 1], ['zeta', 1], [UNKNOWN_SOURCE, 2],
    ])
  })

  it('the same answer whatever order the rows come in', () => {
    const labels = ['Git', 'b', 'GitHub', 'a', null, 'Git', 'CodeCommit', 'a']
    const want = countSources(rows(labels))
    expect(countSources(rows([...labels].reverse()))).toEqual(want)
    expect(countSources(rows([...labels.slice(3), ...labels.slice(0, 3)]))).toEqual(want)
  })

  it('counts labels that are names on a plain object', () => {
    expect(countSources(rows(['__proto__', 'constructor', 'toString', '__proto__']))).toEqual([
      ['__proto__', 2], ['constructor', 1], ['toString', 1],
    ])
  })

  it('folds labels that differ only by characters taken out', () => {
    expect(countSources(rows(['GitLab', ' GitLab', 'Git​Lab']))).toEqual([['GitLab', 3]])
  })

  it('no rows: no labels', () => {
    expect(countSources([])).toEqual([])
  })
})

describe('looksLikeAll and filterButtonText: no label reads as the All button', () => {
  it.each([
    'All', 'all', 'ALL', 'aLl', 'All\u200d', 'A\u200cll', 'All\ufe0f', 'A\u{e0100}ll', '\uff21ll', '\uff41\uff4c\uff4c',
    '“All”', '‘all’', '"All"', "'all'", '`all`', '«All»', '““All””', 'All\u00a0', '\u3000All',
  ])('%j reads as All and is quoted', label => {
    expect(looksLikeAll(label)).toBe(true)
    expect(filterButtonText(label)).toBe(`“${label}”`)
  })
  it.each([
    'Al', 'Alll', 'A ll', 'Allx', 'xAll', 'GitHub', '\u0410ll' /* Cyrillic А: a homoglyph, not caught */, `All${'\u200d'.repeat(5000)}`,
  ])('%j does not read as All', label => {
    expect(looksLikeAll(label)).toBe(false)
  })
  it('a quoted label never shows the text of a less-quoted one', () => {
    const shown = ['All', '“All”', '““All””'].map(filterButtonText)
    expect(shown).toEqual(['“All”', '““All””', '“““All”””'])
  })
  it('other labels are only cut', () => {
    expect(filterButtonText('GitLab')).toBe('GitLab')
    expect(filterButtonText('x'.repeat(50))).toBe(`${'x'.repeat(40)}…`)
  })
})
