'use client'

import Link from 'next/link'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { apiFetchJson } from '@/lib/api'
import { SystemHealth } from '@/lib/types'
import { useWorkflow, useWorkflowHistory, useTerminateWorkflow } from '@/hooks/useWorkflows'
import { useWikiSections } from '@/hooks/useWiki'
import { StatusBadge } from '@/components/StatusBadge'
import { TimelineEvent } from '@/components/TimelineEvent'
import { ActivityGantt } from '@/components/ActivityGantt'
import { JsonViewer } from '@/components/JsonViewer'
import { formatDate, formatDuration, isErrorEvent, isOpenRun, runDuration, workflowTypeLabel } from '@/lib/utils'
import { ArrowLeft, StopCircle, CheckCircle2, Circle, Loader2, ExternalLink, AlertTriangle, Filter, ChevronDown, ChevronUp } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { TriggerModal } from '@/components/TriggerModal'
import toast from 'react-hot-toast'
import { cn } from '@/lib/utils'
import {
  INVESTIGATION_STEPS,
  extractCompletedStepsFromHistory,
} from '@/lib/investigation-progress'
import { repoNameFromHistory } from '@/lib/run-repo'

function extractRepoName(workflowId: string): string | null {
  // Format: investigate-single-{repoName}-{timestamp}
  if (!workflowId.startsWith('investigate-single-')) return null
  let name = workflowId.replace('investigate-single-', '')
  // Strip trailing timestamp (digits after last dash)
  const lastDash = name.lastIndexOf('-')
  if (lastDash > 0) {
    const suffix = name.slice(lastDash + 1)
    if (/^\d{8,}$/.test(suffix)) {
      name = name.slice(0, lastDash)
    }
  }
  return name
}

interface InvestigationProgressProps {
  workflowId: string
  runId?: string
  isRunning: boolean
}

