import { describe, expect, it } from 'vitest'
import { repoNameFromId } from './run-repo'

describe('repoNameFromId', () => {
  it.each([
    ['a run the API started', 'investigate-single-payments-1797500000', 'payments'],
    ["the worker's daily child", 'investigate-single-repo-payments', 'payments'],
    ["the worker client's run", 'investigate-single-repo-payments-0a1b2c3d', 'payments'],
    ['a repo named repo-x, started by the API', 'investigate-single-repo-x-1797500000', 'repo-x'],
    ['a repo named repo-x, daily child', 'investigate-single-repo-repo-x', 'repo-x'],
    ['a name with dashes and digits', 'investigate-single-app-2-1797500000', 'app-2'],
    ['an id with no time in it', 'investigate-single-payments', 'payments'],
    ['a daily run', 'investigate-daily-1797500000000', null],
    ['any other workflow', 'some-other-workflow', null],
  ])('%s', (_case, id, name) => {
    expect(repoNameFromId(id)).toBe(name)
  })
})
