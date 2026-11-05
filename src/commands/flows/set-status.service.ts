import type {FlowStatus} from '../../types/flows.js'

import {ApiError} from '../../lib/api-error.js'
import {setContentFlowStatus} from './flows.service.js'

export type SetStatusResult = {
  id: string
  status: FlowStatus
}

export async function setFlowStatus(token: string, id: string, status: FlowStatus): Promise<SetStatusResult> {
  const updated = await setContentFlowStatus(token, id, status)

  if (!updated) {
    throw new ApiError(`Failed to set flow "${id}" to ${status}`, 'graphql')
  }

  return {id, status}
}
