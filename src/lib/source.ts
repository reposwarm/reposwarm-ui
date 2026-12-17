// A repository's `source` label, as the API sends it. The API names a row by
// its URL's host (reposwarm-api sourceLabel): GitHub, GitLab, Bitbucket,
// AzureDevOps, CodeCommit, else the label the caller gave, else Git. So any
// string can arrive, and an old or hand-written row may hold no string at all.
// Every page reads the label through sourceOf, so they all agree.

/** The API's own labels, in the order the pages list them. Others follow, sorted. */
export const KNOWN_SOURCES = ['GitHub', 'GitLab', 'Bitbucket', 'AzureDevOps', 'CodeCommit', 'Git']

/** The label for a row whose source is missing, empty or not text. */
export const UNKNOWN_SOURCE = 'Unknown'

const MAX_SHOWN = 40

/**
 * The label a page filters and counts by: the text with control and
 * invisible format characters (bidi overrides, zero-width) taken out and the
 * ends trimmed, or UNKNOWN_SOURCE when nothing is left or it is not text.
 */
export function sourceOf(source: unknown): string {
  if (typeof source !== 'string') return UNKNOWN_SOURCE
  const clean = source.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').trim()
  return clean || UNKNOWN_SOURCE
}

/** A label cut to fit a button or a line (whole characters, with "…"). */
export function shownSource(label: string, max = MAX_SHOWN): string {
  const chars = Array.from(label)
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : label
}

/**
 * Each label present in `repos` with its row count: the API's labels in
 * KNOWN_SOURCES order, then any other label sorted, then UNKNOWN_SOURCE.
 */
export function countSources(repos: { source?: unknown }[]): [string, number][] {
  const counts = new Map<string, number>()
  for (const repo of repos) {
    const label = sourceOf(repo.source)
    counts.set(label, (counts.get(label) || 0) + 1)
  }
  const rank = (label: string) => {
    const known = KNOWN_SOURCES.indexOf(label)
    return known >= 0 ? known : label === UNKNOWN_SOURCE ? KNOWN_SOURCES.length + 1 : KNOWN_SOURCES.length
  }
  return Array.from(counts).sort(([a], [b]) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0))
}
