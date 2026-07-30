import type {
  CreateWebhookListenerInput,
  ExportedWebhookListener,
  ExportedWebhookListenerSecurity,
  PageInfo,
  UpdateWebhookListenerInput,
  WebhookListener,
  WebhookListenerSecurity,
  WebhookListenerSecurityHMACAlgorithm,
  WebhookListenerSecurityHMACEncoding,
  WebhookListenersPage,
  WebhookListenersPagination,
} from '../../types/webhooks.js'

import {graphqlRequest} from '../../lib/graphql.js'

/**
 * GraphQL selection set for every top-level property of the `WebhookListener`
 * type. Shared by every operation (get, list, create, update) so their output
 * shape is consistent. The object-typed references are represented by their id.
 * `security` is a union — an inline fragment is used to select the HMAC-only
 * fields, and `__typename` distinguishes it from the "none" variant.
 */
export const WEBHOOK_FIELDS = `id
      label
      schema
      security {
        __typename
        ... on WebhookListenerSecurityHMAC {
          header
          algorithm
          encoding
          digestPrefix
        }
      }
      cmsHub { id }
      organization { id }
      createdDate
      updatedDate
      url`

type RawSecurity =
  | {
      __typename: 'WebhookListenerSecurityHMAC'
      algorithm: WebhookListenerSecurityHMACAlgorithm
      digestPrefix: null | string
      encoding: WebhookListenerSecurityHMACEncoding
      header: string
    }
  | {__typename: 'WebhookListenerSecurityNone'}

export type RawWebhookListener = Omit<WebhookListener, 'security'> & {security: RawSecurity}

/**
 * Normalize the `WebhookListenerSecurity` union returned by the API (which is
 * discriminated by `__typename`) into the CLI's own discriminated union
 * (discriminated by `type`).
 */
export function normalizeSecurity(raw: RawSecurity): WebhookListenerSecurity {
  if (raw.__typename === 'WebhookListenerSecurityHMAC') {
    return {
      algorithm: raw.algorithm,
      digestPrefix: raw.digestPrefix,
      encoding: raw.encoding,
      header: raw.header,
      type: 'hmac',
    }
  }

  return {type: 'none'}
}

/** Normalize a raw webhook listener from the API into the CLI's `WebhookListener` shape. */
export function normalizeWebhookListener(raw: RawWebhookListener): WebhookListener {
  return {...raw, security: normalizeSecurity(raw.security)}
}

const LIST_WEBHOOK_LISTENERS_QUERY = `query ListWebhookListeners(
  $hubId: ID!
  $first: Int
  $last: Int
  $before: String
  $after: String
) {
  node(id: $hubId) {
    ... on CMSHub {
      webhookListeners( first: $first last: $last before: $before after: $after ) {
        pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
        edges { node { ${WEBHOOK_FIELDS} } }
      }
    }
  }
}`

type ListWebhookListenersResponse = {
  node?: {
    webhookListeners?: {
      edges?: Array<{node?: RawWebhookListener}>
      pageInfo?: PageInfo
    }
  }
}

/**
 * Fetch a page of webhook listeners for the given hub from the Amplience
 * GraphQL API. The returned page exposes the webhooks along with the cursors
 * needed to navigate to the next or previous page.
 */
export async function fetchWebhookListeners(
  token: string,
  hubId: string,
  pagination: WebhookListenersPagination = {},
): Promise<WebhookListenersPage> {
  const data = await graphqlRequest<ListWebhookListenersResponse>(
    token,
    LIST_WEBHOOK_LISTENERS_QUERY,
    'fetch webhooks',
    {
      after: pagination.after ?? null,
      before: pagination.before ?? null,
      first: pagination.first ?? null,
      hubId,
      last: pagination.last ?? null,
    },
  )

  const connection = data.node?.webhookListeners

  const webhookListeners = (connection?.edges ?? []).flatMap((edge) =>
    edge.node ? [normalizeWebhookListener(edge.node)] : [],
  )

  const pageInfo: PageInfo = connection?.pageInfo ?? {
    endCursor: null,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: null,
  }

  return {pageInfo, webhookListeners}
}

