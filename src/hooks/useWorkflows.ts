import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { WorkflowExecution, WorkflowHistory } from '@/lib/types'
import { apiFetchJson } from '@/lib/api'

interface WorkflowsResponse {
  executions: WorkflowExecution[]
  nextPageToken?: string
}

export function useWorkflows(pageSize = 25, pageToken?: string, options?: { enrichFailed?: boolean }) {
  return useQuery<WorkflowsResponse>({
    queryKey: ['workflows', pageSize, pageToken, options?.enrichFailed],
    queryFn: () => {
      const params = new URLSearchParams({
        pageSize: pageSize.toString(),
        ...(pageToken && { pageToken }),
        ...(options?.enrichFailed && { enrichFailed: 'true' })
      })
      return apiFetchJson<WorkflowsResponse>(`/workflows?${params}`)
    }
  })
}

export function useWorkflow(workflowId: string, runId?: string) {
  return useQuery<WorkflowExecution>({
    queryKey: ['workflow', workflowId, runId],
    queryFn: () => {
      const params = runId ? `?runId=${encodeURIComponent(runId)}` : ''
      return apiFetchJson<WorkflowExecution>(`/workflows/${encodeURIComponent(workflowId)}${params}`)
    },
    enabled: !!workflowId
  })
}

export function useWorkflowHistory(workflowId: string, runId?: string, refetchInterval?: number | false) {
  return useQuery<WorkflowHistory>({
    queryKey: ['workflow-history', workflowId, runId],
    queryFn: () => {
      const params = runId ? `?runId=${encodeURIComponent(runId)}` : ''
      return apiFetchJson<WorkflowHistory>(`/workflows/${encodeURIComponent(workflowId)}/history${params}`)
    },
    enabled: !!workflowId,
    refetchInterval: refetchInterval ?? false,
  })
}

export function useTerminateWorkflow() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ workflowId, runId, reason }: {
      workflowId: string
      runId?: string
      reason?: string
    }) => apiFetchJson(`/workflows/${encodeURIComponent(workflowId)}/terminate`, {
      method: 'POST',
      body: JSON.stringify({ runId, reason })
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workflows'] })
      queryClient.invalidateQueries({ queryKey: ['workflow'] })
      // The run page loads the history itself when it sees the run stop.
      queryClient.invalidateQueries({ queryKey: ['workflow-history'], refetchType: 'none' })
    }
  })
}
