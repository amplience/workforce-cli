import type {FlowRun, FlowRunEvent} from '../../../../types/flows.js'

import {fetchFlowRunEvents} from '../../runs/events/events.service.js'
import {fetchContentFlowRun} from '../../runs/get/get.service.js'
import {fetchContentFlowRuns} from '../../runs/list/list.service.js'
import {CORRELATION_ID_FIELD} from './webhooks.service.js'

const RUNS_PAGE_SIZE = 50
const RUN_EVENT_BATCH_SIZE = 5
// Run timestamps come from the hub's clock, so allow for it differing from this machine's.
const CLOCK_SKEW_MS = 60_000

const TERMINAL_RUN_STATUSES = new Set(['ABORTED', 'COMPLETE', 'EXPIRED', 'FAILED', 'PAUSED'])

export type RunTracker = {
  /** Runs still using a concurrency slot: sent webhooks not yet matched to a run, plus matched runs not yet finished. */
  activeCount: () => number
  /** Stop tracking webhooks that have waited longer than `timeoutMs` without a matching run, returning their refs. */
  expireStale: (timeoutMs: number) => string[]
  /** Look for the runs of tracked webhooks and drop runs that have finished. */
  refresh: () => Promise<void>
  /** Start tracking a webhook that was sent with this correlation id. */
  track: (correlationId: string, ref: string) => void
}

export type RunTrackerDependencies = {
  fetchEvents: (runIds: string[]) => Promise<Map<string, FlowRunEvent[]>>
  fetchRun: (runId: string) => Promise<FlowRun | undefined>
  /** The most recent runs of the hub. */
  fetchRuns: () => Promise<FlowRun[]>
  now?: () => number
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

function findCorrelationId(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined
  }

  const direct = (value as Record<string, unknown>)[CORRELATION_ID_FIELD]
  if (typeof direct === 'string') {
    return direct
  }

  for (const child of Object.values(value)) {
    const found = findCorrelationId(child)
    if (found !== undefined) {
      return found
    }
  }

  return undefined
}

/** The correlation id carried by the payload of a run's events, if any. */
export function extractCorrelationId(events: FlowRunEvent[]): string | undefined {
  for (const event of events) {
    for (const field of [event.messages, event.inMessages, event.outMessages]) {
      const found = field === undefined ? undefined : findCorrelationId(parseJson(field))
      if (found !== undefined) {
        return found
      }
    }
  }

  return undefined
}

export function createRunTracker(dependencies: RunTrackerDependencies): RunTracker {
  const now = dependencies.now ?? Date.now
  const createdAfter = now() - CLOCK_SKEW_MS

  const pending = new Map<string, {ref: string; since: number}>()
  const active = new Set<string>()
  const matched = new Set<string>()

  const isRecent = (run: FlowRun): boolean => {
    const created = Date.parse(run.createdDate)
    return Number.isNaN(created) || created >= createdAfter
  }

  const updateActiveRuns = async (runs: FlowRun[]): Promise<void> => {
    const latest = new Map(runs.map((run) => [run.id, run]))

    for (const runId of active) {
      // A run pushed off the latest page is looked up directly, otherwise its slot would never free up.
      // eslint-disable-next-line no-await-in-loop
      const run = latest.get(runId) ?? (await dependencies.fetchRun(runId))
      if (run === undefined || TERMINAL_RUN_STATUSES.has(run.status)) {
        active.delete(runId)
      }
    }
  }

  const matchPendingRuns = async (runs: FlowRun[]): Promise<void> => {
    const candidates = runs.filter((run) => !matched.has(run.id) && isRecent(run))

    for (let start = 0; pending.size > 0 && start < candidates.length; start += RUN_EVENT_BATCH_SIZE) {
      const batch = candidates.slice(start, start + RUN_EVENT_BATCH_SIZE)
      // eslint-disable-next-line no-await-in-loop
      const eventsByRun = await dependencies.fetchEvents(batch.map((run) => run.id))

      for (const run of batch) {
        const correlationId = extractCorrelationId(eventsByRun.get(run.id) ?? [])

        if (correlationId !== undefined && pending.delete(correlationId)) {
          matched.add(run.id)
          if (!TERMINAL_RUN_STATUSES.has(run.status)) {
            active.add(run.id)
          }
        }
      }
    }
  }

  return {
    activeCount: () => pending.size + active.size,

    expireStale(timeoutMs) {
      const expired: string[] = []

      for (const [correlationId, {ref, since}] of pending) {
        if (now() - since >= timeoutMs) {
          pending.delete(correlationId)
          expired.push(ref)
        }
      }

      return expired
    },

    async refresh() {
      const runs = await dependencies.fetchRuns()
      await updateActiveRuns(runs)
      await matchPendingRuns(runs)
    },

    track(correlationId, ref) {
      pending.set(correlationId, {ref, since: now()})
    },
  }
}

/** A tracker backed by the hub's runs. */
export function createHubRunTracker(token: string, hubId: string): RunTracker {
  return createRunTracker({
    fetchEvents: (runIds) => fetchFlowRunEvents(token, runIds),
    fetchRun: (runId) => fetchContentFlowRun(token, runId),
    fetchRuns: async () => (await fetchContentFlowRuns(token, hubId, {first: RUNS_PAGE_SIZE})).runs,
  })
}
