import {graphqlRequest} from '../../../lib/graphql.js'

export type CreatedFlow = {
  description?: string
  flow?: string
  id: string
  label?: string
}

export type CreateFlowInput = {
  cmsHubId: string
  description: string
  flow: string
  label: string
}

type CreateContentFlowResponse = {
  createContentFlow?: CreatedFlow
}

const CREATE_CONTENT_FLOW_MUTATION = `mutation CreateContentFlow(
  $label: String!
  $description: String!
  $flow: String!
  $cmsHubId: ID!
) {
  createContentFlow(input: {
    label: $label
    description: $description
    flow: $flow
    cmsHubId: $cmsHubId
  }) {
    id
    label
    description
  }
}`

/**
 * Create a content flow via the Amplience GraphQL API. All of `label`,
 * `description`, `flow` and `cmsHubId` are required. Returns the created flow.
 */
export async function createContentFlow(token: string, input: CreateFlowInput): Promise<CreatedFlow> {
  const data = await graphqlRequest<CreateContentFlowResponse>(token, CREATE_CONTENT_FLOW_MUTATION, 'create flow', {
    cmsHubId: input.cmsHubId,
    description: input.description,
    flow: input.flow,
    label: input.label,
  })

  return data.createContentFlow as CreatedFlow
}
