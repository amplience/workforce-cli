import type {
  ExtensionRelease,
  ExtensionReleaseSourceFile,
  ExtensionReleasesPage,
  ExtensionReleasesPagination,
  PageInfo,
} from '../../../types/extensions.js'

import {graphqlRequest} from '../../../lib/graphql.js'

/**
 * GraphQL selection set for every top-level property of the `ExtensionRelease`
 * type. Shared by the get, create and update operations so their output shape is
 * consistent. The object-typed `extension` reference is represented by its id.
 */
export const EXTENSION_RELEASE_FIELDS = `id
      extension {
        id
        cmsHub {
          id
          userPermissions
        }
      }
      label
      releaseNotes
      draft
      deprecated
      latest
      envSchema
      createdDate
      updatedDate
      actions { name label description inputSchema outputSchema }`

const LIST_EXTENSION_RELEASES_QUERY = `query ListExtensionReleases(
  $extensionId: ID!
  $first: Int
  $last: Int
  $before: String
  $after: String
) {
  node(id: $extensionId) {
    ... on Extension {
      releases( first: $first last: $last before: $before after: $after ) {
        pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
        edges { node { ${EXTENSION_RELEASE_FIELDS} } }
      }
    }
  }
}`

type ListExtensionReleasesResponse = {
  node?: {
    releases?: {
      edges?: Array<{node?: ExtensionRelease}>
      pageInfo?: PageInfo
    }
  }
}

export async function fetchExtensionReleases(
  token: string,
  extensionId: string,
  pagination: ExtensionReleasesPagination = {},
): Promise<ExtensionReleasesPage> {
  const data = await graphqlRequest<ListExtensionReleasesResponse>(
    token,
    LIST_EXTENSION_RELEASES_QUERY,
    'fetch extension releases',
    {
      after: pagination.after ?? null,
      before: pagination.before ?? null,
      extensionId,
      first: pagination.first ?? null,
      last: pagination.last ?? null,
    },
  )

  const connection = data.node?.releases

  const releases = (connection?.edges ?? []).flatMap((edge) => (edge.node ? [edge.node] : []))

  const pageInfo: PageInfo = connection?.pageInfo ?? {
    endCursor: null,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: null,
  }

  return {pageInfo, releases}
}

export async function listReleases(token: string, extensionId: string): Promise<ExtensionRelease[]> {
  const all: ExtensionRelease[] = []
  let after: string | undefined
  let hasNextPage = true
  while (hasNextPage) {
    // eslint-disable-next-line no-await-in-loop
    const page = await fetchExtensionReleases(token, extensionId, {after, first: 50})
    all.push(...page.releases)
    hasNextPage = page.pageInfo.hasNextPage
    after = page.pageInfo.endCursor ?? undefined
    if (after === undefined) break
  }

  return all
}

/**
 * Normalise an arbitrary value into an array of source files, or return `null`
 * when the value is not an array of objects with `path` and `content` strings.
 */
export function toSourceFiles(value: unknown): ExtensionReleaseSourceFile[] | null {
  if (!Array.isArray(value)) {
    return null
  }

  const files: ExtensionReleaseSourceFile[] = []

  for (const entry of value) {
    const file = entry as {content?: unknown; path?: unknown}
    if (typeof file?.path !== 'string' || typeof file?.content !== 'string') {
      return null
    }

    files.push({content: file.content, path: file.path})
  }

  return files
}

export type CreateExtensionReleaseInput = {
  draft?: boolean
  extensionId: string
  label: string
  latest?: boolean
  releaseNotes?: string
  sourceFiles: ExtensionReleaseSourceFile[]
}

type CreateExtensionReleaseResponse = {
  createExtensionRelease?: ExtensionRelease
}

const CREATE_OPTIONAL_FIELD_TYPES = {
  draft: 'Boolean',
  latest: 'Boolean',
  releaseNotes: 'String',
} as const

/**
 * Create an extension release via the Amplience GraphQL API. `extensionId`,
 * `label` and `sourceFiles` are required; `releaseNotes`, `draft` and `latest`
 * are optional and only included when present so the API's defaults (draft
 * `true`, latest `false`) are preserved. Returns the created release.
 */
