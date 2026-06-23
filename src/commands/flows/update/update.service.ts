import {graphqlRequest} from '../../../lib/graphql.js'

export type UpdatedFlow = {
  description?: string
  flow?: string
  id: string
  label?: string
}

export type UpdateFlowInput = {
  description?: string
  flow?: string
  id: string
  label?: string
}

type UpdateContentFlowResponse = {
  updateContentFlow?: UpdatedFlow
}

const OPTIONAL_FIELDS = ['label', 'description', 'flow'] as const

/**
 * Update a content flow via the Amplience GraphQL API. Only the `id` is
 * required; `label`, `description` and `flow` are optional and only the
 * properties present on `input` are included in the mutation arguments,
 * selection set and variables. Returns the updated flow.
 */
export async function updateContentFlow(token: string, input: UpdateFlowInput): Promise<UpdatedFlow> {
  const providedFields = OPTIONAL_FIELDS.filter((name) => input[name] !== undefined)

  const variableDefinitions = ['$id: ID!', ...providedFields.map((name) => `$${name}: String`)]
  const inputArguments = ['id: $id', ...providedFields.map((name) => `${name}: $${name}`)]
  const selectionSet = ['id', ...providedFields.map((name) => name)]

  const UPDATE_CONTENT_FLOW_MUTATION = `mutation UpdateContentFlow(
    ${variableDefinitions.join('\n    ')}
  ) {
    updateContentFlow(input: {
      ${inputArguments.join(',\n      ')}
    }) {
      ${selectionSet.join('\n      ')}
    }
  }`

  const variables: Record<string, unknown> = {id: input.id}
  for (const name of providedFields) {
    variables[name] = input[name]
  }

  const data = await graphqlRequest<UpdateContentFlowResponse>(
    token,
    UPDATE_CONTENT_FLOW_MUTATION,
    'update flow',
    variables,
  )

  return data.updateContentFlow as UpdatedFlow
}
