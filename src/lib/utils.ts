import { type ClassValue, clsx } from 'clsx'
import { format } from 'date-fns'
import { twMerge } from 'tailwind-merge'
import { WorkflowType } from '@/lib/types'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`
  if (ms < 3600000) return `${Math.floor(ms / 60000)}m ${Math.floor((ms % 60000) / 1000)}s`
  return `${Math.floor(ms / 3600000)}h ${Math.floor((ms % 3600000) / 60000)}m`
}

/** A time from the API in epoch ms; undefined when it is missing or no time (such as `[truncated]`). */
export function parseTime(time: string | null | undefined): number | undefined {
  const ms = time ? new Date(time).getTime() : NaN
  return Number.isNaN(ms) ? undefined : ms
}

/** The time of an event, by a date-fns pattern; '' when it cannot be read. */
export function formatEventTime(time: string | null | undefined, pattern: string): string {
  const ms = parseTime(time)
  return ms === undefined ? '' : format(ms, pattern)
}

/** An event type in plain words: EVENT_TYPE_ACTIVITY_TASK_FAILED and ActivityTaskFailed are both "Activity Task Failed". */
export function formatEventType(type: string): string {
  if (!type.startsWith('EVENT_TYPE_')) return type.replace(/([a-z])([A-Z])/g, '$1 $2')
  return type.slice('EVENT_TYPE_'.length).split('_').map((word) => word.charAt(0) + word.slice(1).toLowerCase()).join(' ')
}

/**
 * Whether an event says that something failed or ran out of time. Not a workflow task that timed
 * out: that happens when a worker restarts, and Temporal gives the task to the next one.
 */
export const isErrorEvent = (type: string) => /fail|(activity_?task|workflow_?execution)_?timed_?out/i.test(type)

/** Whether a run ended with an error. Terminated counts: someone had to stop it. */
export const isErrorRun = (status: string) => status === 'Failed' || status === 'Terminated' || status === 'Timed_out'

/** Whether a run can still go on: a paused one can. */
export const isOpenRun = (status: string) => status === 'Running' || status === 'Paused'

/** The page of one run. Runs can share a workflow id (each day's run of a repo does), so the link names the run too. */
export const runPath = (run: { workflowId: string; runId: string }) =>
  `/workflows/${encodeURIComponent(run.workflowId)}?run=${encodeURIComponent(run.runId)}`

/** How long a closed run took, in ms. Undefined while it runs: the API sends no duration. */
export function runDuration(run: { startTime: string; closeTime?: string }): number | undefined {
  if (!run.closeTime) return undefined
  const start = parseTime(run.startTime)
  const end = parseTime(run.closeTime)
  if (start === undefined || end === undefined || end < start) return undefined
  return end - start
}

export const WORKFLOW_TYPE_LABELS: Record<WorkflowType, string> = {
  InvestigateSingleRepoWorkflow: 'Single Repo',
  InvestigateReposWorkflow: 'Daily',
}

/** The label of a workflow type the API sends; any other type name is shown as it is. */
export function workflowTypeLabel(type: string): string {
  return WORKFLOW_TYPE_LABELS[type as WorkflowType] ?? type
}

/** Date and time for a reader; a dash when it cannot be read. */
export function formatDate(date: string): string {
  const ms = parseTime(date)
  if (ms === undefined) return '—'
  return new Date(ms).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  })
}

export function getStatusColor(status: string): string {
  switch (status?.toLowerCase().replace(/_/g, '')) {
    case 'running':
      return 'text-blue-500 bg-blue-500/10 border-blue-500/20'
    case 'completed':
      return 'text-green-500 bg-green-500/10 border-green-500/20'
    case 'failed':
      return 'text-red-500 bg-red-500/10 border-red-500/20'
    case 'terminated':
    case 'canceled':
      return 'text-gray-500 bg-gray-500/10 border-gray-500/20'
    case 'timedout':
      return 'text-orange-500 bg-orange-500/10 border-orange-500/20'
    case 'continuedasnew':
      return 'text-blue-500 bg-blue-500/10 border-blue-500/20'
    default:
      return 'text-gray-400 bg-gray-400/10 border-gray-400/20'
  }
}