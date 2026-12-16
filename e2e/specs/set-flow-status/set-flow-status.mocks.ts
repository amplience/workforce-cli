/**
 * Mocks for the `workforce flows` specs, answered from the JSON files in ./mocks. `flowA` lives on the baseline
 * profile's hub (`hub-1`), `flowB` on `hub-2`. To model a change (for example a flow that is enabled after
 * `flows enable`), register a mock again with the new status, as the latest registration wins.
 */
import {mockMutation, mockOperationContaining, mockQuery} from '../../mocks/api.js'
import createFlowCopy from './mocks/create-flow-copy.json' with {type: 'json'}
import deleteFlowSucceeds from './mocks/delete-flow-succeeds.json' with {type: 'json'}
import flowADisabled from './mocks/get-flow-a-disabled.json' with {type: 'json'}
import flowAEnabled from './mocks/get-flow-a-enabled.json' with {type: 'json'}
import flowBDisabled from './mocks/get-flow-b-disabled.json' with {type: 'json'}
import flowBEnabled from './mocks/get-flow-b-enabled.json' with {type: 'json'}
import flowInvalidId from './mocks/get-flow-invalid-id.json' with {type: 'json'}
import flowWithoutHub from './mocks/get-flow-without-hub.json' with {type: 'json'}
import statusFails from './mocks/set-flow-status-fails.json' with {type: 'json'}
import statusSucceeds from './mocks/set-flow-status-succeeds.json' with {type: 'json'}
import updatedFlow from './mocks/update-flow-label.json' with {type: 'json'}

export type FlowStatus = 'DISABLED' | 'ENABLED'

const flowA = {DISABLED: flowADisabled, ENABLED: flowAEnabled}
const flowB = {DISABLED: flowBDisabled, ENABLED: flowBEnabled}

/** `GetContentFlow` returns `flowA` (hub 1) with the given status. */
export const getFlowA = (status: FlowStatus) => mockQuery('GetContentFlow', flowA[status])

/** `GetContentFlow` returns `flowB` (hub 2) with the given status. */
export const getFlowB = (status: FlowStatus) => mockQuery('GetContentFlow', flowB[status])

/** `GetContentFlow` returns a flow that has no hub. */
export const getFlowWithoutHub = () => mockQuery('GetContentFlow', flowWithoutHub)

/** `GetContentFlow` rejects the id `bogus` as not a valid node id. */
export const getFlowWithInvalidId = () => mockQuery('GetContentFlow', flowInvalidId)

/** `setContentFlowStatus` is an anonymous mutation, so it is matched on the query text. */
export const setFlowStatus = () => mockOperationContaining('setContentFlowStatus', statusSucceeds)

/** `setContentFlowStatus` answers `false`, as when the API rejects the update. */
export const setFlowStatusFails = () => mockOperationContaining('setContentFlowStatus', statusFails)

/** `CreateContentFlow` returns the copy `flowCopy` labelled `X`. */
export const createFlow = () => mockMutation('CreateContentFlow', createFlowCopy)

/** `UpdateContentFlow` returns `flowA` labelled `New`. */
export const updateFlow = () => mockMutation('UpdateContentFlow', updatedFlow)

/** `DeleteContentFlow` succeeds. */
export const deleteFlow = () => mockMutation('DeleteContentFlow', deleteFlowSucceeds)
