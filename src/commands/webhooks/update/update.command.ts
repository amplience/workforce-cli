import {Flags} from '@oclif/core'

import type {UpdateWebhookListenerSecurity, WebhookListener} from '../../../types/webhooks.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {confirm, input, password, select} from '../../../lib/prompts.js'
import {stripTrailingNewline} from '../../../lib/secret-file.js'
import {isSecretPlaceholder} from '../../../lib/secret-placeholder.js'
import {fetchWebhookListener} from '../get/get.service.js'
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

const blankToUndefined = (value: string | undefined): string | undefined =>
  value === undefined || value.trim() === '' ? undefined : value

export default class WebhooksUpdate extends BaseCommandWithProfile<typeof WebhooksUpdate> {
  static description = 'Update a webhook on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --label "New label"`,
    `<%= config.bin %> <%= command.id %> --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --schema ./schema.json`,
    `<%= config.bin %> <%= command.id %> --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --security-type hmac --hmac-header X-New-Header`,
    `<%= config.bin %> <%= command.id %> --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --security-type hmac --secret-file ./secret.txt`,
    `<%= config.bin %> <%= command.id %> --file ./webhook.json`,
  ]
  static flags = {
    file: Flags.string({
      description:
        'Path to a webhook JSON file (as produced by "webhooks get --json" or "webhooks export"), or the raw contents, to update from instead of the other flags. A placeholder secret from an export leaves the current secret unchanged.',
      exclusive: [
        'id',
        'label',
        'schema',
        'security-type',
        'hmac-header',
        'hmac-algorithm',
        'hmac-encoding',
        'secret-file',
      ],
    }),
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.'}),
    'hmac-algorithm': Flags.string({
      description: 'The new HMAC algorithm used to sign the webhook payload.',
      exclusive: ['file'],
      options: HMAC_ALGORITHMS,
    }),
    'hmac-encoding': Flags.string({
      description: 'The new encoding of the HMAC digest.',
      exclusive: ['file'],
      options: HMAC_ENCODINGS,
    }),
    'hmac-header': Flags.string({
      description: 'The new HTTP header used to send the HMAC signature.',
      exclusive: ['file'],
    }),
    id: Flags.string({description: 'The id of the webhook to update.', exclusive: ['file']}),
    label: Flags.string({description: 'The new label of the webhook.', exclusive: ['file']}),
    schema: Flags.string({
      description: 'Path to a JSON file (or the raw JSON) containing the new webhook payload schema.',
      exclusive: ['file'],
    }),
    'secret-file': Flags.string({
      description:
        'Path to a plain-text file containing the webhook signing secret (not JSON), or "-" to read it from stdin. See https://github.com/amplience/workforce-cli/blob/main/docs/user-guides/supply-secrets.md#webhook-secret-file for the format.',
      exclusive: ['file'],
      required: false,
    }),
    'security-type': Flags.string({
      description:
        'The new type of security for the webhook. For "hmac", only the fields provided via --hmac-* are changed; the rest are left as-is.',
      exclusive: ['file'],
      options: ['hmac', 'none'],
    }),
  }

  async run(): Promise<WebhookListener> {
    const fields = this.flags.file === undefined ? await this.resolveFromFlags() : await this.resolveFromFile()

    const ownerHubId = await this.withProgress('Checking webhook...', async () => {
      const entity = await fetchWebhookListener(this.profile.token, fields.id)
      return entity?.cmsHub.id
    })

    if (ownerHubId !== this.profile.hubId) {
      this.error(`Webhook "${fields.id}" does not exist on the hub assigned to profile "${this.profile.name}"`)
    }

    const confirmed = await this.confirm(`Are you sure you want to update webhook "${fields.id}"?`)

    if (!confirmed) {
      return this.abort()
    }

    const updated = await this.withProgress('Updating webhook...', () =>
      updateWebhookListener(this.profile.token, fields),
    )

    this.log(renderUpdatedWebhookListener(updated))

    return updated
  }

  private hasUpdate(fields: ResolvedUpdateFields): boolean {
    return fields.label !== undefined || fields.schema !== undefined || fields.security !== undefined
  }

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
      secret: secret !== undefined && isSecretPlaceholder(secret, 'WEBHOOKS') ? undefined : secret,
      type: 'hmac',
    }
  }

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

  private async resolveFromFlags(): Promise<ResolvedUpdateFields> {
    const {flags} = this

    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Webhook ID'}),
      required: true,
    })

    if (flags['security-type'] !== 'hmac' && flags['secret-file'] !== undefined) {
      this.error('The webhook secret can only be set with --security-type hmac')
    }

    // `--schema` may be a path to a JSON file or the raw JSON, so resolve it as a file before use.
    const {value: schema} = await this.resolveFlagFile('schema')

    const security = flags['security-type'] === undefined ? undefined : await this.resolveSecurityFromFlags()

    let fields: ResolvedUpdateFields = {id, label: flags.label, schema, security}

    if (!this.hasUpdate(fields) && this.isInteractive()) {
      fields = await this.promptForFields(id)
    }

    if (!this.hasUpdate(fields)) {
      this.error('Provide at least one field to update: --label, --schema or --security-type')
    }

    return fields
  }

  private async resolveSecurityFromFlags(): Promise<UpdateWebhookListenerSecurity> {
    if (this.flags['security-type'] === 'none') {
      return {type: 'none'}
    }

    const algorithm = this.flags['hmac-algorithm'] as (typeof HMAC_ALGORITHMS)[number] | undefined
    const encoding = this.flags['hmac-encoding'] as (typeof HMAC_ENCODINGS)[number] | undefined
    const header = this.flags['hmac-header']

    const {value: rawSecret} = await this.resolveFlagFile('secret-file', {
      prompt: () => password({mask: true, message: 'New HMAC secret (leave blank to keep the current secret)'}),
      strict: 'flag',
    })
    const secret = rawSecret ? stripTrailingNewline(rawSecret) || undefined : undefined

    if (secret === undefined && this.flags['secret-file'] !== undefined) {
      this.error('The webhook secret must not be empty')
    }

    return {algorithm, encoding, header, secret, type: 'hmac'}
  }
}
