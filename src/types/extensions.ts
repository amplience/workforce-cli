export type ExtensionVisibility = 'PRIVATE' | 'PUBLIC' | 'UNLISTED'

/**
 * All top-level properties of the GraphQL `Extension` type except the paginated
 * `releases` connection. The object-typed `cmsHub` and `organization` references
 * are represented by their id.
 *
 * The `latestRelease` property is intentionally omitted: the API's resolver for
 * that field errors ("Cannot read properties of null (reading 'id')") when an
 * extension has no releases, so requesting it would fail the whole query.
 */
export type Extension = {
  cmsHub: {id: string}
  createdDate: string
  description: string
  icon: null | string
  id: string
  label: string
  organization: {id: string}
  updatedDate: string
  url: null | string
  visibility: ExtensionVisibility
}

/** Cursor-based page metadata returned by paginated Amplience connections. */
export type PageInfo = {
  endCursor: null | string
  hasNextPage: boolean
  hasPreviousPage: boolean
  startCursor: null | string
}

/** A page of extensions along with the cursors needed to navigate. */
export type ExtensionsPage = {
  extensions: Extension[]
  pageInfo: PageInfo
}

/** Cursor-based pagination arguments for listing extensions. */
export type ExtensionsPagination = {
  after?: string
  before?: string
  first?: number
  last?: number
}

/** A source file that makes up an extension release. */
export type ExtensionReleaseSourceFile = {
  content: string
  path: string
}

/** An action exposed by an extension release. */
export type ExtensionReleaseAction = {
  description: string
  inputSchema: unknown
  label: string
  name: string
  outputSchema: unknown
}

/**
 * All top-level properties of the GraphQL `ExtensionRelease` type. The
 * object-typed `extension` reference is represented by its id. `ExtensionRelease`
 * has no paginated list properties, so every field is included.
 */
export type ExtensionRelease = {
  actions: ExtensionReleaseAction[]
  createdDate: string
  deprecated: boolean
  draft: boolean
  envSchema: unknown
  extension: {id: string}
  id: string
  label: string
  latest: boolean
  releaseNotes: null | string
  sourceFiles: ExtensionReleaseSourceFile[]
  updatedDate: string
}

/**
 * All top-level properties of the GraphQL `ExtensionInstance` type. The
 * object-typed `extension`, `extensionRelease`, `createdBy`, `cmsHub` and
 * `organization` references are represented by their id. `ExtensionInstance` has
 * no paginated list properties, so every field is included.
 */
export type ExtensionInstance = {
  cmsHub: {id: string}
  createdBy: {id: string}
  createdDate: string
  description: null | string
  env: unknown
  extension: {id: string}
  extensionRelease: {id: string}
  id: string
  label: string
  organization: {id: string}
  updatedDate: string
}

/** A page of extension releases along with the cursors needed to navigate. */
export type ExtensionReleasesPage = {
  pageInfo: PageInfo
  releases: ExtensionRelease[]
}

/** Cursor-based pagination arguments for listing extension releases. */
export type ExtensionReleasesPagination = {
  after?: string
  before?: string
  first?: number
  last?: number
}

export type ExportedExtensionRelease = {
  createdDate: string
  deprecated: boolean
  draft: boolean
  envSchema: unknown
  id: string
  label: string
  latest: boolean
  releaseNotes: null | string
  sourceFiles?: ExtensionReleaseSourceFile[]
  updatedDate: string
}

export type ExportedExtensionInstance = {
  cmsHub: {id: string; label: string; name: string}
  createdBy: {email: string; id: string; name: string}
  createdDate: string
  description: null | string
  env: Record<string, unknown>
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

export type ImportAction = 'created' | 'failed' | 'none' | 'skipped' | 'updated'

export type DependencyImportOutcome = {
  action: ImportAction
  id?: string
  reason?: string
}

export type InstanceImportResult = {
  action: ImportAction
  error?: string
  extension?: DependencyImportOutcome
  extensionLabel?: string
  id?: string
  label: string
  reason?: string
  release?: DependencyImportOutcome
  releaseLabel?: string
}

export type ImportActionCounts = {
  created: number
  failed: number
  skipped: number
  updated: number
}

export type InstanceImportSummary = {
  dryRun: boolean
  extensions?: ImportActionCounts
  instances: ImportActionCounts
  releases?: ImportActionCounts
  results: InstanceImportResult[]
  total: number
  withDependencies: boolean
}
