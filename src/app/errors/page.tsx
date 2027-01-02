'use client'

import { useWorkflows } from '@/hooks/useWorkflows'
import { StatusBadge } from '@/components/StatusBadge'
import { formatDate, runPath } from '@/lib/utils'
import { AlertTriangle, Loader2, ChevronDown, ChevronUp } from 'lucide-react'
import Link from 'next/link'
import { isErrorRun } from '@/lib/utils'
import { useState } from 'react'
import { WorkflowExecution } from '@/lib/types'
import { repoNameFromId } from '@/lib/run-repo'

function repoLabel(workflowId: string): string {
  // Format: investigate-daily-{timestamp}
  if (workflowId.startsWith('investigate-daily-')) return '(multi-repo)'
  return repoNameFromId(workflowId) ?? workflowId
}

function extractErrorMessage(workflow: WorkflowExecution): string {
  // Try to pull a meaningful error string from available fields
  if (workflow.failure) {
    if (typeof workflow.failure === 'string') return workflow.failure
    if (typeof workflow.failure === 'object') {
      return (
        workflow.failure.message ||
        workflow.failure.cause?.message ||
        JSON.stringify(workflow.failure)
      )
    }
  }
  if (workflow.result) {
    if (typeof workflow.result === 'string') return workflow.result
    if (typeof workflow.result === 'object') {
      return (
        workflow.result.error ||
        workflow.result.message ||
        JSON.stringify(workflow.result)
      )
    }
  }
  if (workflow.status === 'Timed_out') return 'The run reached its time limit'
  return 'No error details available'
}

function ErrorCard({ workflow }: { workflow: WorkflowExecution }) {
  const [showStack, setShowStack] = useState(false)
  const errorMessage = extractErrorMessage(workflow)
  const repoName = repoLabel(workflow.workflowId)
  const timestamp = workflow.closeTime || workflow.startTime
  const source = workflow.failure?.source
  const stackTrace = workflow.failure?.stackTrace

  return (
    <div
      key={`${workflow.workflowId}-${workflow.runId}`}
      className="bg-card rounded-lg border border-red-500/20 p-5 hover:border-red-500/40 transition-colors"
    >
      {/* Top row: ID + status badge */}
      <div className="flex items-start justify-between gap-4 mb-3">
        <div className="min-w-0 flex-1">
          <Link
            href={runPath(workflow)}
            className="font-mono text-sm font-medium text-primary hover:underline break-all"
          >
            {workflow.workflowId}
          </Link>
          <div className="text-xs text-muted-foreground mt-0.5">
            Repo: <span className="text-foreground">{repoName}</span>
            {' · '}
            {formatDate(timestamp)}
          </div>
        </div>
        <StatusBadge status={workflow.status} />
      </div>

      {/* Error message */}
      <div className="bg-red-500/5 border border-red-500/20 rounded-md px-4 py-3">
        {source && (
          <p className="text-xs text-red-400/70 font-mono mb-1">{source}</p>
        )}
        <p className="text-xs text-red-400 font-medium uppercase tracking-wide mb-1">
          Error
        </p>
        <p className="text-sm text-red-300 break-words">{errorMessage}</p>

        {/* Stack trace toggle */}
        {stackTrace && (
          <div className="mt-2">
            <button
              onClick={() => setShowStack(!showStack)}
              className="flex items-center gap-1 text-xs text-red-400/60 hover:text-red-400 transition-colors"
            >
              {showStack ? (
                <ChevronUp className="h-3 w-3" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
              {showStack ? 'Hide' : 'Show'} stack trace
            </button>
            {showStack && (
              <pre className="mt-2 text-xs text-red-300/60 font-mono bg-red-500/5 rounded p-3 overflow-auto max-h-48 whitespace-pre-wrap">
                {stackTrace}
              </pre>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default function ErrorsPage() {
  // Fetch up to 100 workflows with failure enrichment for failed ones
  const { data, isLoading, isError } = useWorkflows(100, undefined, { enrichFailed: true })

  // A next page means there may be older runs that this page has not looked at.
  const newest = data?.nextPageToken && `the newest ${data.executions?.length ?? 0} runs`

  const failedWorkflows = (data?.executions ?? [])
    .filter((wf) => isErrorRun(wf.status))
    .sort((a, b) => {
      // Sort by closeTime desc (most recent first), fallback to startTime
      const aTime = a.closeTime || a.startTime
      const bTime = b.closeTime || b.startTime
      return new Date(bTime).getTime() - new Date(aTime).getTime()
    })

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (isError) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-destructive">Failed to load workflow data.</div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold flex items-center gap-3">
          <AlertTriangle className="h-7 w-7 text-red-500" />
          Errors
        </h1>
        <p className="text-muted-foreground mt-1">
          Failed, timed-out and terminated workflows with debugging info
        </p>
        {newest && <p className="text-sm text-muted-foreground mt-1">Covers only {newest}.</p>}
      </div>

      {/* Empty state */}
      {failedWorkflows.length === 0 ? (
        <div className="bg-card rounded-lg border border-border p-16 flex flex-col items-center justify-center text-center">
          {newest ? (
            <h2 className="text-xl font-semibold">No errors in {newest}</h2>
          ) : (
            <>
              <div className="text-5xl mb-4">🎉</div>
              <h2 className="text-xl font-semibold mb-2">No errors — all systems go!</h2>
              <p className="text-muted-foreground">
                There are no failed, timed-out or terminated workflows.
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {failedWorkflows.map((workflow) => (
            <ErrorCard
              key={`${workflow.workflowId}-${workflow.runId}`}
              workflow={workflow}
            />
          ))}
        </div>
      )}
    </div>
  )
}
