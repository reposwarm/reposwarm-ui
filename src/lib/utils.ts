import { type ClassValue, clsx } from 'clsx'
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

/** How long a closed run took, in ms. Undefined while it runs: the API sends no duration. */
export function runDuration(run: { startTime: string; closeTime?: string }): number | undefined {
  if (!run.closeTime) return undefined
  const ms = new Date(run.closeTime).getTime() - new Date(run.startTime).getTime()
  return ms >= 0 ? ms : undefined
}

export const WORKFLOW_TYPE_LABELS: Record<WorkflowType, string> = {
  InvestigateSingleRepoWorkflow: 'Single Repo',
  InvestigateReposWorkflow: 'Daily',
}

/** The label of a workflow type the API sends; any other type name is shown as it is. */
export function workflowTypeLabel(type: string): string {
  return WORKFLOW_TYPE_LABELS[type as WorkflowType] ?? type
}

export function formatDate(date: string | Date): string {
  const d = new Date(date)
  return d.toLocaleDateString('en-US', {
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