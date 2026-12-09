/**
 * Mocks layer: handler factories for the content flow commands (`flows get/list/enable/disable/create/update/delete`).
 *
 * Each returns an MSW handler to register with `environment.use()`. They return fixed responses; to model a change
 * (for example a flow that is enabled after `flows enable`), register the same factory again with the new data, as
 * the latest registration wins. Response shapes follow `FLOW_FIELDS` in src/commands/flows/flows.service.ts.
 */
import {HttpResponse} from 'msw'

import {api} from './api.js'

export type FlowSeed = {
  /** Set to `null` to model a flow without a hub; otherwise defaults to `hubId`. */
  cmsHub?: null | {id: string}
  description?: string
  flow?: string
  /** Hub the flow belongs to. Defaults to the baseline profile's hub. */
  hubId?: string
  id: string
  label?: string
  status?: 'DISABLED' | 'ENABLED' | 'QUARANTINED'
}

const DEFAULT_HUB_ID = 'hub-1'

/** A flow in the shape of the CLI's `FLOW_FIELDS` selection. */
export function flowNode(seed: FlowSeed) {
  return {
    cmsHub: seed.cmsHub === undefined ? {id: seed.hubId ?? DEFAULT_HUB_ID} : seed.cmsHub,
    createdDate: '2026-01-01T00:00:00.000Z',
    description: seed.description ?? 'Generates product descriptions',
    flow: seed.flow ?? '{"nodes":[]}',
    id: seed.id,
    label: seed.label ?? 'Product descriptions',
    lastRunDate: null,
    status: seed.status ?? 'DISABLED',
    updatedDate: '2026-01-02T00:00:00.000Z',
  }
}

/** `GetContentFlow`: returns the flow with the requested id, or `node: null` for any other id. */
export function getFlow(...seeds: FlowSeed[]) {
  return api.query('GetContentFlow', ({variables}) => {
    const seed = seeds.find((candidate) => candidate.id === variables.id)
    return HttpResponse.json({data: {node: seed ? flowNode(seed) : null}})
  })
}

/** `GetContentFlow` for an id the API rejects as not being a valid node id (for example `bogus`). */
export function getFlowWithInvalidId(id?: string) {
  return api.query('GetContentFlow', ({variables}) =>
    id === undefined || variables.id === id
      ? HttpResponse.json({errors: [{message: `Invalid node ID "${variables.id}"`}]})
      : undefined,
  )
}

/** `ListContentFlows`: a single page containing the given flows. */
export function listFlows(...seeds: FlowSeed[]) {
  return api.query('ListContentFlows', () =>
    HttpResponse.json({
      data: {
        node: {
          contentFlows: {
            edges: seeds.map((seed) => ({node: flowNode(seed)})),
            pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
          },
        },
      },
    }),
  )
}

/** `setContentFlowStatus` is an anonymous mutation, so it is matched on the query text. */
export function setFlowStatus(succeeds = true) {
  return api.operation(({query}) =>
    query.includes('setContentFlowStatus') ? HttpResponse.json({data: {setContentFlowStatus: succeeds}}) : undefined,
  )
}

/** `CreateContentFlow`: echoes the submitted fields back under a new id. */
export function createFlow(id = 'new-flow-id') {
  return api.mutation('CreateContentFlow', ({variables}) =>
    HttpResponse.json({
      data: {
        createContentFlow: flowNode({
          cmsHub: {id: variables.cmsHubId},
          description: variables.description,
          flow: variables.flow,
          id,
          label: variables.label,
        }),
      },
    }),
  )
}

/** `UpdateContentFlow`: returns the flow with the submitted fields applied. */
export function updateFlow(seed: FlowSeed) {
  return api.mutation('UpdateContentFlow', ({variables}) => {
    const {id, ...changes} = variables
    return HttpResponse.json({data: {updateContentFlow: flowNode({...seed, ...changes, id})}})
  })
}

/** `DeleteContentFlow`. */
export function deleteFlow(succeeds = true) {
  return api.mutation('DeleteContentFlow', () => HttpResponse.json({data: {deleteContentFlow: succeeds}}))
}
