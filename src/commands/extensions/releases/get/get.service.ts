import type {ExtensionRelease, ExtensionReleaseSourceFile} from '../../../../types/extensions.js'

import {ApiError} from '../../../../lib/api-error.js'
import {graphqlRequest} from '../../../../lib/graphql.js'
import {EXTENSION_RELEASE_FIELDS} from '../releases.service.js'

const GET_EXTENSION_RELEASE_QUERY = `query GetExtensionRelease($id: ID!) {
  node(id: $id) {
    ... on ExtensionRelease {
      ${EXTENSION_RELEASE_FIELDS}
    }
  }
}`

const GET_EXTENSION_RELEASE_SOURCE_FILES_QUERY = `query GetExtensionReleaseSourceFiles($id: ID!) {
  node(id: $id) {
    ... on ExtensionRelease {
      sourceFiles {
        path
        content
      }
    }
  }
}`

type RawExtensionReleaseNode = Partial<ExtensionRelease> & {
  extension?: {cmsHub?: {id?: string; userPermissions?: string[]}; id?: string}
}

type GetExtensionReleaseResponse = {
  node?: null | RawExtensionReleaseNode
}

type GetExtensionReleaseSourceFilesResponse = {
  node?: null | {sourceFiles?: ExtensionReleaseSourceFile[]}
}

/**
 * Fetch a single extension release by its id from the Amplience GraphQL API.
 * Returns `undefined` when no release matches the given id.
 *
 * Source files are only readable for non-public extensions — those the token
 * has `READ` permission on. They are fetched in a follow-up query only in that
 * case; a public extension exposes no source files, so requesting them is
 * skipped.
 */
export async function fetchExtensionRelease(token: string, id: string): Promise<ExtensionRelease | undefined> {
  let data: GetExtensionReleaseResponse
  try {
    data = await graphqlRequest<GetExtensionReleaseResponse>(
      token,
      GET_EXTENSION_RELEASE_QUERY,
      'fetch extension release',
      {id},
    )
  } catch (error) {
    if (error instanceof ApiError && error.type === 'graphql-invalid-id' && error.message.includes(`"${id}"`))
      return undefined
    throw error
  }

  const {node} = data

  if (!node || node.id === undefined) {
    return undefined
  }

  const userPermissions = node.extension?.cmsHub?.userPermissions ?? []
  const cmsHub = node.extension?.cmsHub
  const extension = {
    id: node.extension?.id ?? '',
    // Carried through so a later import can skip releases of a public extension without
    // re-querying; only recorded when the API returned it.
    ...(cmsHub && {cmsHub: {id: cmsHub.id ?? '', userPermissions}}),
  }
  const release = {...node, extension} as ExtensionRelease

  if (!userPermissions.includes('READ')) {
    return release
  }

  const sourceFilesData = await graphqlRequest<GetExtensionReleaseSourceFilesResponse>(
    token,
    GET_EXTENSION_RELEASE_SOURCE_FILES_QUERY,
    'fetch extension release source files',
    {id},
  )

  return {...release, sourceFiles: sourceFilesData.node?.sourceFiles ?? []}
}
