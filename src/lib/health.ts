import { SystemHealth } from '@/lib/types'

// The status words the UI names. "unknown" has no count; see workerSummary.
const STATUS_WORDS: Record<string, string> = { healthy: 'Healthy', stopped: 'Stopped' }

/**
 * The Workers line: the API's status word, and the count when the API has one.
 * "unknown" (workers not read, or none with a recent poll) has no count, so it
 * must not read as 0. An older API sends no status word, and a newer one may
 * send a word this UI does not know: then only the count is shown, never
 * "Stopped".
 */
export function workerSummary(worker?: SystemHealth['worker']): string {
  if (!worker || worker.status === 'unknown' || worker.count == null) return 'Unknown'
  const word = worker.status ? STATUS_WORDS[worker.status] : undefined
  return word ? `${word}, ${worker.count} connected` : `${worker.count} connected`
}
