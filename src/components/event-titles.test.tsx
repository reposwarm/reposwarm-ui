import { expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { TimelineEvent } from './TimelineEvent'
import { ActivityGantt } from './ActivityGantt'

const event = (eventType: string, details: object = {}, eventId = '1') =>
  ({ eventId, eventTime: '2026-12-25T10:00:00Z', eventType, details })

it.each([
  // As Temporal's HTTP API sends them.
  ['EVENT_TYPE_ACTIVITY_TASK_COMPLETED', 'Activity Task Completed'],
  ['EVENT_TYPE_START_CHILD_WORKFLOW_EXECUTION_INITIATED', 'Start Child Workflow Execution Initiated'],
  ['EVENT_TYPE_WORKFLOW_EXECUTION_CONTINUED_AS_NEW', 'Workflow Execution Continued As New'],
  // The older form, and what cannot be read.
  ['ActivityTaskTimedOut', 'Activity Task Timed Out'],
  ['[truncated]', '[truncated]'],
])('Event History: %s reads "%s"', (type, title) => {
  render(<TimelineEvent event={event(type)} />)
  expect(screen.getByRole('heading').textContent).toBe(title)
})

it.each([
  ['EVENT_TYPE_ACTIVITY_TASK_SCHEDULED', 'EVENT_TYPE_ACTIVITY_TASK_TIMED_OUT'],
  ['ActivityTaskScheduled', 'ActivityTaskTimedOut'],
])('Activities: an opened activity lists its events by their last words (%s)', (scheduled, timedOut) => {
  render(<ActivityGantt events={[
    event(scheduled, { activityType: { name: 'clone' } }, '5'),
    event(timedOut, { scheduledEventId: '5' }, '7'),
  ]} />)
  fireEvent.click(screen.getByText('Clone'))
  expect(screen.getByText('#5').nextElementSibling!.textContent).toBe('Scheduled')
  expect(screen.getByText('#7').nextElementSibling!.textContent).toBe('Timed Out')
})
