import {graphqlRequest} from '../../../lib/graphql.js'

type DeleteCustomTemplateResponse = {
  deleteContentGenerationBriefTemplate?: boolean
}

const DELETE_CUSTOM_TEMPLATE_MUTATION = `mutation DeleteContentGenerationBriefTemplate($id: ID!) {
  deleteContentGenerationBriefTemplate(input: {
    id: $id
  })
}`

/**
 * Delete a custom template by its id via the Amplience GraphQL API. Returns the
 * boolean result of the `deleteContentGenerationBriefTemplate` mutation.
 */
export async function deleteCustomTemplate(token: string, id: string): Promise<boolean> {
  const data = await graphqlRequest<DeleteCustomTemplateResponse>(
    token,
    DELETE_CUSTOM_TEMPLATE_MUTATION,
    'delete custom template',
    {id},
  )

  return data.deleteContentGenerationBriefTemplate ?? false
}
