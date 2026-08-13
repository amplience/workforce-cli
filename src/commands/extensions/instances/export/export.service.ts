import type {
  ExportedExtensionInstance,
  ExportedExtensionRelease,
  ExtensionVisibility,
} from '../../../../types/extensions.js'

import {graphqlRequest} from '../../../../lib/graphql.js'

const WRITE_ONLY_PLACEHOLDER_PREFIX = 'WORKFORCE_CLI_ENV_SECRET'

const LIST_INSTANCES_FOR_EXPORT_QUERY = `query ListExtensionInstancesForExport($hubId: ID!) {
  node(id: $hubId) {
    ... on CMSHub {
      extensionInstances {
        id
        extension {
          id
          visibility
          cmsHub {
            id
            userPermissions
          }
        }
        extensionRelease {
          id
        }
      }
    }
  }
}`

type ShallowInstance = {
  extension: {
    cmsHub: {id: string; userPermissions: string[]}
    id: string
    visibility: ExtensionVisibility
  }
  extensionRelease: {id: string}
  id: string
}

type ListInstancesForExportResponse = {
  node?: {
    extensionInstances?: ShallowInstance[]
  }
}

const EXPORTED_RELEASE_FIELDS = `id
      label
      releaseNotes
      draft
      deprecated
      latest
      envSchema
      createdDate
      updatedDate`

const EXPORTED_INSTANCE_BODY = `id
    label
    description
    createdDate
    updatedDate
    env
    createdBy {
      id
      email
      name
    }
    cmsHub {
      id
      label
      name
    }
    organization {
      id
      label
      name
    }
    extension {
      id
      label
      description
      url
      icon
      visibility
      createdDate
      updatedDate
      cmsHub {
        id
        userPermissions
      }
    }`

const GET_FULL_INSTANCE_WITH_SOURCE_FILES_QUERY = `query GetExtensionInstanceWithSourceFiles($id: ID!) {
  extensionInstance(id: $id) {
    ${EXPORTED_INSTANCE_BODY}
    extensionRelease {
      ${EXPORTED_RELEASE_FIELDS}
      sourceFiles {
        path
        content
      }
    }
  }
}`

const GET_FULL_INSTANCE_WITHOUT_SOURCE_FILES_QUERY = `query GetExtensionInstanceWithoutSourceFiles($id: ID!) {
  extensionInstance(id: $id) {
    ${EXPORTED_INSTANCE_BODY}
    extensionRelease {
      ${EXPORTED_RELEASE_FIELDS}
    }
  }
}`

type GetFullInstanceResponse = {
  extensionInstance?: RawFullInstance
}

type RawFullInstance = {
  cmsHub: {id: string; label: string; name: string}
  createdBy: {email: string; id: string; name: string}
  createdDate: string
  description: null | string
  env: unknown
  extension: {
    cmsHub: {id: string; userPermissions: string[]}
    createdDate: string
    description: string
    icon: null | string
    id: string
    label: string
    updatedDate: string
    url: null | string
    visibility: ExtensionVisibility
  }
  extensionRelease: ExportedExtensionRelease
  id: string
  label: string
  organization: {id: string; label: string; name: string}
  updatedDate: string
}

export function applyWriteOnlyPlaceholders(env: unknown, envSchema: unknown): Record<string, unknown> {
  const envObj = (typeof env === 'object' && env !== null ? env : {}) as Record<string, unknown>

  if (typeof envSchema !== 'object' || envSchema === null) {
    return {...envObj}
  }

  const schema = envSchema as {properties?: Record<string, {writeOnly?: boolean}>}

  if (!schema.properties) {
    return {...envObj}
  }

  const result: Record<string, unknown> = {...envObj}

  for (const [key, propSchema] of Object.entries(schema.properties)) {
    if (propSchema.writeOnly === true && !(key in result)) {
      result[key] = `{{${WRITE_ONLY_PLACEHOLDER_PREFIX}:${key}}}`
    }
  }

  return result
}

async function fetchFullInstance(
  token: string,
  id: string,
  includeSourceFiles: boolean,
): Promise<ExportedExtensionInstance> {
  const query = includeSourceFiles
    ? GET_FULL_INSTANCE_WITH_SOURCE_FILES_QUERY
    : GET_FULL_INSTANCE_WITHOUT_SOURCE_FILES_QUERY

  const data = await graphqlRequest<GetFullInstanceResponse>(token, query, 'fetch extension instance for export', {id})

  const raw = data.extensionInstance as RawFullInstance

  const env = applyWriteOnlyPlaceholders(raw.env, raw.extensionRelease?.envSchema)

  return {...raw, env}
}

export async function fetchExtensionInstancesForExport(
  token: string,
  hubId: string,
  includeSourceFiles = true,
): Promise<ExportedExtensionInstance[]> {
  const data = await graphqlRequest<ListInstancesForExportResponse>(
    token,
    LIST_INSTANCES_FOR_EXPORT_QUERY,
    'list extension instances for export',
    {hubId},
  )

  const shallowInstances = data.node?.extensionInstances ?? []

  return Promise.all(
    shallowInstances.map((instance) => {
      const withSourceFiles = includeSourceFiles && instance.extension.cmsHub.userPermissions.includes('READ')
      return fetchFullInstance(token, instance.id, withSourceFiles)
    }),
  )
}
