import { WorkflowEvent } from '@/lib/types'

// Temporal's HTTP API shows a payload as the JSON value itself or as
// { metadata, data: base64 }.
function decodePayload(payload: any): any {
  if (payload && typeof payload.data === 'string' && payload.metadata) {
    try {
      const bytes = Uint8Array.from(atob(payload.data), (c) => c.charCodeAt(0))
      return JSON.parse(new TextDecoder().decode(bytes))
    } catch {
      return undefined
    }
  }
  return payload
}

/**
 * The repo name a run saves its docs under: `repo_name` of the run input,
 * read from the first history event. The workflow id does not always hold it
 * (a run started by URL has the URL in its id). Null when the input has none.
 */
export function repoNameFromHistory(events: WorkflowEvent[]): string | null {
  const input = decodePayload(events[0]?.details?.input?.payloads?.[0])
  return typeof input?.repo_name === 'string' && input.repo_name ? input.repo_name : null
}

// The API puts a name in a workflow id with these characters turned to '_'.
// eslint-disable-next-line no-control-regex -- matching control characters is the point
const idSafe = (name: string) => name.replace(/[/\\%?#\u0000-\u001f\u007f]/g, '_')

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * True when `workflowId` is a single-repo run of the repo named `repoName`:
 * investigate-single-<name>-<seconds> (the API), investigate-single-repo-<name>
 * (the worker's daily child) or investigate-single-repo-<name>-<8 hex> (the
 * worker's client). The whole name must match: a run of `reposwarm-api` is not
 * a run of `api`.
 * shortcut: a run started by URL has the URL in its id and matches no name;
 * upgrade when the workflow list sends the run's repo name.
 */
export function isRunOfRepo(workflowId: string, repoName: string): boolean {
  const name = escapeRegExp(idSafe(repoName))
  return new RegExp(`^investigate-single-(${name}-\\d{9,}|repo-${name}(-[0-9a-f]{8})?)$`).test(workflowId)
}

/**
 * The repo name in the id of a single-repo run (the three forms above); null for any other id.
 * shortcut: the id is all there is to go by, so a repo of the daily run whose own name ends in
 * -<8 hex digits> or -<9 or more digits> is misread; upgrade when the workflow list sends the run's repo name.
 */
export function repoNameFromId(workflowId: string): string | null {
  const byApi = /^investigate-single-(.+)-\d{9,}$/.exec(workflowId)
  const byWorker = /^investigate-single-repo-(.+?)(-[0-9a-f]{8})?$/.exec(workflowId)
  const other = /^investigate-single-(.+)$/.exec(workflowId)
  return (byApi ?? byWorker ?? other)?.[1] ?? null
}