type CreateWebhookListenerResponse = {
  createWebhookListener?: RawWebhookListener
}

/**
 * Build the GraphQL `CreateWebhookListenerSecurityInput` value for the given
 * security configuration. The "none" variant requires explicitly setting
 * `dangerouslyAllowUnauthenticated` to acknowledge the webhook has no security.
 */
function toCreateSecurityInput(security: CreateWebhookListenerInput['security']) {
  if (security.type === 'hmac') {
    return {
      hmac: {
        algorithm: security.algorithm,
        encoding: security.encoding,
        header: security.header,
        secret: security.secret,
      },
    }
  }

  return {none: {dangerouslyAllowUnauthenticated: true}}
}

const CREATE_WEBHOOK_LISTENER_MUTATION = `mutation CreateWebhookListener(
  $label: String!
  $schema: String!
  $cmsHubId: ID!
  $security: CreateWebhookListenerSecurityInput!
) {
  createWebhookListener(input: {
    label: $label
    schema: $schema
    cmsHubId: $cmsHubId
    security: $security
  }) {
    ${WEBHOOK_FIELDS}
  }
}`

/** Create a webhook listener via the Amplience GraphQL API. Returns the created webhook. */
export async function createWebhookListener(
  token: string,
  input: CreateWebhookListenerInput,
): Promise<WebhookListener> {
  const data = await graphqlRequest<CreateWebhookListenerResponse>(
    token,
    CREATE_WEBHOOK_LISTENER_MUTATION,
    'create webhook',
    {
      cmsHubId: input.cmsHubId,
      label: input.label,
      schema: input.schema,
      security: toCreateSecurityInput(input.security),
    },
  )

  return normalizeWebhookListener(data.createWebhookListener as RawWebhookListener)
}

type UpdateWebhookListenerResponse = {
  updateWebhookListener?: RawWebhookListener
}

const UPDATE_SECURITY_FIELD_TYPE = 'UpdateWebhookListenerSecurityInput'

/**
 * Build the GraphQL `UpdateWebhookListenerSecurityInput` value for the given
 * security configuration. The "none" variant requires explicitly setting
 * `dangerouslyAllowUnauthenticated`. For "hmac", only the properties present on
 * `security` are included, so the API leaves any omitted property (e.g. the
 * secret) unchanged.
 */
function toUpdateSecurityInput(security: NonNullable<UpdateWebhookListenerInput['security']>) {
  if (security.type === 'none') {
    return {none: {dangerouslyAllowUnauthenticated: true}}
  }

  const hmac: Record<string, unknown> = {}
  if (security.algorithm !== undefined) hmac.algorithm = security.algorithm
  if (security.encoding !== undefined) hmac.encoding = security.encoding
  if (security.header !== undefined) hmac.header = security.header
  if (security.secret !== undefined) hmac.secret = security.secret

  return {hmac}
}

const UPDATE_OPTIONAL_FIELD_TYPES = {
  label: 'String',
  schema: 'String',
  security: UPDATE_SECURITY_FIELD_TYPE,
} as const

/**
 * Update a webhook listener via the Amplience GraphQL API. Only the `id` is
 * required; the remaining fields are optional and only the properties present on
 * `input` are included in the mutation arguments and variables. Returns the
 * updated webhook.
 */
