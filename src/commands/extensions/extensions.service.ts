import type {
  Extension,
  ExtensionsPage,
  ExtensionsPagination,
  ExtensionVisibility,
  PageInfo,
} from '../../types/extensions.js'

import {graphqlRequest} from '../../lib/graphql.js'

/**
 * GraphQL selection set for every top-level property of the `Extension` type
 * except the paginated `releases` connection. Shared by the get, create, update
 * and list operations so their output shape is consistent.
 *
 * TODO: add `latestRelease { id }` (a non-paginated object property) once the
 * Amplience API resolver is fixed. It is currently omitted because that resolver
 * throws "Cannot read properties of null (reading 'id')" when an extension has
 * no releases, which fails the whole query.
 */
export const EXTENSION_FIELDS = `id
      label
      description
      url
      icon
      visibility
      createdDate
      updatedDate
      cmsHub { id userPermissions }
      organization { id }`

const LIST_EXTENSIONS_QUERY = `query ListExtensions(
  $hubId: ID!
  $first: Int
  $last: Int
  $before: String
  $after: String
) {
  node(id: $hubId) {
    ... on CMSHub {
      extensions( first: $first last: $last before: $before after: $after ) {
        pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
        edges { node { ${EXTENSION_FIELDS} } }
      }
    }
  }
}`

type ListExtensionsResponse = {
  node?: {
    extensions?: {
      edges?: Array<{node?: Extension}>
      pageInfo?: PageInfo
    }
  }
}

export async function fetchExtensions(
  token: string,
  hubId: string,
  pagination: ExtensionsPagination = {},
): Promise<ExtensionsPage> {
  const data = await graphqlRequest<ListExtensionsResponse>(token, LIST_EXTENSIONS_QUERY, 'fetch extensions', {
    after: pagination.after ?? null,
    before: pagination.before ?? null,
    first: pagination.first ?? null,
    hubId,
    last: pagination.last ?? null,
  })

  const connection = data.node?.extensions

  const extensions = (connection?.edges ?? []).flatMap((edge) => (edge.node ? [edge.node] : []))

  const pageInfo: PageInfo = connection?.pageInfo ?? {
    endCursor: null,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: null,
  }

  return {extensions, pageInfo}
}

export async function listAllExtensions(token: string, hubId: string): Promise<Extension[]> {
  const all: Extension[] = []
  let after: string | undefined
  let hasNextPage = true
  while (hasNextPage) {
    // eslint-disable-next-line no-await-in-loop
    const page = await fetchExtensions(token, hubId, {after, first: 50})
    all.push(...page.extensions)
    hasNextPage = page.pageInfo.hasNextPage
    after = page.pageInfo.endCursor ?? undefined
    if (after === undefined) break
  }

  return all
}

export type CreateExtensionInput = {
  cmsHubId: string
  description: string
  icon: string
  label: string
  url: string
}

type CreateExtensionResponse = {
  createExtension?: Extension
}

const CREATE_EXTENSION_MUTATION = `mutation CreateExtension(
  $label: String!
  $description: String!
  $url: String!
  $icon: String!
  $cmsHubId: ID!
) {
  createExtension(input: {
    label: $label
    description: $description
    url: $url
    icon: $icon
    cmsHubId: $cmsHubId
  }) {
    ${EXTENSION_FIELDS}
  }
}`

/**
 * Create an extension via the Amplience GraphQL API. All of `label`,
 * `description`, `url`, `icon` and `cmsHubId` are required. Returns the created
 * extension.
 */
export async function createExtension(token: string, input: CreateExtensionInput): Promise<Extension> {
  const data = await graphqlRequest<CreateExtensionResponse>(token, CREATE_EXTENSION_MUTATION, 'create extension', {
    cmsHubId: input.cmsHubId,
    description: input.description,
    icon: input.icon,
    label: input.label,
    url: input.url,
  })

  return data.createExtension as Extension
}

export type UpdateExtensionInput = {
  description?: string
  icon?: string
  id: string
  label?: string
  url?: string
  visibility?: ExtensionVisibility
}

type UpdateExtensionResponse = {
  updateExtension?: Extension
}

const OPTIONAL_FIELD_TYPES = {
  description: 'String',
  icon: 'String',
  label: 'String',
  url: 'String',
  visibility: 'ExtensionVisibility',
} as const

/**
 * Update an extension via the Amplience GraphQL API. Only the `id` is required;
 * the remaining fields are optional and only the properties present on `input`
 * are included in the mutation arguments and variables. Returns the updated
 * extension.
 */
export async function updateExtension(token: string, input: UpdateExtensionInput): Promise<Extension> {
  const providedFields = (Object.keys(OPTIONAL_FIELD_TYPES) as Array<keyof typeof OPTIONAL_FIELD_TYPES>).filter(
    (name) => input[name] !== undefined,
  )

  const variableDefinitions = ['$id: ID!', ...providedFields.map((name) => `$${name}: ${OPTIONAL_FIELD_TYPES[name]}`)]
  const inputArguments = ['id: $id', ...providedFields.map((name) => `${name}: $${name}`)]

  const UPDATE_EXTENSION_MUTATION = `mutation UpdateExtension(
    ${variableDefinitions.join('\n    ')}
  ) {
    updateExtension(input: {
      ${inputArguments.join(',\n      ')}
    }) {
      ${EXTENSION_FIELDS}
    }
  }`

  const variables: Record<string, unknown> = {id: input.id}
  for (const name of providedFields) {
    variables[name] = input[name]
  }

  const data = await graphqlRequest<UpdateExtensionResponse>(
    token,
    UPDATE_EXTENSION_MUTATION,
    'update extension',
    variables,
  )

  return data.updateExtension as Extension
}
