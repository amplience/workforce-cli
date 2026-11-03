import {describe, expect, it, vi} from 'vitest'

import type {FlowRun, FlowRunEvent} from '../../../../types/flows.js'

import {CORRELATION_ID_FIELD} from './webhooks.service.js'
import {createRunTracker, extractCorrelationId} from './webhooks.tracker.service.js'

const START = 10_000_000

function makeRun(id: string, status = 'RUNNING', createdAt = START): FlowRun {
  const createdDate = new Date(createdAt).toISOString()
  return {attributes: [], createdDate, id, label: id, status, tags: [], updatedDate: createdDate}
}

function makeEvent(fields: Partial<FlowRunEvent>): FlowRunEvent {
  return {__typename: 'ContentFlowRunActionInvokeEvent', createdDate: '', eventId: 'e', sequence: 1, ...fields}
}

function triggerEvent(correlationId: string): FlowRunEvent {
  return makeEvent({messages: JSON.stringify({trigger: {payload: {[CORRELATION_ID_FIELD]: correlationId}}})})
}

function arrange(initialRuns: FlowRun[] = [], eventsByRun: Record<string, FlowRunEvent[]> = {}) {
  let time = START
  let runs = initialRuns
  const fetchEvents = vi.fn(async (runIds: string[]) => new Map(runIds.map((id) => [id, eventsByRun[id] ?? []])))
  const fetchRun = vi.fn(async (runId: string) => runs.find((run) => run.id === runId) as FlowRun | undefined)
  const tracker = createRunTracker({
    fetchEvents,
    fetchRun,
    fetchRuns: async () => runs,
    now: () => time,
  })

  return {
    advance(ms: number) {
      time += ms
    },
    fetchEvents,
    fetchRun,
    setRuns(next: FlowRun[]) {
      runs = next
    },
    tracker,
  }
}

