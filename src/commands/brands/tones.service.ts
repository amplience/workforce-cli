import {graphqlRequest} from '../../lib/graphql.js'

/** A tone of voice, as referenced by brands. */
export type Tone = {
  description: string
  id: string
  label: string
}

const TONE_FIELDS = `id
      label
      description`

const LIST_TONES_QUERY = `query ListContentGenerationTones($hubId: ID!) {
  node(id: $hubId) {
    ... on CMSHub {
      contentGenerationTones {
        edges {
          node {
            ${TONE_FIELDS}
          }
        }
      }
    }
  }
}`

type ListTonesResponse = {
  node?: {
    contentGenerationTones?: {
      edges?: Array<{node?: Tone}>
    }
  }
}

/** Fetch every tone of voice on the given hub in a single (non-paginated) request. */
export async function fetchTones(token: string, hubId: string): Promise<Tone[]> {
  const data = await graphqlRequest<ListTonesResponse>(token, LIST_TONES_QUERY, 'fetch tones', {hubId})

  const edges = data.node?.contentGenerationTones?.edges ?? []

  return edges.flatMap((edge) => (edge.node ? [edge.node] : []))
}

export type CreateToneInput = {
  cmsHubId: string
  description: string
  label: string
}

type CreateToneResponse = {
  createContentGenerationTone?: Tone
}

const CREATE_TONE_MUTATION = `mutation CreateContentGenerationTone($input: CreateContentGenerationToneInput!) {
  createContentGenerationTone(input: $input) {
    ${TONE_FIELDS}
  }
}`

/** Create a tone of voice via the Amplience GraphQL API. Returns the created tone. */
export async function createTone(token: string, input: CreateToneInput): Promise<Tone> {
  const data = await graphqlRequest<CreateToneResponse>(token, CREATE_TONE_MUTATION, 'create tone', {
    input: {cmsHubId: input.cmsHubId, description: input.description, label: input.label},
  })

  return data.createContentGenerationTone as Tone
}

export type UpdateToneInput = {
  description: string
  id: string
  label: string
}

type UpdateToneResponse = {
  updateContentGenerationTone?: Tone
}

const UPDATE_TONE_MUTATION = `mutation UpdateContentGenerationTone($input: UpdateContentGenerationToneInput!) {
  updateContentGenerationTone(input: $input) {
    ${TONE_FIELDS}
  }
}`

/** Update a tone of voice via the Amplience GraphQL API. Returns the updated tone. */
export async function updateTone(token: string, input: UpdateToneInput): Promise<Tone> {
  const data = await graphqlRequest<UpdateToneResponse>(token, UPDATE_TONE_MUTATION, 'update tone', {
    input: {description: input.description, id: input.id, label: input.label},
  })

  return data.updateContentGenerationTone as Tone
}
