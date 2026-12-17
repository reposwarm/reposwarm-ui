import { SystemHealth } from '@/lib/types'

/**
 * The Workers line: the API's status word, and the count when the API has one.
 * "unknown" (workers not read, or none with a recent poll) has no count, so it
 * must not read as 0.
 */
export function workerSummary(worker?: SystemHealth['worker']): string {
  if (!worker || worker.status === 'unknown' || worker.count === null) return 'Unknown'
  return `${worker.status === 'healthy' ? 'Healthy' : 'Stopped'}, ${worker.count} connected`
}
