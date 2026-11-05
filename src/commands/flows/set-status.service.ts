import type {Flow, FlowStatus} from '../../types/flows.js'

import {ApiError} from '../../lib/api-error.js'
import {setContentFlowStatus} from './flows.service.js'

export type SetStatusResult = {
  changed: boolean
  id: string
  status: FlowStatus
}

/**
 * Move a flow to the target status. A flow already in that status is left untouched,
 * so the operation is idempotent.
 */
export async function setFlowStatus(
  token: string,
  flow: Pick<Flow, 'id' | 'status'>,
  status: FlowStatus,
): Promise<SetStatusResult> {
  const {id} = flow

  if (flow.status === status) {
    return {changed: false, id, status}
  }

  const updated = await setContentFlowStatus(token, id, status)

  if (!updated) {
    throw new ApiError(`Failed to set flow "${id}" to ${status}`, 'graphql')
  }

  return {changed: true, id, status}
}