function InvestigationProgress({ workflowId, runId, isRunning }: InvestigationProgressProps) {
  const { data: history } = useWorkflowHistory(workflowId, runId, isRunning ? 5000 : false)
  // Docs are saved under the run input's repo name; the id is the fallback.
  const repoName = history ? repoNameFromHistory(history.events) ?? extractRepoName(workflowId) : null
  const { data: wikiData } = useWikiSections(repoName, isRunning ? 5000 : false)

  // Compute completed steps from both wiki and history
  const { completedIds, completedCount, pct, activeStep } = useMemo(() => {
    // Source 1: Wiki sections (from arch-hub)
    const wikiCompletedIds = new Set((wikiData?.sections ?? []).map((s) => s.id))

    // Source 2: Workflow history events (from Temporal)
    const historyCompletedIds = history?.events
      ? extractCompletedStepsFromHistory(history.events)
      : new Set<string>()

    // Merge both sources
    const merged = new Set([...wikiCompletedIds, ...historyCompletedIds])
    const count = INVESTIGATION_STEPS.filter((step) => merged.has(step.id)).length
    const percentage = Math.round((count / INVESTIGATION_STEPS.length) * 100)

    // First incomplete step = active (when running)
    const active = isRunning
      ? INVESTIGATION_STEPS.find((step) => !merged.has(step.id))
      : undefined

    return { completedIds: merged, completedCount: count, pct: percentage, activeStep: active }
  }, [wikiData, history, isRunning])

  const totalSteps = INVESTIGATION_STEPS.length

  return (
    <div className="bg-card rounded-lg border border-border p-6">
      <h2 className="text-lg font-semibold mb-4">Investigation Progress</h2>

      {/* Progress bar */}
      <div className="mb-3">
        <div className="flex items-center justify-between text-sm mb-1.5">
          <span className="text-muted-foreground">
            {completedCount}/{totalSteps} steps
          </span>
          <span className="font-medium text-amber-500">{pct}%</span>
        </div>
        <div className="w-full h-2.5 bg-gray-700 rounded-full overflow-hidden">
          <div
            className="h-full bg-amber-500 rounded-full transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Summary line */}
      <p className="text-sm text-muted-foreground mb-5">
        {completedCount}/{totalSteps} steps · {pct}%
        {activeStep && (
          <> · <span className="text-amber-400">Current: {activeStep.label}</span></>
        )}
      </p>

      {/* Step checklist — 2-column grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {INVESTIGATION_STEPS.map((step) => {
          const done = completedIds.has(step.id)
          const active = activeStep?.id === step.id

          return (
            <div
              key={step.id}
              className={cn(
                'flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm',
                done
                  ? 'bg-green-500/10'
                  : active
                  ? 'bg-amber-500/10'
                  : 'bg-background/50'
              )}
            >
              {done ? (
                <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0" />
              ) : active ? (
                <Loader2 className="h-4 w-4 text-amber-400 shrink-0 animate-spin" />
              ) : (
                <Circle className="h-4 w-4 text-muted-foreground/40 shrink-0" />
              )}
              <span
                className={cn(
                  done
                    ? 'text-green-400'
                    : active
                    ? 'text-amber-400 font-medium'
                    : 'text-muted-foreground/60'
                )}
              >
                {step.label}
              </span>
              {active && (
                <span className="ml-auto text-xs text-amber-500/80 font-medium">active</span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** A history this new needs no second request: it loaded with the run, or the progress panel asks for it every 5 seconds. */
const FRESH_MS = 10_000

export default function WorkflowDetailPage() {
  const params = useParams()
  const router = useRouter()
  // Next gives the route segment still percent-encoded; the hooks encode it again for the API path.
  const workflowId = decodeURIComponent(params.id as string)
  // The run the link names; a link without one shows the newest run of the id.
  const runId = useSearchParams().get('run') || undefined
  // The run the Terminate box was opened for. The page can move on to another run while the box is open.
  const [runToEnd, setRunToEnd] = useState<string>()
  const [showStackTrace, setShowStackTrace] = useState(false)
  const [showErrorsOnly, setShowErrorsOnly] = useState(false)

  const { data: workflow, isLoading: workflowLoading, dataUpdatedAt: runLoadedAt } = useWorkflow(workflowId, runId)
  const { data: history, isFetched: historyAnswered, dataUpdatedAt: historyLoadedAt, refetch: loadHistory } = useWorkflowHistory(workflowId, runId)
  const terminateWorkflow = useTerminateWorkflow()
  // The Temporal UI link needs the namespace the API uses.
  const { data: health } = useQuery<SystemHealth>({
    queryKey: ['health'],
    queryFn: () => apiFetchJson<SystemHealth>('/health')
  })
  const namespace = health?.temporal?.namespace || 'default'

  // While a run is open, each new answer about it brings its history too; no answer (the API is down,
  // the tab is hidden, the run has stopped), no request. The history is also out of date when the run
  // stops, and when the next daily run takes over (a new run id). Then load it again; if that fails,
  // the next answer about the run brings another try.
  const isOpen = !!workflow && isOpenRun(workflow.status)
  const runState = workflow && `${workflow.runId} ${isOpen ? 'open' : 'stopped'}`
  const lastRunState = useRef(runState)
  const outdatedHistory = useRef(-1) // when the history that is out of date was loaded (0: never)
  const lastRunAnswer = useRef<number>(undefined) // when the last answer about the run came
  useEffect(() => {
    lastRunState.current ??= runState
    if (!runState || !historyAnswered) return
    const isNewAnswer = lastRunAnswer.current !== undefined && lastRunAnswer.current !== runLoadedAt
    lastRunAnswer.current = runLoadedAt
    // Not fresh: older than the run's answer, or from before the computer's clock was set back.
    const isFresh = Math.abs(runLoadedAt - historyLoadedAt) <= FRESH_MS
    if (lastRunState.current !== runState) {
      lastRunState.current = runState
      outdatedHistory.current = historyLoadedAt
      loadHistory()
    } else if (outdatedHistory.current === historyLoadedAt || (isOpen && isNewAnswer && !isFresh)) {
      loadHistory({ cancelRefetch: false }) // a slow answer may still be on its way
    }
  }, [runState, isOpen, runLoadedAt, historyAnswered, historyLoadedAt, loadHistory])

  const handleTerminate = async () => {
    try {
      await terminateWorkflow.mutateAsync({
        workflowId,
        runId: runToEnd,
        reason: 'Terminated via UI'
      })
      toast.success('Workflow terminated successfully')
      setRunToEnd(undefined)
    } catch (error) {
      toast.error(`Failed to terminate workflow: ${(error as Error).message}`)
    }
  }

  if (workflowLoading || !historyAnswered) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-muted-foreground">Loading workflow details...</div>
      </div>
    )
  }

  if (!workflow) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-muted-foreground">Workflow not found</div>
      </div>
    )
  }

  // An API from before AUD-API-33 answers with the newest run, whichever run was asked for.
  if (runId && workflow.runId !== runId) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 h-full text-center text-muted-foreground">
        <p>This run cannot be shown: the API answered with another run of the same workflow. Update the RepoSwarm API.</p>
        <Link href={`/workflows/${encodeURIComponent(workflowId)}`} className="text-primary hover:underline">Open the newest run</Link>
      </div>
    )
  }

  const isRunning = workflow.status === 'Running'
  const isSingleInvestigation = workflow.type === 'InvestigateSingleRepoWorkflow'
  const duration = runDuration(workflow)

  return (
    // break-words: a long word (a queue name, an error) breaks instead of widening the page
    <div className="space-y-6 break-words">
      {/* Header */}
      <div className="bg-card rounded-lg border border-border p-6">
        <div className="flex flex-wrap items-center gap-4 mb-4">
          <button
            onClick={() => router.push('/workflows')}
            className="p-2 hover:bg-accent rounded-lg transition-colors"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1 basis-60">
            <h1 className="text-lg sm:text-2xl font-semibold font-mono">{workflow.workflowId}</h1>
            <div className="flex items-center gap-4 mt-2 flex-wrap">
              <StatusBadge status={workflow.status} />
              {workflow.stale && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30">
                  STALE
                </span>
              )}
              <span className="text-sm text-muted-foreground">
                {workflowTypeLabel(workflow.type)} workflow
              </span>
            </div>
          </div>
          {isRunning && (
            <button
              onClick={() => setRunToEnd(workflow.runId)}
              className="px-4 py-2 bg-red-500/10 text-red-500 rounded-lg hover:bg-red-500/20 transition-colors flex items-center gap-2"
            >
              <StopCircle className="h-4 w-4" />
              Terminate
            </button>
          )}
          <a
            href={`http://${typeof window !== 'undefined' ? window.location.hostname : 'localhost'}:8233/namespaces/${encodeURIComponent(namespace)}/workflows/${encodeURIComponent(workflow.workflowId)}/${encodeURIComponent(workflow.runId)}`}
            title="Opens Temporal's own UI on this host, port 8233 (a local install)"
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2 bg-accent text-muted-foreground rounded-lg hover:bg-accent/80 hover:text-accent-foreground transition-colors flex items-center gap-2 text-sm"
          >
            <ExternalLink className="h-4 w-4" />
            Temporal UI
          </a>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6">
          <div>
            <p className="text-sm text-muted-foreground">Start Time</p>
            <p className="font-medium">{formatDate(workflow.startTime)}</p>
            {isRunning && (
              <p className="text-xs text-muted-foreground mt-0.5">started {workflow.startedAgo}</p>
            )}
          </div>
          {workflow.closeTime && (
            <div>
              <p className="text-sm text-muted-foreground">End Time</p>
              <p className="font-medium">{formatDate(workflow.closeTime)}</p>
            </div>
          )}
          {duration !== undefined && (
            <div>
              <p className="text-sm text-muted-foreground">Duration</p>
              <p className="font-medium">{formatDuration(duration)}</p>
            </div>
          )}
          <div>
            <p className="text-sm text-muted-foreground">Task Queue</p>
            <p className="font-medium">{workflow.taskQueueName}</p>
          </div>
        </div>
      </div>

      {/* Error Summary — shown when workflow has failure info */}
      {(workflow.failure?.message || (history?.events ?? []).some(e => isErrorEvent(e.eventType))) && (() => {
        const errorEvents = (history?.events ?? []).filter(e => isErrorEvent(e.eventType))
        const causeMsg = workflow.failure?.cause?.message
        const showCause = causeMsg && causeMsg !== workflow.failure?.message
        return (
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-6">
            <div className="flex items-start gap-3 mb-4">
              <AlertTriangle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
              <h2 className="text-lg font-semibold text-red-400">Workflow Error</h2>
            </div>

            {workflow.failure?.message && (
              <div className="mb-3">
                <p className="text-sm text-muted-foreground mb-1">Message</p>
                <p className="text-sm text-red-300 font-mono break-all">{workflow.failure.message}</p>
              </div>
            )}

            {showCause && (
              <div className="mb-3">
                <p className="text-sm text-muted-foreground mb-1">Cause</p>
                <p className="text-sm text-red-300 font-mono break-all">{causeMsg}</p>
              </div>
            )}

            {workflow.failure?.source && (
              <div className="mb-3">
                <p className="text-sm text-muted-foreground mb-1">Source</p>
                <p className="text-sm text-red-300 font-mono">{workflow.failure.source}</p>
              </div>
            )}

            {errorEvents.length > 0 && (
              <div className="mb-3">
                <p className="text-sm text-red-400">
                  {errorEvents.length} failed or timed-out event{errorEvents.length !== 1 ? 's' : ''} in history
                </p>
              </div>
            )}

            {workflow.failure?.stackTrace && (
              <div>
                <button
                  onClick={() => setShowStackTrace(prev => !prev)}
                  className="flex items-center gap-1.5 text-sm text-red-400 hover:text-red-300 transition-colors"
                >
                  {showStackTrace ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                  {showStackTrace ? 'Hide' : 'Show'} stack trace
                </button>
                {showStackTrace && (
                  <pre className="mt-2 bg-background/50 border border-red-500/20 rounded-lg p-4 text-xs text-red-300 font-mono overflow-auto max-h-64 whitespace-pre-wrap break-all">
                    {workflow.failure.stackTrace}
                  </pre>
                )}
              </div>
            )}
          </div>
        )
      })()}

      {/* Investigation Progress — only for single-repo investigation workflows */}
      {isSingleInvestigation && (
        <InvestigationProgress workflowId={workflow.workflowId} runId={runId} isRunning={isRunning} />
      )}

      {/* Activity Gantt — shows all activities with timeline bars */}
      {history?.events && history.events.length > 0 && (
        <ActivityGantt events={history.events} isOpen={isOpen} now={Math.max(runLoadedAt, historyLoadedAt)} closeTime={workflow.closeTime} />
      )}

      {/* Input/Output */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-card rounded-lg border border-border p-6">
          <h2 className="text-lg font-semibold mb-4">Input</h2>
          <div className="bg-background p-4 rounded-lg border border-border overflow-auto max-h-96">
            <JsonViewer data={workflow.input} defaultExpanded />
          </div>
        </div>
        <div className="bg-card rounded-lg border border-border p-6">
          <h2 className="text-lg font-semibold mb-4">Output</h2>
          <div className="bg-background p-4 rounded-lg border border-border overflow-auto max-h-96">
            <JsonViewer data={workflow.result || workflow.memo} defaultExpanded />
          </div>
        </div>
      </div>

      {/* Event History */}
      <div className="bg-card rounded-lg border border-border p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Event History</h2>
          {(() => {
            const errorCount = (history?.events ?? []).filter(e => isErrorEvent(e.eventType)).length
            return errorCount > 0 ? (
              <button
                onClick={() => setShowErrorsOnly(prev => !prev)}
                className={cn(
                  'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm border transition-colors',
                  showErrorsOnly
                    ? 'bg-red-500/20 text-red-400 border-red-500/40 hover:bg-red-500/30'
                    : 'bg-accent text-muted-foreground border-border hover:text-accent-foreground'
                )}
              >
                <Filter className="h-3.5 w-3.5" />
                Show errors only
                <span className={cn(
                  'ml-1 px-1.5 py-0.5 rounded-full text-xs font-medium',
                  showErrorsOnly ? 'bg-red-500/30 text-red-300' : 'bg-muted text-muted-foreground'
                )}>
                  {errorCount}
                </span>
              </button>
            ) : null
          })()}
        </div>
        <div className="space-y-2">
          {/* The key is the place in the history: ids can repeat ([truncated]). */}
          {(history?.events ?? []).map((event, place) => ({ event, place }))
            .filter(({ event }) => !showErrorsOnly || isErrorEvent(event.eventType))
            .map(({ event, place }, index, arr) => (
            <TimelineEvent
              key={place}
              event={event}
              isLast={index === arr.length - 1}
            />
          ))}
        </div>
      </div>

      {/* Terminate Modal */}
      <TriggerModal
        isOpen={runToEnd === workflow.runId}
        onClose={() => setRunToEnd(undefined)}
        onConfirm={handleTerminate}
        title="Terminate Workflow"
        description="Are you sure you want to terminate this workflow? This action cannot be undone."
        confirmText="Terminate"
        isLoading={terminateWorkflow.isPending}
      />
    </div>
  )
}