export async function updateWebhookListener(
  token: string,
  input: UpdateWebhookListenerInput,
): Promise<WebhookListener> {
  const providedFields = (
    Object.keys(UPDATE_OPTIONAL_FIELD_TYPES) as Array<keyof typeof UPDATE_OPTIONAL_FIELD_TYPES>
  ).filter((name) => input[name] !== undefined)

  const variableDefinitions = [
    '$id: ID!',
    ...providedFields.map((name) => `$${name}: ${UPDATE_OPTIONAL_FIELD_TYPES[name]}`),
  ]
  const inputArguments = ['id: $id', ...providedFields.map((name) => `${name}: $${name}`)]

  const UPDATE_WEBHOOK_LISTENER_MUTATION = `mutation UpdateWebhookListener(
    ${variableDefinitions.join('\n    ')}
  ) {
    updateWebhookListener(input: {
      ${inputArguments.join(',\n      ')}
    }) {
      ${WEBHOOK_FIELDS}
    }
  }`

  const variables: Record<string, unknown> = {id: input.id}
  if (input.label !== undefined) variables.label = input.label
  if (input.schema !== undefined) variables.schema = input.schema
  if (input.security !== undefined) variables.security = toUpdateSecurityInput(input.security)

  const data = await graphqlRequest<UpdateWebhookListenerResponse>(
    token,
    UPDATE_WEBHOOK_LISTENER_MUTATION,
    'update webhook',
    variables,
  )

  return normalizeWebhookListener(data.updateWebhookListener as RawWebhookListener)
}

type DeleteWebhookListenerResponse = {
  deleteWebhookListener?: boolean
}

const DELETE_WEBHOOK_LISTENER_MUTATION = `mutation DeleteWebhookListener($id: ID!) {
  deleteWebhookListener(input: {
    id: $id
  })
}`

/**
 * Delete a webhook listener by its id via the Amplience GraphQL API. Returns
 * the boolean result of the `deleteWebhookListener` mutation.
 */
export async function deleteWebhookListener(token: string, id: string): Promise<boolean> {
  const data = await graphqlRequest<DeleteWebhookListenerResponse>(
    token,
    DELETE_WEBHOOK_LISTENER_MUTATION,
    'delete webhook',
    {id},
  )

  return data.deleteWebhookListener ?? false
}

const WRITE_ONLY_PLACEHOLDER_PREFIX = 'WORKFORCE_CLI_WEBHOOK_SECRET'

/**
 * Fill in the write-only HMAC `secret` with a placeholder identifying the webhook it
 * belongs to, since the API never returns it. `import` can detect this placeholder and
 * skip re-sending a secret for a webhook that already exists.
 */
function toExportedSecurity(security: WebhookListenerSecurity, label: string): ExportedWebhookListenerSecurity {
  if (security.type === 'none') return security

  return {...security, secret: `{{${WRITE_ONLY_PLACEHOLDER_PREFIX}:${label}}}`}
}

/** Whether an HMAC `secret` is still the write-only placeholder inserted by `export`. */
export function isPlaceholderSecret(secret: string): boolean {
  return secret.startsWith(`{{${WRITE_ONLY_PLACEHOLDER_PREFIX}:`) && secret.endsWith('}}')
}

const EXPORT_PAGE_SIZE = 50

/**
 * Fetch every webhook listener for the given hub by paginating through the
 * Amplience GraphQL API until there are no further pages.
 */
export async function fetchAllWebhookListeners(token: string, hubId: string): Promise<WebhookListener[]> {
  const webhookListeners: WebhookListener[] = []

  let after: string | undefined

  // Keep requesting pages until the API reports that no further pages remain.
  let hasNextPage = true
  while (hasNextPage) {
    // eslint-disable-next-line no-await-in-loop
    const page = await fetchWebhookListeners(token, hubId, {after, first: EXPORT_PAGE_SIZE})

    webhookListeners.push(...page.webhookListeners)

    hasNextPage = page.pageInfo.hasNextPage
    after = page.pageInfo.endCursor ?? undefined

    if (after === undefined) {
      break
    }
  }

  return webhookListeners
}

/**
 * Fetch every webhook listener for the given hub, with each HMAC webhook's
 * write-only `secret` replaced by a placeholder (see `isPlaceholderSecret`).
 */
export async function fetchAllWebhookListenersForExport(
  token: string,
  hubId: string,
): Promise<ExportedWebhookListener[]> {
  const webhookListeners = await fetchAllWebhookListeners(token, hubId)

  return webhookListeners.map((webhookListener) => ({
    ...webhookListener,
    security: toExportedSecurity(webhookListener.security, webhookListener.label),
  }))
}
