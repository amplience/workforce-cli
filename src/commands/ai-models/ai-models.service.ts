import type {AIModel} from '../../types/ai-models.js'

import {graphqlRequest} from '../../lib/graphql.js'

/**
 * GraphQL selection set for the `ContentGenerationModel` type. Shared by the
 * list and export operations so their output shape is consistent.
 */
export const AI_MODEL_FIELDS = `id
          label
          description
          inputModalities {
            image
          }
          outputModalities {
            text {
              supported
            }
            structuredOutputs {
              supported
            }
          }
          lifecycle {
            stage
            retirementDate
          }
          provider {
            label
            imageFile
          }`

const LIST_CONTENT_GENERATION_MODELS_QUERY = `query GetContentGenerationModels($hubId: ID!) {
  node(id: $hubId) {
    ... on CMSHub {
      contentGenerationModels {
        model {
          ${AI_MODEL_FIELDS}
        }
        enabled
      }
    }
  }
}`

type ContentGenerationModelEntry = {
  enabled?: boolean
  model?: Omit<AIModel, 'enabled'>
}

type ListContentGenerationModelsResponse = {
  node?: {
    contentGenerationModels?: ContentGenerationModelEntry[]
  }
}

/**
 * Fetch every AI model available to the given hub from the Amplience GraphQL
 * API, flattening the per-hub `enabled` flag onto each model. AI models are
 * global, so the list is not paginated.
 */
export async function fetchContentGenerationModels(token: string, hubId: string): Promise<AIModel[]> {
  const data = await graphqlRequest<ListContentGenerationModelsResponse>(
    token,
    LIST_CONTENT_GENERATION_MODELS_QUERY,
    'fetch AI models',
    {hubId},
  )

  const entries = data.node?.contentGenerationModels ?? []

  return entries.flatMap((entry) => (entry.model ? [{...entry.model, enabled: entry.enabled ?? false}] : []))
}

type EnableContentGenerationModelResponse = {
  enableContentGenerationModel?: boolean
}

const ENABLE_CONTENT_GENERATION_MODEL_MUTATION = `mutation EnableContentGenerationModel($input: EnableContentGenerationModelInput!) {
  enableContentGenerationModel(input: $input)
}`

/**
 * Enable an AI model for the given hub via the Amplience GraphQL API. AI models
 * are global and matched by id, so enabling only records that this hub may use
 * the model. Returns the boolean result of the mutation.
 */
export async function enableContentGenerationModel(token: string, hubId: string, id: string): Promise<boolean> {
  const data = await graphqlRequest<EnableContentGenerationModelResponse>(
    token,
    ENABLE_CONTENT_GENERATION_MODEL_MUTATION,
    'enable AI model',
    {input: {cmsHubId: hubId, id}},
  )

  return data.enableContentGenerationModel ?? false
}

type DisableContentGenerationModelResponse = {
  disableContentGenerationModel?: boolean
}

const DISABLE_CONTENT_GENERATION_MODEL_MUTATION = `mutation DisableContentGenerationModel($input: DisableContentGenerationModelInput!) {
  disableContentGenerationModel(input: $input)
}`

/**
 * Disable an AI model for the given hub via the Amplience GraphQL API. AI models
 * are global and matched by id, so disabling only records that this hub may no
 * longer use the model. Returns the boolean result of the mutation.
 */
export async function disableContentGenerationModel(token: string, hubId: string, id: string): Promise<boolean> {
  const data = await graphqlRequest<DisableContentGenerationModelResponse>(
    token,
    DISABLE_CONTENT_GENERATION_MODEL_MUTATION,
    'disable AI model',
    {input: {cmsHubId: hubId, id}},
  )

  return data.disableContentGenerationModel ?? false
}
