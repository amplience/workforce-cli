import {graphqlRequest} from '../../../lib/graphql.js'
import {setContentFlowStatus} from '../flows.service.js'

type DeleteContentFlowResponse = {
  deleteContentFlow?: boolean
}

const DELETE_CONTENT_FLOW_MUTATION = `mutation DeleteContentFlow($id: ID!) {
  deleteContentFlow(input: {
    id: $id
  })
}`

/**
 * Delete a content flow by its id via the Amplience GraphQL API. Returns the
 * boolean result of the `deleteContentFlow` mutation.
 */
export async function deleteContentFlow(token: string, id: string): Promise<boolean> {
  const data = await graphqlRequest<DeleteContentFlowResponse>(token, DELETE_CONTENT_FLOW_MUTATION, 'delete flow', {
    id,
  })

  return data.deleteContentFlow ?? false
}

type DeletableFlow = {id: string; status?: string}

export type DisableAndDeleteResult = {deleted: boolean; disabled: boolean}

/**
 * Delete a content flow, disabling it first when it is enabled — the API refuses to
 * delete an enabled flow. The flow is left disabled if the delete then fails.
 */
export async function disableAndDeleteContentFlow(token: string, flow: DeletableFlow): Promise<DisableAndDeleteResult> {
  const needsDisabling = flow.status === 'ENABLED'

  if (needsDisabling) {
    const disabled = await setContentFlowStatus(token, flow.id, 'DISABLED')

    if (!disabled) {
      return {deleted: false, disabled: false}
    }
  }

  const deleted = await deleteContentFlow(token, flow.id)

  return {deleted, disabled: needsDisabling}
}
