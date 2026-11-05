import type {FlowStatus} from '../../types/flows.js'

import {fetchContentFlowWithHubId, setContentFlowStatus} from './flows.service.js'

export type SetStatusResult = {
  changed: boolean
  id: string
  status: FlowStatus
}

export class FlowNotFoundError extends Error {
  constructor(id: string) {
    super(`Flow "${id}" not found`)
  }
}

export class FlowStatusNotSetError extends Error {
  constructor(id: string, status: FlowStatus) {
    super(`Failed to set flow "${id}" to ${status}`)
  }
}

/**
 * Move a flow to the target status. A flow already in that status is left untouched,
 * so the operation is idempotent.
 */
export async function setFlowStatus(
  token: string,
  hubId: string,
  id: string,
  status: FlowStatus,
): Promise<SetStatusResult> {
  const result = await fetchContentFlowWithHubId(token, id)

  // A flow in another hub is reported as not found so its existence isn't leaked
  if (!result || result.hubId !== hubId) {
    throw new FlowNotFoundError(id)
  }

  if (result.flow.status === status) {
    return {changed: false, id, status}
  }

  const updated = await setContentFlowStatus(token, id, status)

  if (!updated) {
    throw new FlowStatusNotSetError(id, status)
  }

  return {changed: true, id, status}
}
