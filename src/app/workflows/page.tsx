'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useWorkflows } from '@/hooks/useWorkflows'
import { useWikiSections } from '@/hooks/useWiki'
import { StatusBadge } from '@/components/StatusBadge'
import { formatDate, formatDuration, runDuration, runPath, workflowTypeLabel, WORKFLOW_TYPE_LABELS } from '@/lib/utils'
import { WorkflowExecution } from '@/lib/types'
import { repoNameFromId } from '@/lib/run-repo'
import { Filter, BookOpen, ExternalLink } from 'lucide-react'
import Link from 'next/link'
import { cn } from '@/lib/utils'

const TOTAL_STEPS = 17

const INVESTIGATION_STEP_IDS = [
  'hl_overview',
  'module_deep_dive',
  'core_entities',
  'data_mapping',
  'DBs',
  'APIs',
  'events',
  'dependencies',
  'service_dependencies',
  'authentication',
  'authorization',
  'security_check',
  'prompt_security_check',
  'deployment',
  'monitoring',
  'ml_services',
  'feature_flags',
] as const

// Side bar and card border of a row, in the colour of its badge
// (src/components/StatusBadge.tsx). Keyed as the badge matches: lower case,
// no underscores.
const ROW_COLOURS: Record<string, { bar: string; border: string }> = {
  running: { bar: 'bg-yellow-500 animate-pulse', border: 'border-yellow-500/30 shadow-sm shadow-yellow-500/5' },
  completed: { bar: 'bg-green-500', border: 'border-green-500/30' },
  failed: { bar: 'bg-red-500', border: 'border-red-500/30' },
  terminated: { bar: 'bg-purple-500', border: 'border-purple-500/20' },
  canceled: { bar: 'bg-purple-500', border: 'border-purple-500/20' },
  timedout: { bar: 'bg-orange-500', border: 'border-orange-500/30' },
  continuedasnew: { bar: 'bg-blue-500', border: 'border-blue-500/30' },
}
const UNKNOWN_ROW_COLOURS = { bar: 'bg-gray-400', border: 'border-border' }

// Only for the progress bar. It knows the API's ids alone: the bar of a daily run's child stays
// at 0 until it is settled what the bar should count (AUD-UI-33). Elsewhere use repoNameFromId.
function progressRepoName(workflowId: string): string | null {
  // investigate-single-{repoName}-{timestamp}
  const singleMatch = workflowId.match(/^investigate-single-(.+)-\d+$/)
  if (singleMatch) return singleMatch[1]
  return null
}

interface WorkflowProgressBarProps {
  workflowId: string
  isRunning: boolean
}

