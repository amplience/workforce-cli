import {Flags} from '@oclif/core'

import type {UpdateWebhookListenerSecurity, WebhookListener} from '../../../types/webhooks.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {confirm, input, password, select} from '../../../lib/prompts.js'
import {updateWebhookListener} from '../webhooks.service.js'
import {renderUpdatedWebhookListener} from './update.presenter.js'

const HMAC_ALGORITHMS = ['SHA1', 'SHA256', 'SHA512'] as const
const HMAC_ENCODINGS = ['BASE64', 'HEX'] as const

type ResolvedUpdateFields = {
  id: string
  label?: string
  schema?: string
  security?: UpdateWebhookListenerSecurity
}

/** Treat a blank (or whitespace-only) interactive answer as "leave unchanged". */
const blankToUndefined = (value: string | undefined): string | undefined =>
  value === undefined || value.trim() === '' ? undefined : value

export default class WebhooksUpdate extends BaseCommandWithProfile<typeof WebhooksUpdate> {
  static description = 'Update a webhook on the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --label "New label"`,
    `<%= config.bin %> <%= command.id %> --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --schema ./schema.json`,
    `<%= config.bin %> <%= command.id %> --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --security-type hmac --hmac-header X-New-Header`,
    `<%= config.bin %> <%= command.id %> --file ./webhook.json`,
  ]
  static flags = {
    file: Flags.string({
      char: 'F',
      description:
        'Path to a JSON file (or the raw contents) containing the webhook data to update, instead of passing the other flags',
      exclusive: ['id', 'label', 'schema', 'security-type', 'hmac-header', 'hmac-algorithm', 'hmac-encoding'],
    }),
    force: Flags.boolean({description: 'Skip the confirmation prompt'}),
    'hmac-algorithm': Flags.string({
      description: 'The new HMAC algorithm used to sign the webhook payload',
      exclusive: ['file'],
      options: HMAC_ALGORITHMS,
    }),
    'hmac-encoding': Flags.string({
      description: 'The new encoding of the HMAC digest',
      exclusive: ['file'],
      options: HMAC_ENCODINGS,
    }),
    'hmac-header': Flags.string({
      description: 'The new HTTP header used to send the HMAC signature',
      exclusive: ['file'],
    }),
    id: Flags.string({char: 'i', description: 'The id of the webhook to update', exclusive: ['file']}),
    label: Flags.string({char: 'l', description: 'The new label of the webhook', exclusive: ['file']}),
    schema: Flags.string({
      char: 's',
      description: 'Path to a JSON file (or the raw JSON) containing the new webhook payload schema',
      exclusive: ['file'],
    }),
    'security-type': Flags.string({
      description:
        'The new type of security for the webhook. For "hmac", only the fields provided via --hmac-* are changed; the rest are left as-is',
      exclusive: ['file'],
      options: ['hmac', 'none'],
    }),
  }

  async run(): Promise<WebhookListener> {
    const fields = this.flags.file === undefined ? await this.resolveFromFlags() : await this.resolveFromFile()

    const confirmed = await this.confirm(`Are you sure you want to update webhook "${fields.id}"?`)

    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }

    const updated = await this.withProgress('Updating webhook...', () =>
      updateWebhookListener(this.profile.token, fields),
    )

    this.log(renderUpdatedWebhookListener(updated))

    return updated
  }

  /** Whether at least one updatable field (other than the id) is present. */
  private hasUpdate(fields: ResolvedUpdateFields): boolean {
    return fields.label !== undefined || fields.schema !== undefined || fields.security !== undefined
  }

  /**
   * Parse the `security` property of a `--file` payload into an
   * `UpdateWebhookListenerSecurity`, erroring (and halting the command) when it
   * is missing or malformed. Unlike creating a webhook, every HMAC property is
   * optional here, so only the properties present are validated.
   */
  private parseSecurityFromFile(raw: unknown, source: string): UpdateWebhookListenerSecurity {
    const security = raw as Partial<UpdateWebhookListenerSecurity> | undefined

    if (security?.type === 'none') {
      return {type: 'none'}
    }

    if (security?.type !== 'hmac') {
      return this.error(`Webhook data from ${source} must contain a "security" object with "type": "hmac" or "none"`)
    }

    const {algorithm, encoding, header, secret} = security

    if (
      (algorithm !== undefined && !HMAC_ALGORITHMS.includes(algorithm as (typeof HMAC_ALGORITHMS)[number])) ||
      (encoding !== undefined && !HMAC_ENCODINGS.includes(encoding as (typeof HMAC_ENCODINGS)[number])) ||
      (header !== undefined && typeof header !== 'string') ||
      (secret !== undefined && typeof secret !== 'string')
    ) {
      return this.error(
        `Webhook data from ${source} HMAC security must use a valid "algorithm" (${HMAC_ALGORITHMS.join(', ')}) and "encoding" (${HMAC_ENCODINGS.join(', ')}), with "header" and "secret" as strings`,
      )
    }

    return {
      algorithm: algorithm as (typeof HMAC_ALGORITHMS)[number] | undefined,
      encoding: encoding as (typeof HMAC_ENCODINGS)[number] | undefined,
      header,
      secret,
      type: 'hmac',
    }
  }

  /**
   * Interactively prompt for the text fields (label and schema) and, if the
   * user opts in, the security configuration, treating a blank answer as
   * "leave unchanged". Used when the command is run without any update flags so
   * the user can fill in only the fields they want to change.
   */
  private async promptForFields(id: string): Promise<ResolvedUpdateFields> {
    const label = blankToUndefined(await input({message: 'Label'}))
    const schema = blankToUndefined(await input({message: 'Schema (JSON)'}))
    const security = await this.promptForSecurity()

    return {id, label, schema, security}
  }

  /**
   * Ask whether to change the security configuration and, if so, prompt for the
   * new type and (for HMAC) each sub-field, treating a blank answer as "leave
   * unchanged" (matching the partial-update semantics used by `--security-type`
   * and the `--hmac-*` flags).
   */
  private async promptForSecurity(): Promise<undefined | UpdateWebhookListenerSecurity> {
    const changeSecurity = await confirm({default: false, message: 'Change the security configuration?'})

    if (!changeSecurity) {
      return undefined
    }

    const securityType = await select({
      choices: [
        {name: 'HMAC', value: 'hmac'},
        {name: 'None (not recommended)', value: 'none'},
      ],
      message: 'Security type',
    })

    if (securityType === 'none') {
      return {type: 'none'}
    }

    const header = blankToUndefined(await input({message: 'New HMAC header (leave blank to keep unchanged)'}))
    const algorithmAnswer = await select({
      choices: [{name: '(leave unchanged)', value: ''}, ...HMAC_ALGORITHMS.map((value) => ({value}))],
      message: 'New HMAC algorithm',
    })
    const encodingAnswer = await select({
      choices: [{name: '(leave unchanged)', value: ''}, ...HMAC_ENCODINGS.map((value) => ({value}))],
      message: 'New HMAC encoding',
    })
    const entered = await password({message: 'New HMAC secret (leave blank to keep the current secret)'})

    return {
      algorithm: algorithmAnswer === '' ? undefined : (algorithmAnswer as (typeof HMAC_ALGORITHMS)[number]),
      encoding: encodingAnswer === '' ? undefined : (encodingAnswer as (typeof HMAC_ENCODINGS)[number]),
      header,
      secret: entered === '' ? undefined : entered,
      type: 'hmac',
    }
  }

  /**
   * Resolve the update fields from the `--file` flag. The value may point at a
   * file or contain the raw JSON directly. Only `id` is mandatory; at least one
   * updatable property must also be present.
   */
  private async resolveFromFile(): Promise<ResolvedUpdateFields> {
    const {source, value} = await this.resolveFlagFile('file', {required: true})

    let parsedFile: unknown
    try {
      parsedFile = JSON.parse(value ?? '')
    } catch {
      return this.error(`Webhook data from ${source} is not valid JSON`)
    }

    const fileData = parsedFile as {id?: unknown; label?: unknown; schema?: unknown; security?: unknown}

    if (typeof fileData?.id !== 'string') {
      return this.error(`Webhook data from ${source} must contain an "id" string property`)
    }

    const fields: ResolvedUpdateFields = {
      id: fileData.id,
      label: typeof fileData.label === 'string' ? fileData.label : undefined,
      schema: typeof fileData.schema === 'string' ? fileData.schema : undefined,
      security: fileData.security === undefined ? undefined : this.parseSecurityFromFile(fileData.security, source),
    }

    if (!this.hasUpdate(fields)) {
      return this.error(
        `Webhook data from ${source} must contain "id" and at least one of "label", "schema" or "security"`,
      )
    }

    return fields
  }

  /**
   * Resolve the update fields from the individual flags. Only `id` is mandatory
   * (prompted for when omitted). When no updatable field is supplied and the
   * command is interactive, the text fields (label and schema) are prompted for;
   * in non-interactive mode at least one field must be supplied up front.
   */
  private async resolveFromFlags(): Promise<ResolvedUpdateFields> {
    const {flags} = this

    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Id'}),
      required: true,
    })

    // `--schema` may be a path to a JSON file or the raw JSON, so resolve it as a
    // file before use. Only resolve when the flag is provided, so an omitted
    // `--schema` doesn't trip resolveFlagFile's `--force` guard.
    let schema: string | undefined
    if (flags.schema !== undefined) {
      const {value: schemaValue} = await this.resolveFlagFile('schema')
      schema = schemaValue
    }

    const security = flags['security-type'] === undefined ? undefined : await this.resolveSecurityFromFlags()

    let fields: ResolvedUpdateFields = {id, label: flags.label, schema, security}

    // No updatable field supplied as a flag. When running interactively, prompt
    // for the text fields so the user can change only the ones they want. In
    // non-interactive mode (--force) there is nothing to prompt, so
    // require at least one field up front.
    if (!this.hasUpdate(fields) && !flags.force) {
      fields = await this.promptForFields(id)
    }

    if (!this.hasUpdate(fields)) {
      this.error('Provide at least one field to update: --label, --schema or --security-type')
    }

    return fields
  }

  /**
   * Resolve the new security configuration from `--security-type` and the
   * `--hmac-*` flags. Only the HMAC properties actually provided are included,
   * so the API leaves any omitted property (e.g. the secret) unchanged. Prompts
   * for a new secret unless `--force` is set, since there is no `--hmac-secret`
   * flag; a blank answer keeps the existing secret.
   */
  private async resolveSecurityFromFlags(): Promise<UpdateWebhookListenerSecurity> {
    if (this.flags['security-type'] === 'none') {
      return {type: 'none'}
    }

    const algorithm = this.flags['hmac-algorithm'] as (typeof HMAC_ALGORITHMS)[number] | undefined
    const encoding = this.flags['hmac-encoding'] as (typeof HMAC_ENCODINGS)[number] | undefined
    const header = this.flags['hmac-header']

    let secret: string | undefined
    if (!this.flags.force) {
      const entered = await password({message: 'New HMAC secret (leave blank to keep the current secret)'})
      secret = entered === '' ? undefined : entered
    }

    return {algorithm, encoding, header, secret, type: 'hmac'}
  }
}
