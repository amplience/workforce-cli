import type {ContentFlowRunStatus, FlowRunEvent} from '../../../types/flows.js'

import {graphqlRequest} from '../../../lib/graphql.js'

/** Statuses a content flow run can still transition out of. */
export const CONTENT_FLOW_RUN_ACTIVE_STATUSES: ReadonlySet<ContentFlowRunStatus> = new Set(['QUEUED', 'RUNNING'])

/** Statuses a content flow run never leaves once reached. */
export const CONTENT_FLOW_RUN_TERMINAL_STATUSES: ReadonlySet<ContentFlowRunStatus> = new Set([
  'ABORTED',
  'COMPLETE',
  'EXPIRED',
  'FAILED',
  'PAUSED',
])

const GET_CONTENT_FLOW_RUN_EVENTS_QUERY = `query GetContentFlowRunEvents($runId: ID!, $first: Int) {
  node(id: $runId) {
    ... on ContentFlowRun {
      events(first: $first) {
        edges {
          node {
            eventId
            createdDate
            sequence
            __typename
            ... on ContentFlowRunActionInvokeEvent {
              action
              actionId
            }
          }
        }
      }
    }
  }
}`

type GetContentFlowRunEventsResponse = {
  node?: {
    events?: {
      edges?: Array<{node?: FlowRunEvent}>
    }
  }
}

/** The API's maximum page size for a run's `events` connection. */
const MAX_EVENTS_PAGE_SIZE = 50

/**
 * Fetch the most recent events for a content flow run, oldest first. Used to
 * narrate progress (e.g. which action last started) while polling a run.
 */
export async function fetchContentFlowRunEvents(
  token: string,
  runId: string,
  first = MAX_EVENTS_PAGE_SIZE,
): Promise<FlowRunEvent[]> {
  const data = await graphqlRequest<GetContentFlowRunEventsResponse>(
    token,
    GET_CONTENT_FLOW_RUN_EVENTS_QUERY,
    'fetch flow run events',
    {first, runId},
  )

  const events = (data.node?.events?.edges ?? []).flatMap((edge) => (edge.node ? [edge.node] : []))

  return events.sort((a, b) => a.sequence - b.sequence)
}