/** Compact progress bar for workflow list cards — only rendered for single-repo investigation workflows. */
function WorkflowProgressBar({ workflowId, isRunning }: WorkflowProgressBarProps) {
  const repoName = progressRepoName(workflowId)
  const { data: wikiData } = useWikiSections(repoName, isRunning ? 5000 : false)

  const completedIds = new Set((wikiData?.sections ?? []).map((s) => s.id))
  const completedCount = INVESTIGATION_STEP_IDS.filter((id) => completedIds.has(id)).length
  const pct = Math.round((completedCount / TOTAL_STEPS) * 100)

  return (
    <div className="mt-3 pt-3 border-t border-border/50">
      <div className="flex items-center justify-between text-xs text-muted-foreground mb-1.5">
        <span className="font-medium">
          {completedCount}/{TOTAL_STEPS} steps
        </span>
        <span className={cn(completedCount > 0 ? 'text-amber-500' : '')}>{pct}%</span>
      </div>
      <div className="w-full h-1.5 bg-gray-700 rounded-full overflow-hidden">
        <div
          className="h-full bg-amber-500 rounded-full transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

export default function WorkflowsPage() {
  const router = useRouter()
  const [pageToken, setPageToken] = useState<string>()
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [typeFilter, setTypeFilter] = useState<string>('all')

  const { data, isPending } = useWorkflows(25, pageToken)

  const filteredWorkflows = (data?.executions || []).filter((w: WorkflowExecution) => {
    if (statusFilter !== 'all' && w.status.toLowerCase() !== statusFilter) return false
    if (typeFilter !== 'all' && w.type !== typeFilter) return false
    return true
  })
  // The filters see only the runs of the page shown, so with more pages the texts say so.
  const hasOtherPages = Boolean(pageToken || data?.nextPageToken)
  const isFiltered = statusFilter !== 'all' || typeFilter !== 'all'

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="bg-card rounded-lg border border-border p-4 lg:p-6">
        <div className="flex items-center gap-2 mb-4">
          <Filter className="h-5 w-5 text-muted-foreground" />
          <h2 className="text-lg font-semibold">Filters</h2>
        </div>
        <div className="flex flex-wrap gap-4">
          <div>
            <label className="block text-sm font-medium mb-1">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="all">All</option>
              <option value="running">Running</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
              <option value="terminated">Terminated</option>
              <option value="timed_out">Timed out</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Type</label>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-3 py-2 bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="all">All</option>
              {Object.entries(WORKFLOW_TYPE_LABELS).map(([type, label]) => (
                <option key={type} value={type}>{label}</option>
              ))}
            </select>
          </div>
        </div>
        {isFiltered && hasOtherPages && (
          <p className="text-sm text-muted-foreground mt-3">Covers only the runs on this page.</p>
        )}
      </div>

      {/* Workflows */}
      <div className="space-y-3">
        {isPending ? (
          <div className="bg-card rounded-lg border border-border p-12 text-center text-muted-foreground">
            Loading workflows...
          </div>
        ) : !data ? (
          <div className="bg-card rounded-lg border border-border p-12 text-center text-destructive">
            Could not load the workflows
          </div>
        ) : filteredWorkflows.length === 0 ? (
          <div className="bg-card rounded-lg border border-border p-12 text-center text-muted-foreground">
            {hasOtherPages ? 'No workflows found on this page' : 'No workflows found'}
          </div>
        ) : (
          filteredWorkflows.map((wf: WorkflowExecution) => {
            const repoName = repoNameFromId(wf.workflowId)
            const isCompleted = wf.status.toLowerCase() === 'completed'
            const isRunning = wf.status.toLowerCase() === 'running'
            const statusKey = wf.status.toLowerCase().replace(/_/g, '')
            const colours = Object.hasOwn(ROW_COLOURS, statusKey) ? ROW_COLOURS[statusKey] : UNKNOWN_ROW_COLOURS
            const isSingle = wf.type === 'InvestigateSingleRepoWorkflow'
            const duration = runDuration(wf)

            return (
              <div
                key={`${wf.workflowId}-${wf.runId}`}
                className={cn(
                  'bg-card rounded-lg border p-4 lg:p-5 transition-all',
                  wf.stale ? 'border-amber-500/40 bg-amber-500/5 shadow-sm shadow-amber-500/10' : colours.border
                )}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className={cn(
                      'w-1 h-12 rounded-full shrink-0',
                      wf.stale ? 'bg-amber-500 animate-pulse' : colours.bar
                    )} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-sm truncate">{wf.workflowId}</span>
                        <StatusBadge status={wf.status} />
                        {wf.stale && (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30">
                            STALE
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-4 mt-1 text-xs text-muted-foreground">
                        <span>{workflowTypeLabel(wf.type)}</span>
                        {isRunning && <span>started {wf.startedAgo}</span>}
                        {!isRunning && <span>{formatDate(wf.startTime)}</span>}
                        {duration !== undefined && <span>{formatDuration(duration)}</span>}
                      </div>

                      {/* Compact progress bar for single-repo investigation workflows */}
                      {isSingle && (
                        <WorkflowProgressBar workflowId={wf.workflowId} isRunning={isRunning} />
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 pl-4 lg:pl-0">
                    {isCompleted && repoName && (
                      <Link
                        href={`/repos/${encodeURIComponent(repoName)}/wiki`}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-green-500/10 text-green-500 rounded-lg hover:bg-green-500/20 transition-colors"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        View Wiki
                      </Link>
                    )}
                    <button
                      onClick={() => router.push(runPath(wf))}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Details
                    </button>
                  </div>
                </div>
              </div>
            )
          })
        )}

        {/* Each page replaces the list, so the buttons say so. */}
        {hasOtherPages && (
          <div className="flex justify-center gap-3 pt-2">
            {pageToken && (
              <button
                onClick={() => setPageToken(undefined)}
                className="px-4 py-2 border border-border rounded-lg hover:bg-accent transition-colors"
              >
                First page
              </button>
            )}
            {data?.nextPageToken && (
              <button
                onClick={() => setPageToken(data.nextPageToken)}
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors"
              >
                Next page
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
