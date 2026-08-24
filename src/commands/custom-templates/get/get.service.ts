import type {CustomTemplate} from '../../../types/custom-templates.js'

import {ApiError} from '../../../lib/api-error.js'
import {graphqlRequest} from '../../../lib/graphql.js'
import {CUSTOM_TEMPLATE_FIELDS} from '../custom-templates.service.js'

const GET_CUSTOM_TEMPLATE_QUERY = `query GetContentGenerationBriefTemplate($id: ID!) {
  node(id: $id) {
    ... on ContentGenerationBriefTemplate {
      ${CUSTOM_TEMPLATE_FIELDS}
    }
  }
}`

type GetCustomTemplateResponse = {
  node?: null | Partial<CustomTemplate>
}

export async function fetchCustomTemplate(token: string, id: string): Promise<CustomTemplate | undefined> {
  let data: GetCustomTemplateResponse
  try {
    data = await graphqlRequest<GetCustomTemplateResponse>(token, GET_CUSTOM_TEMPLATE_QUERY, 'fetch custom template', {
      id,
    })
  } catch (error) {
    if (error instanceof ApiError && error.type === 'graphql-invalid-id' && error.message.includes(`"${id}"`))
      return undefined
    throw error
  }

  const {node} = data

  if (!node || node.id === undefined) {
    return undefined
  }

  return node as CustomTemplate
}
