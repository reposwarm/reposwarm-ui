import { useMutation, useQueryClient } from '@tanstack/react-query'
import { TriggerRequest } from '@/lib/types'
import { apiFetchJson } from '@/lib/api'
import toast from 'react-hot-toast'

// What the API answers to a start (202). A run of picked repos is one run
// per repo: mode 'per_repo', with the outcome of each. mayExist: the API could
// not tell whether that run started, or knows a duplicate of it is open.
interface StartAnswer {
  warnings?: string[]
  mode?: 'per_repo'
  started?: number
  runs?: StartedRun[]
}

interface StartedRun {
  repo: string
  status: string
  error?: string
  mayExist?: boolean
}

const listRuns = (runs: StartedRun[]) => runs.map(run => `${run.repo}: ${run.error || run.status}`).join('; ')

function showWarnings(answer: StartAnswer) {
  for (const warning of answer.warnings ?? []) toast(warning)
}

export function useTriggerSingle() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (request: TriggerRequest) =>
      apiFetchJson<StartAnswer>('/investigate/single', { method: 'POST', body: JSON.stringify(request) }),
    // The answer holds no repo name: name the one that was sent.
    onSuccess: (answer, request) => {
      toast.success(`Investigation started for ${request.repoName || 'repo'}`)
      showWarnings(answer)
      queryClient.invalidateQueries({ queryKey: ['workflows'] })
    },
    onError: (error: Error) => toast.error(`Failed to trigger: ${error.message}`)
  })
}

export function useTriggerDaily() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (request?: TriggerRequest) =>
      apiFetchJson<StartAnswer>('/investigate/daily', { method: 'POST', body: JSON.stringify(request || {}) }),
    onSuccess: (answer) => {
      if (answer.mode === 'per_repo' && answer.runs) {
        toast.success(`${answer.started} of ${answer.runs.length} investigations started`)
        const failed = answer.runs.filter(run => run.status !== 'started')
        const mayHaveStarted = failed.filter(run => run.mayExist)
        const notStarted = failed.filter(run => !run.mayExist)
        if (mayHaveStarted.length) toast.error(`May have started: ${listRuns(mayHaveStarted)}`)
        if (notStarted.length) toast.error(`Not started: ${listRuns(notStarted)}`)
      } else {
        toast.success('Daily investigation started')
      }
      showWarnings(answer)
      queryClient.invalidateQueries({ queryKey: ['workflows'] })
    },
    onError: (error: Error) => toast.error(`Failed to trigger: ${error.message}`)
  })
}