describe('webhooks run tracking', () => {
  describe('extractCorrelationId', () => {
    it('finds the id in the nested trigger payload of an invoke event', () => {
      expect(extractCorrelationId([triggerEvent('abc')])).toBe('abc')
    })

    it('finds the id in the in and out messages of a result event', () => {
      const inMessages = JSON.stringify({in: {data: {[CORRELATION_ID_FIELD]: 'in-id'}}})
      const outMessages = JSON.stringify([{data: {[CORRELATION_ID_FIELD]: 'out-id'}, port: 'out'}])

      expect(extractCorrelationId([makeEvent({inMessages})])).toBe('in-id')
      expect(extractCorrelationId([makeEvent({outMessages})])).toBe('out-id')
    })

    it('returns the first id found across events', () => {
      expect(extractCorrelationId([makeEvent({messages: '{}'}), triggerEvent('first'), triggerEvent('second')])).toBe(
        'first',
      )
    })

    it('returns undefined when there is no id, or the messages are not JSON', () => {
      expect(extractCorrelationId([])).toBeUndefined()
      expect(extractCorrelationId([makeEvent({messages: 'not json'})])).toBeUndefined()
      expect(
        extractCorrelationId([makeEvent({messages: JSON.stringify({trigger: {payload: {a: 1}}})})]),
      ).toBeUndefined()
    })

    it('ignores an id that is not a string', () => {
      expect(extractCorrelationId([makeEvent({messages: JSON.stringify({[CORRELATION_ID_FIELD]: 5})})])).toBeUndefined()
    })
  })

  describe('run tracker', () => {
    it('counts a sent webhook as active until its run is found, then until that run finishes', async () => {
      const {setRuns, tracker} = arrange([], {'run-1': [triggerEvent('id-1')]})

      tracker.track('id-1', 'line 1')
      expect(tracker.activeCount()).toBe(1)

      setRuns([makeRun('run-1', 'RUNNING')])
      await tracker.refresh()
      expect(tracker.activeCount()).toBe(1)

      setRuns([makeRun('run-1', 'COMPLETE')])
      await tracker.refresh()
      expect(tracker.activeCount()).toBe(0)
    })

    it('matches the run that carries the correlation id and ignores the others', async () => {
      const {tracker} = arrange([makeRun('run-a'), makeRun('run-b')], {
        'run-a': [triggerEvent('someone-else')],
        'run-b': [triggerEvent('id-1')],
      })

      tracker.track('id-1', 'line 1')
      await tracker.refresh()

      expect(tracker.activeCount()).toBe(1)
      expect(tracker.expireStale(0)).toEqual([])
    })

    it('does not hold a slot for a run that is already finished when found', async () => {
      const {tracker} = arrange([makeRun('run-1', 'FAILED')], {'run-1': [triggerEvent('id-1')]})

      tracker.track('id-1', 'line 1')
      await tracker.refresh()

      expect(tracker.activeCount()).toBe(0)
    })

    it.each(['ABORTED', 'COMPLETE', 'EXPIRED', 'FAILED', 'PAUSED'])('treats %s as finished', async (status) => {
      const {tracker} = arrange([makeRun('run-1', status)], {'run-1': [triggerEvent('id-1')]})

      tracker.track('id-1', 'line 1')
      await tracker.refresh()

      expect(tracker.activeCount()).toBe(0)
    })

    it('does not fetch events again for a run it has already matched', async () => {
      const {fetchEvents, tracker} = arrange([makeRun('run-1')], {'run-1': [triggerEvent('id-1')]})

      tracker.track('id-1', 'line 1')
      await tracker.refresh()
      tracker.track('id-2', 'line 2')
      await tracker.refresh()

      expect(fetchEvents).toHaveBeenCalledTimes(1)
    })

    it('does not fetch events when nothing is waiting to be matched', async () => {
      const {fetchEvents, tracker} = arrange([makeRun('run-1')])

      await tracker.refresh()

      expect(fetchEvents).not.toHaveBeenCalled()
    })

    it('skips runs created well before tracking began', async () => {
      const {fetchEvents, tracker} = arrange([makeRun('old', 'RUNNING', START - 10 * 60_000)])

      tracker.track('id-1', 'line 1')
      await tracker.refresh()

      expect(fetchEvents).not.toHaveBeenCalled()
    })

    it('fetches run events in batches of five and stops once everything is matched', async () => {
      const runs = Array.from({length: 7}, (_, index) => makeRun(`run-${index}`))
      const {fetchEvents, tracker} = arrange(runs, {'run-2': [triggerEvent('id-1')]})

      tracker.track('id-1', 'line 1')
      await tracker.refresh()

      expect(fetchEvents).toHaveBeenCalledTimes(1)
      expect(fetchEvents.mock.calls[0][0]).toEqual(['run-0', 'run-1', 'run-2', 'run-3', 'run-4'])

      tracker.track('id-2', 'line 2')
      await tracker.refresh()

      expect(fetchEvents.mock.calls[1][0]).toEqual(['run-0', 'run-1', 'run-3', 'run-4', 'run-5'])
      expect(fetchEvents.mock.calls[2][0]).toEqual(['run-6'])
    })

    it('looks up a matched run directly once it drops off the latest runs', async () => {
      const {fetchRun, setRuns, tracker} = arrange([makeRun('run-1')], {'run-1': [triggerEvent('id-1')]})

      tracker.track('id-1', 'line 1')
      await tracker.refresh()

      setRuns([])
      fetchRun.mockResolvedValueOnce(makeRun('run-1', 'COMPLETE'))
      await tracker.refresh()

      expect(fetchRun).toHaveBeenCalledWith('run-1')
      expect(tracker.activeCount()).toBe(0)
    })

    it('stops counting a matched run that can no longer be found', async () => {
      const {setRuns, tracker} = arrange([makeRun('run-1')], {'run-1': [triggerEvent('id-1')]})

      tracker.track('id-1', 'line 1')
      await tracker.refresh()

      setRuns([])
      await tracker.refresh()

      expect(tracker.activeCount()).toBe(0)
    })

    describe('run updates', () => {
      it('reports a run when it is matched and each time its status changes', async () => {
        const {setRuns, tracker} = arrange([makeRun('run-1', 'QUEUED')], {'run-1': [triggerEvent('id-1')]})

        tracker.track('id-1', 'line 1')

        expect(await tracker.refresh()).toEqual([{ref: 'line 1', runId: 'run-1', status: 'QUEUED'}])
        expect(await tracker.refresh()).toEqual([])

        setRuns([makeRun('run-1', 'RUNNING')])
        expect(await tracker.refresh()).toEqual([{ref: 'line 1', runId: 'run-1', status: 'RUNNING'}])

        setRuns([makeRun('run-1', 'COMPLETE')])
        expect(await tracker.refresh()).toEqual([{ref: 'line 1', runId: 'run-1', status: 'COMPLETE'}])
        expect(await tracker.refresh()).toEqual([])
      })

      it('reports a run that is already finished when it is matched', async () => {
        const {tracker} = arrange([makeRun('run-1', 'FAILED')], {'run-1': [triggerEvent('id-1')]})

        tracker.track('id-1', 'line 1')

        expect(await tracker.refresh()).toEqual([{ref: 'line 1', runId: 'run-1', status: 'FAILED'}])
      })
    })

    describe('resuming', () => {
      it('tracks a run that is already known without searching for it', async () => {
        const {fetchEvents, setRuns, tracker} = arrange([makeRun('run-1', 'RUNNING')])

        tracker.track('id-1', 'line 1', {runId: 'run-1', status: 'RUNNING'})
        expect(tracker.activeCount()).toBe(1)

        expect(await tracker.refresh()).toEqual([])
        setRuns([makeRun('run-1', 'COMPLETE')])
        expect(await tracker.refresh()).toEqual([{ref: 'line 1', runId: 'run-1', status: 'COMPLETE'}])
        expect(tracker.activeCount()).toBe(0)
        expect(fetchEvents).not.toHaveBeenCalled()
      })

      it('finds a run created before this session began when the webhook was sent earlier', async () => {
        const {tracker} = arrange([makeRun('old', 'RUNNING', START - 30 * 60_000)], {old: [triggerEvent('id-1')]})

        tracker.track('id-1', 'line 1', {since: START - 30 * 60_000})

        expect(await tracker.refresh()).toEqual([{ref: 'line 1', runId: 'old', status: 'RUNNING'}])
      })

      it('measures the wait for a run from when the webhook was sent', () => {
        const {tracker} = arrange()

        tracker.track('id-1', 'line 1', {since: START - 5 * 60_000})

        expect(tracker.expireStale(5 * 60_000)).toEqual(['line 1'])
      })

      it('stops waiting for a correlation id once untracked', () => {
        const {tracker} = arrange()

        tracker.track('id-1', 'line 1')

        expect(tracker.untrack('id-1')).toBe(true)
        expect(tracker.untrack('id-1')).toBe(false)
        expect(tracker.activeCount()).toBe(0)
      })
    })

    describe('expireStale', () => {
      it('drops a webhook that has waited too long for a run, returning its ref', () => {
        const {advance, tracker} = arrange()

        tracker.track('id-1', 'line 1')
        advance(59_999)
        expect(tracker.expireStale(60_000)).toEqual([])
        expect(tracker.activeCount()).toBe(1)

        advance(1)
        expect(tracker.expireStale(60_000)).toEqual(['line 1'])
        expect(tracker.activeCount()).toBe(0)
      })

      it('measures the wait from when each webhook was sent', () => {
        const {advance, tracker} = arrange()

        tracker.track('id-1', 'line 1')
        advance(40_000)
        tracker.track('id-2', 'line 2')
        advance(30_000)

        expect(tracker.expireStale(60_000)).toEqual(['line 1'])
        expect(tracker.activeCount()).toBe(1)
      })

      it('does not expire a webhook that has been matched', async () => {
        const {advance, tracker} = arrange([makeRun('run-1')], {'run-1': [triggerEvent('id-1')]})

        tracker.track('id-1', 'line 1')
        await tracker.refresh()
        advance(10 * 60_000)

        expect(tracker.expireStale(60_000)).toEqual([])
      })
    })
  })
})
