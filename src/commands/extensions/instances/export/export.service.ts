import type {ExportedExtensionInstance} from '../../../../types/extensions.js'

import {graphqlRequest} from '../../../../lib/graphql.js'
import {buildSecretPlaceholder} from '../../../../lib/secret-placeholder.js'

export const EXPORTED_INSTANCE_BODY = `id
    label
    description
    createdDate
    updatedDate
    env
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
    extensionRelease {
      id
      label
      envSchema
    }
    extension {
      id
      label
      cmsHub {
        id
        userPermissions
      }
    }`

const LIST_INSTANCES_FOR_EXPORT_QUERY = `query ListExtensionInstancesForExport($hubId: ID!) {
  node(id: $hubId) {
    ... on CMSHub {
      extensionInstances {
        ${EXPORTED_INSTANCE_BODY}
      }
    }
  }
}`

// The API returns `env` untyped; placeholders are applied before it is exported.
type RawExportedInstance = Omit<ExportedExtensionInstance, 'env'> & {env: unknown}

type ListInstancesForExportResponse = {
  node?: {
    extensionInstances?: RawExportedInstance[]
  }
}

export function applyWriteOnlyPlaceholders(
  env: unknown,
  envSchema: unknown,
  labels: {extensionLabel: string; instanceLabel: string; releaseLabel: string},
): Record<string, unknown> {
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
      result[key] = buildSecretPlaceholder(
        'EXTENSIONS',
        labels.extensionLabel,
        labels.releaseLabel,
        labels.instanceLabel,
        key,
      )
    }
  }

  return result
}

export async function fetchExtensionInstancesForExport(
  token: string,
  hubId: string,
): Promise<ExportedExtensionInstance[]> {
  const data = await graphqlRequest<ListInstancesForExportResponse>(
    token,
    LIST_INSTANCES_FOR_EXPORT_QUERY,
    'list extension instances for export',
    {hubId},
  )

  const instances = data.node?.extensionInstances ?? []

  return instances.map((instance) => ({
    ...instance,
    env: applyWriteOnlyPlaceholders(instance.env, instance.extensionRelease.envSchema, {
      extensionLabel: instance.extension.label,
      instanceLabel: instance.label,
      releaseLabel: instance.extensionRelease.label,
    }),
  }))
}
