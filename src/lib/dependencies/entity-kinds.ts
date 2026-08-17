/** The dependency entity types that a flow can reference and that we export. */
export type EntityKind =
  | 'ai-model'
  | 'audience'
  | 'brand'
  | 'custom-template'
  | 'extension'
  | 'extension-instance'
  | 'extension-release'
  | 'flow'
  | 'tone'
  | 'webhook'

/** A reference to a dependency entity: its (opaque) id and resolved kind. */
export type EntityRef = {
  id: string
  kind: EntityKind
}

/**
 * Maps a GraphQL global-id `<Kind>` prefix to the CLI `EntityKind`. Kinds that
 * are not migratable dependencies (e.g. `User`, agents) are intentionally
 * absent so they resolve to `undefined` and are ignored.
 */
const KIND_MAP: Record<string, EntityKind> = {
  ContentFlow: 'flow',
  ContentGenerationAudience: 'audience',
  ContentGenerationBrandVoice: 'brand',
  ContentGenerationBriefTemplate: 'custom-template',
  ContentGenerationModel: 'ai-model',
  ContentGenerationTone: 'tone',
  Extension: 'extension',
  ExtensionInstance: 'extension-instance',
  ExtensionRelease: 'extension-release',
  WebhookListener: 'webhook',
}

/** The output file base name (without extension) used for each entity kind. */
export const ENTITY_FILE_BASENAME: Record<EntityKind, string> = {
  'ai-model': 'ai-models',
  audience: 'audiences',
  brand: 'brands',
  'custom-template': 'custom-templates',
  extension: 'extensions',
  'extension-instance': 'extension-instances',
  'extension-release': 'extension-releases',
  flow: 'flows',
  tone: 'tones',
  webhook: 'webhooks',
}

/**
 * Decode an opaque base64 GraphQL global id and return its `<Kind>` prefix (the
 * text before the first `:`), or `undefined` when the value is not a base64
 * string of the form `base64("<Kind>:<key>")`. The id itself is never used
 * decoded for lookups — this only derives the entity type for context.
 */
export function decodeKind(id: string): string | undefined {
  // Only standard base64 (no url-safe `-`/`_`); this also rejects action names
  // like `template-...` and `output-chat-message` that are not ids.
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(id)) {
    return undefined
  }

  const decoded = Buffer.from(id, 'base64').toString('utf8')
  const match = /^([A-Za-z][A-Za-z0-9]*):/.exec(decoded)

  return match?.[1]
}

/** Map a decoded GraphQL `<Kind>` to an `EntityKind`, or `undefined` if unknown. */
export function mapKind(graphqlKind: string | undefined): EntityKind | undefined {
  return graphqlKind === undefined ? undefined : KIND_MAP[graphqlKind]
}

/**
 * Resolve an opaque id directly to its `EntityKind` by decoding its `<Kind>`
 * prefix. Returns `undefined` for ids that are not migratable dependencies
 * (e.g. `User`, agents) or that are not decodable ids.
 */
export function resolveEntityKind(id: string): EntityKind | undefined {
  return mapKind(decodeKind(id))
}
