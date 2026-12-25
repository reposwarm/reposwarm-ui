import { expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ActivityGantt } from './ActivityGantt'

const time = '2026-12-25T10:00:00Z'

// The API sends the long names; the short ones are Temporal's older spelling.
it.each([
  ['EVENT_TYPE_ACTIVITY_TASK_SCHEDULED', 'EVENT_TYPE_ACTIVITY_TASK_TIMED_OUT', 'Timed Out'],
  ['ActivityTaskScheduled', 'ActivityTaskTimedOut', 'Timed Out'],
  ['EVENT_TYPE_ACTIVITY_TASK_SCHEDULED', 'EVENT_TYPE_ACTIVITY_TASK_FAILED', 'Failed'],
  ['ActivityTaskScheduled', 'ActivityTaskFailed', 'Failed'],
])('an activity ended by %s, %s shows that line in red, and why', (scheduled, ended, title) => {
  render(<ActivityGantt events={[
    { eventId: '1', eventTime: time, eventType: scheduled, details: { activityType: { name: 'clone' } } },
    { eventId: '2', eventTime: time, eventType: ended, details: {
      scheduledEventId: '1',
      failure: { message: 'activity StartToClose timeout', cause: { message: 'worker lost' } },
    } },
  ]} />)
  fireEvent.click(screen.getByText('Clone'))
  expect(screen.getByText(title).className).toContain('text-red-400')
  expect(screen.getByText('Scheduled').className).not.toContain('text-red-400')
  expect(screen.getByText('activity StartToClose timeout')).toBeTruthy()
  expect(screen.getByText('Cause: worker lost')).toBeTruthy()
})
