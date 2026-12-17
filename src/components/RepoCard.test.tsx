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
