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
