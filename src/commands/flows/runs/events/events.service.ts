import type {FlowRunEvent} from '../../../../types/flows.js'

import {graphqlRequest} from '../../../../lib/graphql.js'

type RunEventsResponse = Record<string, null | undefined | {events?: {edges?: Array<{node?: FlowRunEvent}>}}>

/**
 * Fetch the first events of several runs in a single request, keyed by run id and ordered by sequence.
 * A run that can't be resolved yields an empty list.
 */
export async function fetchFlowRunEvents(
  token: string,
  runIds: readonly string[],
  first = 5,
): Promise<Map<string, FlowRunEvent[]>> {
  if (runIds.length === 0) {
    return new Map()
  }

  const variables: Record<string, number | string> = {first}
  const variableDefinitions = ['$first: Int']
  const selections: string[] = []

  for (const [index, runId] of runIds.entries()) {
    variables[`runId${index}`] = runId
    variableDefinitions.push(`$runId${index}: ID!`)
    selections.push(`run${index}: node(id: $runId${index}) {
      ... on ContentFlowRun {
        events(first: $first) {
          edges {
            node {
              eventId
              createdDate
              sequence
              __typename
              ... on ContentFlowRunActionInvokeEvent { messages }
              ... on ContentFlowRunActionResultEvent { inMessages outMessages }
            }
          }
        }
      }
    }`)
  }

  const query = `query GetFlowRunEventsBatch(${variableDefinitions.join(', ')}) {
${selections.join('\n')}
}`

  const data = await graphqlRequest<RunEventsResponse>(token, query, 'fetch flow run events', variables)

  const result = new Map<string, FlowRunEvent[]>()
  for (const [index, runId] of runIds.entries()) {
    const edges = data[`run${index}`]?.events?.edges ?? []
    const events = edges.flatMap((edge) => (edge.node ? [edge.node] : []))
    result.set(
      runId,
      events.sort((a, b) => a.sequence - b.sequence),
    )
  }

  return result
}
