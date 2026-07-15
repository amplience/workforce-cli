import type {ExtensionInstance} from '../../../types/extensions.js'

import {graphqlRequest} from '../../../lib/graphql.js'

/**
 * GraphQL selection set for every top-level property of the `ExtensionInstance`
 * type. Shared by the get, create and update operations so their output shape is
 * consistent. The object-typed references are represented by their id.
 */
export const EXTENSION_INSTANCE_FIELDS = `id
      extension { id }
      extensionRelease { id }
      label
      description
      env
      createdBy { id }
      cmsHub { id }
      organization { id }
      createdDate
      updatedDate`

/**
 * Parse a raw JSON string into a value suitable for the `env` argument, or
 * return `null` when it is not valid JSON.
 */
export function toEnv(raw: string): null | unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export type CreateExtensionInstanceInput = {
  cmsHubId: string
  description?: string
  env: unknown
  extensionId: string
  extensionReleaseId?: string
  label: string
}

type CreateExtensionInstanceResponse = {
  createExtensionInstance?: ExtensionInstance
}

/** Optional create fields mapped to their GraphQL argument type. */
const CREATE_OPTIONAL_FIELD_TYPES = {
  description: 'String',
  extensionReleaseId: 'ID',
} as const

/**
 * Create an extension instance via the Amplience GraphQL API. `extensionId`,
 * `label`, `cmsHubId` and `env` are required; `description` and
 * `extensionReleaseId` are optional and only included when present. Returns the
 * created instance.
 */
export async function createExtensionInstance(
  token: string,
  input: CreateExtensionInstanceInput,
): Promise<ExtensionInstance> {
  const providedFields = (
    Object.keys(CREATE_OPTIONAL_FIELD_TYPES) as Array<keyof typeof CREATE_OPTIONAL_FIELD_TYPES>
  ).filter((name) => input[name] !== undefined)

  const variableDefinitions = [
    '$extensionId: ID!',
    '$label: String!',
    '$cmsHubId: ID!',
    '$env: JSON!',
    ...providedFields.map((name) => `$${name}: ${CREATE_OPTIONAL_FIELD_TYPES[name]}`),
  ]
  const inputArguments = [
    'extensionId: $extensionId',
    'label: $label',
    'cmsHubId: $cmsHubId',
    'env: $env',
    ...providedFields.map((name) => `${name}: $${name}`),
  ]

  const CREATE_EXTENSION_INSTANCE_MUTATION = `mutation CreateExtensionInstance(
    ${variableDefinitions.join('\n    ')}
  ) {
    createExtensionInstance(input: {
      ${inputArguments.join(',\n      ')}
    }) {
      ${EXTENSION_INSTANCE_FIELDS}
    }
  }`

  const variables: Record<string, unknown> = {
    cmsHubId: input.cmsHubId,
    env: input.env,
    extensionId: input.extensionId,
    label: input.label,
  }
  for (const name of providedFields) {
    variables[name] = input[name]
  }

  const data = await graphqlRequest<CreateExtensionInstanceResponse>(
    token,
    CREATE_EXTENSION_INSTANCE_MUTATION,
    'create extension instance',
    variables,
  )

  return data.createExtensionInstance as ExtensionInstance
}

export type UpdateExtensionInstanceInput = {
  description?: string
  env?: unknown
  extensionReleaseId?: string
  id: string
  label?: string
}

type UpdateExtensionInstanceResponse = {
  updateExtensionInstance?: ExtensionInstance
}

/** Optional update fields mapped to their GraphQL argument type. */
const UPDATE_OPTIONAL_FIELD_TYPES = {
  description: 'String',
  env: 'JSON',
  extensionReleaseId: 'ID',
  label: 'String',
} as const

/**
 * Update an extension instance via the Amplience GraphQL API. Only the `id` is
 * required; the remaining fields are optional and only the properties present on
 * `input` are included in the mutation arguments and variables. Returns the
 * updated instance.
 */
export async function updateExtensionInstance(
  token: string,
  input: UpdateExtensionInstanceInput,
): Promise<ExtensionInstance> {
  const providedFields = (
    Object.keys(UPDATE_OPTIONAL_FIELD_TYPES) as Array<keyof typeof UPDATE_OPTIONAL_FIELD_TYPES>
  ).filter((name) => input[name] !== undefined)

  const variableDefinitions = [
    '$id: ID!',
    ...providedFields.map((name) => `$${name}: ${UPDATE_OPTIONAL_FIELD_TYPES[name]}`),
  ]
  const inputArguments = ['id: $id', ...providedFields.map((name) => `${name}: $${name}`)]

  const UPDATE_EXTENSION_INSTANCE_MUTATION = `mutation UpdateExtensionInstance(
    ${variableDefinitions.join('\n    ')}
  ) {
    updateExtensionInstance(input: {
      ${inputArguments.join(',\n      ')}
    }) {
      ${EXTENSION_INSTANCE_FIELDS}
    }
  }`

  const variables: Record<string, unknown> = {id: input.id}
  for (const name of providedFields) {
    variables[name] = input[name]
  }

  const data = await graphqlRequest<UpdateExtensionInstanceResponse>(
    token,
    UPDATE_EXTENSION_INSTANCE_MUTATION,
    'update extension instance',
    variables,
  )

  return data.updateExtensionInstance as ExtensionInstance
}

const LIST_EXTENSION_INSTANCES_QUERY = `query ListExtensionInstances($hubId: ID!) {
  node(id: $hubId) {
    ... on CMSHub {
      extensionInstances { ${EXTENSION_INSTANCE_FIELDS} }
    }
  }
}`

type ListExtensionInstancesResponse = {
  node?: {
    extensionInstances?: ExtensionInstance[]
  }
}

/**
 * Fetch every extension instance on the given hub from the Amplience GraphQL
 * API. `CMSHub.extensionInstances` is a plain list, so all instances are
 * returned in a single request.
 */
export async function fetchExtensionInstances(token: string, hubId: string): Promise<ExtensionInstance[]> {
  const data = await graphqlRequest<ListExtensionInstancesResponse>(
    token,
    LIST_EXTENSION_INSTANCES_QUERY,
    'fetch extension instances',
    {hubId},
  )

  return data.node?.extensionInstances ?? []
}
