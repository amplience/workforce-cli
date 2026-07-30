import {Flags} from '@oclif/core'

import type {CreateWebhookListenerSecurity, WebhookListener} from '../../../types/webhooks.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input, password, select} from '../../../lib/prompts.js'
import {createWebhookListener} from '../webhooks.service.js'
import {renderCreatedWebhookListener} from './create.presenter.js'

const HMAC_ALGORITHMS = ['SHA1', 'SHA256', 'SHA512'] as const
const HMAC_ENCODINGS = ['BASE64', 'HEX'] as const

type ResolvedCreateFields = {
  label: string
  schema: string
  security: CreateWebhookListenerSecurity
}

export default class WebhooksCreate extends BaseCommandWithProfile<typeof WebhooksCreate> {
  static description = 'Create a webhook on the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./exported-webhook.json`,
    `<%= config.bin %> <%= command.id %> --label "Order created" --schema ./schema.json --security-type none`,
    `<%= config.bin %> <%= command.id %> --label "Order created" --schema ./schema.json --security-type hmac --hmac-header X-Amplience-Signature --hmac-algorithm SHA256 --hmac-encoding HEX`,
  ]
  static flags = {
    file: Flags.string({
      char: 'F',
      description:
        'Path to a JSON file (or the raw contents) containing label, schema and security, instead of passing the other flags. The webhook secret must still be provided interactively unless included directly in the file',
      exclusive: ['label', 'schema', 'security-type', 'hmac-header', 'hmac-algorithm', 'hmac-encoding'],
    }),
    force: Flags.boolean({description: 'Skip the confirmation prompt'}),
    'hmac-algorithm': Flags.string({
      description: 'The HMAC algorithm used to sign the webhook payload',
      exclusive: ['file'],
      options: HMAC_ALGORITHMS,
    }),
    'hmac-encoding': Flags.string({
      description: 'The encoding of the HMAC digest',
      exclusive: ['file'],
      options: HMAC_ENCODINGS,
    }),
    'hmac-header': Flags.string({
      description: 'The HTTP header used to send the HMAC signature',
      exclusive: ['file'],
    }),
    label: Flags.string({char: 'l', description: 'The label of the webhook', exclusive: ['file']}),
    schema: Flags.string({
      char: 's',
      description: 'Path to a JSON file (or the raw JSON) containing the webhook payload schema',
      exclusive: ['file'],
    }),
    'security-type': Flags.string({
      description: 'The type of security for the webhook',
      exclusive: ['file'],
      options: ['hmac', 'none'],
    }),
  }

  async run(): Promise<WebhookListener> {
    const {hubId, token} = this.profile

    const fields = this.flags.file === undefined ? await this.resolveFromFlags() : await this.resolveFromFile()

    const confirmed = await this.confirm(`Are you sure you want to create webhook "${fields.label}"?`)

    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }

    const created = await this.withProgress('Creating webhook...', () =>
      createWebhookListener(token, {
        cmsHubId: hubId,
        label: fields.label,
        schema: fields.schema,
        security: fields.security,
      }),
    )

    this.log(renderCreatedWebhookListener(created))

    return created
  }

  /**
   * Parse the `security` property of a `--file` payload into a
   * `CreateWebhookListenerSecurity`, erroring (and halting the command) when it
   * is missing or malformed.
   */
  private parseSecurityFromFile(raw: unknown, source: string): CreateWebhookListenerSecurity {
    const security = raw as Partial<CreateWebhookListenerSecurity> | undefined

    if (security?.type === 'none') {
      return {type: 'none'}
    }

    if (security?.type !== 'hmac') {
      return this.error(`Webhook data from ${source} must contain a "security" object with "type": "hmac" or "none"`)
    }

    const {algorithm, encoding, header, secret} = security

    if (
      typeof header !== 'string' ||
      typeof secret !== 'string' ||
      !HMAC_ALGORITHMS.includes(algorithm as (typeof HMAC_ALGORITHMS)[number]) ||
      !HMAC_ENCODINGS.includes(encoding as (typeof HMAC_ENCODINGS)[number])
    ) {
      return this.error(
        `Webhook data from ${source} HMAC security must contain "header", "secret" strings and valid "algorithm" (${HMAC_ALGORITHMS.join(', ')}) and "encoding" (${HMAC_ENCODINGS.join(', ')}) values`,
      )
    }

    return {
      algorithm: algorithm as (typeof HMAC_ALGORITHMS)[number],
      encoding: encoding as (typeof HMAC_ENCODINGS)[number],
      header,
      secret,
      type: 'hmac',
    }
  }

  /** Resolve the create fields from `--file`. */
  private async resolveFromFile(): Promise<ResolvedCreateFields> {
    const {source, value} = await this.resolveFlagFile('file', {required: true})

    let parsedFile: unknown
    try {
      parsedFile = JSON.parse(value ?? '')
    } catch {
      return this.error(`Webhook data from ${source} is not valid JSON`)
    }

    const fileData = parsedFile as {label?: unknown; schema?: unknown; security?: unknown}

    if (typeof fileData?.label !== 'string' || typeof fileData?.schema !== 'string') {
      return this.error(`Webhook data from ${source} must contain "label" and "schema" string properties`)
    }

    return {
      label: fileData.label,
      schema: fileData.schema,
      security: this.parseSecurityFromFile(fileData.security, source),
    }
  }

  /** Resolve the create fields from individual flags, prompting for any that are missing. */
  private async resolveFromFlags(): Promise<ResolvedCreateFields> {
    const {value: label} = await this.resolveFlagValue('label', {
      prompt: () => input({message: 'Label'}),
      required: true,
    })
    const {value: schema} = await this.resolveFlagFile('schema', {
      prompt: () => input({message: 'Schema (JSON)'}),
      required: true,
    })
    const {value: securityType} = await this.resolveFlagValue<'hmac' | 'none'>('security-type', {
      prompt: () =>
        select({
          choices: [
            {name: 'HMAC', value: 'hmac'},
            {name: 'None (not recommended)', value: 'none'},
          ],
          message: 'Security type',
        }),
      required: true,
    })

    const security: CreateWebhookListenerSecurity =
      securityType === 'hmac' ? await this.resolveHmacSecurity() : {type: 'none'}

    return {label, schema, security}
  }

  /** Prompt for (or read from flags) the HMAC security fields. */
  private async resolveHmacSecurity(): Promise<CreateWebhookListenerSecurity> {
    const {value: header} = await this.resolveFlagValue('hmac-header', {
      prompt: () => input({message: 'HMAC header name'}),
      required: true,
    })
    const {value: algorithm} = await this.resolveFlagValue<(typeof HMAC_ALGORITHMS)[number]>('hmac-algorithm', {
      prompt: () => select({choices: HMAC_ALGORITHMS.map((value) => ({value})), message: 'HMAC algorithm'}),
      required: true,
    })
    const {value: encoding} = await this.resolveFlagValue<(typeof HMAC_ENCODINGS)[number]>('hmac-encoding', {
      prompt: () => select({choices: HMAC_ENCODINGS.map((value) => ({value})), message: 'HMAC encoding'}),
      required: true,
    })

    if (this.flags.force) {
      return this.error(
        'The webhook secret is required; it cannot be passed as a flag, so provide the full webhook via --file or run without --force',
      )
    }

    const secret = await password({message: 'HMAC secret'})

    if (!secret) {
      return this.error('The webhook secret is required')
    }

    return {algorithm, encoding, header, secret, type: 'hmac'}
  }
}
