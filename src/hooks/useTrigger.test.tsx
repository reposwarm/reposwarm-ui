import { describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import toast from 'react-hot-toast'
import { useTriggerDaily, useTriggerSingle } from './useTrigger'

vi.mock('react-hot-toast', () => {
  const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() })
  return { default: toast }
})

const mockFetch = global.fetch as ReturnType<typeof vi.fn>

function answer(data: unknown, status = 202) {
  mockFetch.mockResolvedValue(
    new Response(JSON.stringify({ data }), { status, headers: { 'Content-Type': 'application/json' } })
  )
}

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
)

describe('useTriggerSingle toast', () => {
  // The 202 answer has workflowId, runId, status, ignored, warnings: no repo
  // name (reposwarm-api/src/routes/investigate.ts:687-692).
  async function start(repoName: string, data: object) {
    answer(data)
    const { result } = renderHook(() => useTriggerSingle(), { wrapper })
    result.current.mutate({ repoName })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
  }

  it.each([
    ['a plain name', 'repo-a'],
    ['a name holding -', 'my-repo-2'],
    ['a URL', 'https://github.com/o/r'],
  ])('names the repo that was sent: %s', async (_case, repoName) => {
    await start(repoName, { workflowId: 'investigate-single-x-1797500000', runId: 'r1', status: 'started' })
    expect(toast.success).toHaveBeenCalledWith(`Investigation started for ${repoName}`)
  })

  it('shows the warnings of the answer', async () => {
    await start('repo-a', { workflowId: 'w1', status: 'started', warnings: ['model x is not offered; the worker default is used'] })
    expect(toast).toHaveBeenCalledWith('model x is not offered; the worker default is used')
  })

  it('shows no warning when the answer has none', async () => {
    await start('repo-a', { workflowId: 'w1', status: 'started' })
    expect(toast).not.toHaveBeenCalled()
  })
})

describe('useTriggerDaily toast', () => {
  async function start(request: object | undefined, data: object) {
    answer(data)
    const { result } = renderHook(() => useTriggerDaily(), { wrapper })
    result.current.mutate(request)
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
  }

  // With repos the answer is mode per_repo, started, and one entry per repo
  // (reposwarm-api/src/routes/investigate.ts:756-765).
  it('says how many of the picked repos started, and names the ones that did not', async () => {
    await start({ repos: ['a', 'b', 'c'] }, {
      status: 'started', mode: 'per_repo', started: 1,
      runs: [
        { repo: 'a', status: 'started', workflowId: 'investigate-single-a-1797500000' },
        { repo: 'b', status: 'already_running', error: "an investigation of 'b' is already running (investigate-single-b-1797400000)" },
        { repo: 'c', status: 'rejected', error: "repo_url is required: no repo named 'c' is registered" },
      ],
    })
    expect(toast.success).toHaveBeenCalledWith('1 of 3 investigations started')
    expect(toast.error).toHaveBeenCalledWith(
      "Not started: b: an investigation of 'b' is already running (investigate-single-b-1797400000); " +
      "c: repo_url is required: no repo named 'c' is registered"
    )
  })

  it('shows no error when every picked repo started', async () => {
    await start({ repos: ['a', 'b'] }, {
      status: 'started', mode: 'per_repo', started: 2,
      runs: [{ repo: 'a', status: 'started' }, { repo: 'b', status: 'started' }],
    })
    expect(toast.success).toHaveBeenCalledWith('2 of 2 investigations started')
    expect(toast.error).not.toHaveBeenCalled()
  })

  // A failed entry always has an error text, and that text holds no repo name
  // (reposwarm-api/src/routes/investigate.ts:747).
  it('names a repo whose run failed with the API error text', async () => {
    await start({ repos: ['a', 'b'] }, {
      status: 'started', mode: 'per_repo', started: 1,
      runs: [
        { repo: 'a', status: 'started' },
        { repo: 'b', status: 'failed', error: 'could not start the run (workflow service error); retry this repo' },
      ],
    })
    expect(toast.error).toHaveBeenCalledWith(
      'Not started: b: could not start the run (workflow service error); retry this repo'
    )
  })

  it('names a repo whose run failed with no error text', async () => {
    await start({ repos: ['a', 'b'] }, {
      status: 'started', mode: 'per_repo', started: 1,
      runs: [{ repo: 'a', status: 'started' }, { repo: 'b', status: 'failed' }],
    })
    expect(toast.error).toHaveBeenCalledWith('Not started: b: failed')
  })

  // mayExist: the API could not tell whether the run started, or knows a
  // duplicate is open (reposwarm-api/src/routes/investigate.ts:746-747).
  it('lists a mayExist entry under "May have started", not under "Not started"', async () => {
    await start({ repos: ['a', 'b', 'c'] }, {
      status: 'started', mode: 'per_repo', started: 1,
      runs: [
        { repo: 'a', status: 'started' },
        { repo: 'b', status: 'failed', mayExist: true, error: 'The workflow service (Temporal) did not answer in time; the run may have started. Check the workflow list before you try again.' },
        { repo: 'c', status: 'failed', error: 'could not start the run (workflow service error); retry this repo' },
      ],
    })
    expect(toast.error).toHaveBeenCalledWith(
      'May have started: b: The workflow service (Temporal) did not answer in time; the run may have started. Check the workflow list before you try again.'
    )
    expect(toast.error).toHaveBeenCalledWith(
      'Not started: c: could not start the run (workflow service error); retry this repo'
    )
  })

  it('shows no "Not started" toast when the only failed entry is mayExist', async () => {
    await start({ repos: ['a', 'b'] }, {
      status: 'started', mode: 'per_repo', started: 1,
      runs: [{ repo: 'a', status: 'started' }, { repo: 'b', status: 'failed', mayExist: true, error: 'a duplicate run may be open' }],
    })
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(toast.error).toHaveBeenCalledWith('May have started: b: a duplicate run may be open')
  })

  // Without repos it is the one batch run (reposwarm-api/src/routes/investigate.ts:812-820).
  it('keeps the batch text for the daily run of all repos', async () => {
    await start(undefined, { workflowId: 'investigate-daily-1797500000000', runId: 'r1', status: 'started', sleepHours: 24, chunkSize: 10, force: false })
    expect(toast.success).toHaveBeenCalledWith('Daily investigation started')
  })

  it('shows the warnings of the answer', async () => {
    await start(undefined, { workflowId: 'w', status: 'started', warnings: ['model x is not offered'] })
    expect(toast).toHaveBeenCalledWith('model x is not offered')
  })
})
