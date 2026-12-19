import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { RepoCard } from './RepoCard'

const card = (source: unknown) => {
  const { container } = render(<RepoCard repo={{ name: 'r', url: 'https://git.corp/r', source, enabled: true }} />)
  return container
}

describe('RepoCard source line', () => {
  it.each([
    ['GitLab', 'GitLab'],
    ['Git', 'Git'],
    [{ label: 'GitHub' }, 'Unknown'],
    [['GitHub'], 'Unknown'],
    [null, 'Unknown'],
    [undefined, 'Unknown'],
    [7, 'Unknown'],
    ['', 'Unknown'],
    ['Git‮baL', 'GitbaL'],
    ['<b>x</b>', '<b>x</b>'],
    [`${'x'.repeat(100)}`, `${'x'.repeat(40)}…`],
  ])('source %j shows %s', (source, shown) => {
    const container = card(source)
    expect(container.querySelector('h3 + p')!.textContent).toBe(shown)
    expect(container.querySelector('b')).toBeNull()
  })
})

// No product code writes lastAnalyzed or lastCommit, so the card would say
// "Last analyzed: Never" for ever.
describe('RepoCard has no last-analyzed line', () => {
  it('shows no "Last analyzed" text', () => {
    expect(card('GitHub').textContent).not.toContain('Last analyzed')
  })

  it('shows neither line for a repo row that holds both fields', () => {
    const repo = { name: 'r', url: 'https://git.corp/r', source: 'GitHub', enabled: true, lastAnalyzed: '2026-12-01T10:00:00Z', lastCommit: 'abc123' }
    const { container } = render(<RepoCard repo={repo} />)
    expect(container.textContent).not.toContain('Last analyzed')
    expect(container.textContent).not.toContain('Last commit')
  })

  it('still shows the name, the status and the links', () => {
    const text = card('GitHub').textContent
    expect(text).toContain('r')
    expect(text).toContain('inactive')
    expect(text).toContain('Wiki')
    expect(text).toContain('Source →')
  })
})
