/**
 * An input field of a custom template as returned by the API. Every field
 * carries a `__typename` describing its concrete type; text fields additionally
 * carry a `format`. The full set of field types is open-ended, so unknown
 * `__typename`s are preserved as-is for `--json` output.
 */
export type CustomTemplateInputField = {
  __typename: string
  format?: string
  label: string
  name: string
}

export type CustomTemplateConfiguration = {
  inputFields: CustomTemplateInputField[]
  instructions: null | string
}

/**
 * All top-level properties of the GraphQL `ContentGenerationBriefTemplate` type.
 * A `cmsHub` of `null` marks a globally installed template that is available to
 * every hub; a non-null `cmsHub` marks a template specific to that hub.
 */
export type CustomTemplate = {
  category: null | string
  cmsHub: null | {id: string; label: string; name: string}
  configuration: CustomTemplateConfiguration
  createdDate: string
  defaultModel: null | {id: string; label: string}
  description: null | string
  id: string
  imageUrl: null | string
  inputSchema: unknown
  label: string
  outputSchema: unknown
  roles: string[]
  status: string
}

/** A text input field in the shape expected by the create/update mutations. */
export type CustomTemplateTextFieldInput = {
  text: {
    format: string
    label: string
    name: string
  }
}

/**
 * An input field in the shape expected by the create/update mutations. Only text
 * fields are supported today; other field types cause a clear error rather than
 * being silently dropped.
 */
export type CustomTemplateInputFieldInput = CustomTemplateTextFieldInput