export async function createExtensionRelease(
  token: string,
  input: CreateExtensionReleaseInput,
): Promise<ExtensionRelease> {
  const providedFields = (
    Object.keys(CREATE_OPTIONAL_FIELD_TYPES) as Array<keyof typeof CREATE_OPTIONAL_FIELD_TYPES>
  ).filter((name) => input[name] !== undefined)

  const variableDefinitions = [
    '$extensionId: ID!',
    '$label: String!',
    '$sourceFiles: [ExtensionReleaseSourceFileInput!]!',
    ...providedFields.map((name) => `$${name}: ${CREATE_OPTIONAL_FIELD_TYPES[name]}`),
  ]
  const inputArguments = [
    'extensionId: $extensionId',
    'label: $label',
    'sourceFiles: $sourceFiles',
    ...providedFields.map((name) => `${name}: $${name}`),
  ]

  const CREATE_EXTENSION_RELEASE_MUTATION = `mutation CreateExtensionRelease(
    ${variableDefinitions.join('\n    ')}
  ) {
    createExtensionRelease(input: {
      ${inputArguments.join(',\n      ')}
    }) {
      ${EXTENSION_RELEASE_FIELDS}
    }
  }`

  const variables: Record<string, unknown> = {
    extensionId: input.extensionId,
    label: input.label,
    sourceFiles: input.sourceFiles,
  }
  for (const name of providedFields) {
    variables[name] = input[name]
  }

  const data = await graphqlRequest<CreateExtensionReleaseResponse>(
    token,
    CREATE_EXTENSION_RELEASE_MUTATION,
    'create extension release',
    variables,
  )

  return data.createExtensionRelease as ExtensionRelease
}

export type UpdateExtensionReleaseInput = {
  deprecated?: boolean
  draft?: boolean
  id: string
  label?: string
  latest?: boolean
  releaseNotes?: string
  sourceFiles?: ExtensionReleaseSourceFile[]
}

type UpdateExtensionReleaseResponse = {
  updateExtensionRelease?: ExtensionRelease
}

const UPDATE_OPTIONAL_FIELD_TYPES = {
  deprecated: 'Boolean',
  draft: 'Boolean',
  label: 'String',
  latest: 'Boolean',
  releaseNotes: 'String',
  sourceFiles: '[ExtensionReleaseSourceFileInput!]',
} as const

/**
 * Update an extension release via the Amplience GraphQL API. Only the `id` is
 * required; the remaining fields are optional and only the properties present on
 * `input` are included in the mutation arguments and variables. Returns the
 * updated release.
 */
export async function updateExtensionRelease(
  token: string,
  input: UpdateExtensionReleaseInput,
): Promise<ExtensionRelease> {
  const providedFields = (
    Object.keys(UPDATE_OPTIONAL_FIELD_TYPES) as Array<keyof typeof UPDATE_OPTIONAL_FIELD_TYPES>
  ).filter((name) => input[name] !== undefined)

  const variableDefinitions = [
    '$id: ID!',
    ...providedFields.map((name) => `$${name}: ${UPDATE_OPTIONAL_FIELD_TYPES[name]}`),
  ]
  const inputArguments = ['id: $id', ...providedFields.map((name) => `${name}: $${name}`)]

  const UPDATE_EXTENSION_RELEASE_MUTATION = `mutation UpdateExtensionRelease(
    ${variableDefinitions.join('\n    ')}
  ) {
    updateExtensionRelease(input: {
      ${inputArguments.join(',\n      ')}
    }) {
      ${EXTENSION_RELEASE_FIELDS}
    }
  }`

  const variables: Record<string, unknown> = {id: input.id}
  for (const name of providedFields) {
    variables[name] = input[name]
  }

  const data = await graphqlRequest<UpdateExtensionReleaseResponse>(
    token,
    UPDATE_EXTENSION_RELEASE_MUTATION,
    'update extension release',
    variables,
  )

  return data.updateExtensionRelease as ExtensionRelease
}
