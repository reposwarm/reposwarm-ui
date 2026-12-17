import { useMutation, useQueryClient } from '@tanstack/react-query'
import { TriggerRequest } from '@/lib/types'
import { apiFetchJson } from '@/lib/api'
import toast from 'react-hot-toast'

// What the API answers to a start (202). A run of picked repos is one run
// per repo: mode 'per_repo', with the outcome of each.
interface StartAnswer {
  warnings?: string[]
  mode?: 'per_repo'
  started?: number
  runs?: { repo: string; status: string; error?: string }[]
}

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
        const notStarted = answer.runs.filter(run => run.status !== 'started')
        if (notStarted.length) {
          toast.error(`Not started: ${notStarted.map(run => run.error || `${run.repo} (${run.status})`).join('; ')}`)
        }
      } else {
        toast.success('Daily investigation started')
      }
      showWarnings(answer)
      queryClient.invalidateQueries({ queryKey: ['workflows'] })
    },
    onError: (error: Error) => toast.error(`Failed to trigger: ${error.message}`)
  })
}
