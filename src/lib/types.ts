// The words the API sends (reposwarm-api/src/services/temporal.ts:24-29).
export type WorkflowStatus = 'Running' | 'Completed' | 'Failed' | 'Terminated' | 'Timed_out' | 'Canceled' | 'Continued_as_new'
// Temporal's workflow type names: the API sends them as they are.
export type WorkflowType = 'InvestigateSingleRepoWorkflow' | 'InvestigateReposWorkflow'

export interface WorkflowExecution {
  workflowId: string
  runId: string
  // A WorkflowType, or the name of any other workflow in the namespace.
  type: string
  status: WorkflowStatus
  startTime: string
  closeTime?: string
  taskQueueName: string
  input?: any
  result?: any
  memo?: Record<string, any>
  stale: boolean
  startedAgo: string
  failure?: {
    message: string
    source?: string
    stackTrace?: string
    cause?: any
  }
}

export interface WorkflowHistory {
  events: WorkflowEvent[]
}

export interface WorkflowEvent {
  eventId: string
  eventTime: string
  eventType: string
  details?: any
}

export interface EcsServiceInfo {
  name: string
  displayName: string
  desired: number
  running: number
  pending: number
  status: string
  cpu: number
  memory: number
  arch: string
  lastDeployment?: string
  deploymentStatus?: string
}

export interface InfrastructureData {
  services: EcsServiceInfo[]
  source: 'ecs' | 'unavailable' | 'error'
  error?: string
}

export interface Repository {
  name: string
  url: string
  // The API's label for the URL's host (GitHub, GitLab, Bitbucket, AzureDevOps,
  // CodeCommit, Git) or the caller's own text; read it through sourceOf (lib/source.ts).
  source?: unknown
  lastAnalyzed?: string
  lastCommit?: string
  enabled: boolean
  status?: 'active' | 'inactive' | 'error'
  architectureDoc?: string
  hasDocs?: boolean
}

export interface TriggerRequest {
  repoName?: string
  repos?: string[]
  chunkSize?: number
  model?: string
}

export interface DashboardStats {
  totalRepos: number
  activeRuns: number
  completedToday: number
  failedToday: number
  // Set when there may be older runs that are not counted: how many were.
  newestRuns?: number
}

export interface SystemHealth {
  temporal: {
    connected: boolean
    namespace: string
    taskQueue: string
  }
  worker: {
    connected: boolean
    // null when the status is unknown
    count: number | null
    // 'healthy', 'stopped' or 'unknown'; absent from an API built before 2026-12-16
    status?: string
  }
  dynamodb?: {
    connected: boolean
  }
  api: 'healthy' | 'degraded' | 'error'
}

export interface RepoSwarmConfig {
  defaultModel: string
  chunkSize: number
  sleepDuration: number
  parallelLimit: number
  tokenLimit: number
  scheduleExpression: string
}