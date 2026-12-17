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
 * The label a page filters and counts by: the text with control characters,
 * line/paragraph separators and invisible format characters (bidi overrides,
 * zero-width space) taken out and the ends trimmed, or UNKNOWN_SOURCE when
 * nothing is left or it is not text. The zero-width joiner and non-joiner
 * stay: emoji and some scripts need them.
 */
export function sourceOf(source: unknown): string {
  if (typeof source !== 'string') return UNKNOWN_SOURCE
  const clean = source.replace(/(?![\u200c\u200d])[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').trim()
  return clean || UNKNOWN_SOURCE
}

// Only this much of a label is looked at to cut it, so a huge label stays quick.
const CUT_WINDOW = 4096

/**
 * A label cut to `max` visible characters (grapheme clusters: a flag or an
 * accented letter is never split), with "…".
 */
export function shownSource(label: string, max = MAX_SHOWN): string {
  if (label.length <= max) return label
  const head = label.slice(0, CUT_WINDOW)
  const parts: string[] = []
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(head)) {
    if (parts.length === max) return `${parts.join('')}…`
    parts.push(segment)
  }
  // shortcut: a label whose first 4096 code units hold <= max graphemes (e.g. heavy
  // combining marks) is cut at the window; nobody names a host that way.
  return head.length < label.length ? `${parts.join('')}…` : label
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

// Marks that leave a word looking the same: joiners and variation selectors.
const SAME_LOOK_MARKS = /[\u200c\u200d\ufe00-\ufe0f\u{e0100}-\u{e01ef}]/gu
// Quote marks and spaces a label may wrap itself in.
const WRAPPING = /^[\p{Pi}\p{Pf}"'`\s]+|[\p{Pi}\p{Pf}"'`\s]+$/gu

/**
 * Whether a label reads as the All button: after NFKC folding (fullwidth
 * letters), with joiners and variation selectors and any wrapping quotes
 * taken out, it is "all" in any case. Look-alike letters from other scripts
 * (a Cyrillic "А") are not caught.
 */
export function looksLikeAll(label: string): boolean {
  // A label past the cut window is shown with "…", so it cannot read as All.
  if (label.length > CUT_WINDOW) return false
  return label.normalize('NFKC').replace(SAME_LOOK_MARKS, '').replace(WRAPPING, '').toLowerCase() === 'all'
}

/**
 * A label's filter-button text: cut, and wrapped in “ ” when it reads as All.
 * A label that is already “All” reads as All too, so it gets one more pair
 * and never shows the same text as a quoted "All".
 */
export function filterButtonText(label: string): string {
  const shown = shownSource(label)
  return looksLikeAll(label) ? `“${shown}”` : shown
}
