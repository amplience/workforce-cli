import {Flags} from '@oclif/core'

import type {ExtensionInstance} from '../../../../types/extensions.js'

import {BaseCommandWithProfile} from '../../../../base-commands/base-command-with-profile.js'
import {input} from '../../../../lib/prompts.js'
import {fetchExtensionInstance} from '../get/get.service.js'
import {toEnv, updateExtensionInstance} from '../instances.service.js'
import {renderUpdatedExtensionInstance} from './update.presenter.js'

type ResolvedInstanceFields = {
  description?: string
  env?: unknown
  extensionReleaseId?: string
  id: string
  label?: string
}

/** Treat a blank (or whitespace-only) interactive answer as "leave unchanged". */
const blankToUndefined = (value: string | undefined): string | undefined =>
  value === undefined || value.trim() === '' ? undefined : value

export default class ExtensionsInstancesUpdate extends BaseCommandWithProfile<typeof ExtensionsInstancesUpdate> {
  static description = 'Update an extension instance on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uSW5zdGFuY2U6MzBmYg== --label "New label"`,
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uSW5zdGFuY2U6MzBmYg== --env ./env.json`,
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uSW5zdGFuY2U6MzBmYg== --extension-release-id RXh0ZW5zaW9uUmVsZWFzZTozMGZi`,
    `<%= config.bin %> <%= command.id %> --file ./instance.json`,
  ]
  static flags = {
    description: Flags.string({description: 'The new description of the instance.'}),
    env: Flags.string({
      description: 'Path to a JSON file (or the raw JSON) containing the new env configuration for the instance.',
    }),
    'extension-release-id': Flags.string({
      description: 'The id of the extension release to pin the instance to.',
    }),
    file: Flags.string({
      description:
        'Path to an instance JSON file (as produced by "extensions instances get --json" or "extensions instances export"), or the raw contents, to update from instead of the other flags.',
      exclusive: ['description', 'env', 'extension-release-id', 'id', 'label'],
    }),
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.'}),
    id: Flags.string({description: 'The id of the extension instance to update.'}),
    label: Flags.string({description: 'The new label of the instance.'}),
  }

  async run(): Promise<ExtensionInstance> {
    const fields = this.flags.file === undefined ? await this.resolveFromFlags() : await this.resolveFromFile()

    const ownerHubId = await this.withProgress('Checking extension instance...', async () => {
      const entity = await fetchExtensionInstance(this.profile.token, fields.id)
      return entity?.cmsHub.id
    })

    if (ownerHubId !== this.profile.hubId) {
      this.error(
        `Extension instance "${fields.id}" does not exist on the hub assigned to profile "${this.profile.name}"`,
      )
    }

    const confirmed = await this.confirm(`Are you sure you want to update instance "${fields.id}"?`)

    if (!confirmed) {
      return this.abort()
    }

    const updated = await this.withProgress('Updating extension instance...', () =>
      updateExtensionInstance(this.profile.token, fields),
    )

    this.log(renderUpdatedExtensionInstance(updated))

    return updated
  }

  /** Whether at least one updatable field (other than the id) is present. */
  private hasUpdate(fields: ResolvedInstanceFields): boolean {
    return (
      fields.label !== undefined ||
      fields.description !== undefined ||
      fields.extensionReleaseId !== undefined ||
      fields.env !== undefined
    )
  }

  /**
   * Parse the raw `--env` value (JSON) into a value for the env argument,
   * erroring (and halting the command) when it is not valid JSON.
   */
  private parseEnv(raw: string): unknown {
    const env = toEnv(raw)
    if (env === null) {
      return this.error('The --env value is not valid JSON')
    }

    return env
  }

  /**
   * Interactively prompt for the text fields (label and description), treating a
   * blank answer as "leave unchanged". Used when the command is run without any
   * update flags so the user can fill in only the fields they want to change.
   */
  private async promptForFields(id: string): Promise<ResolvedInstanceFields> {
    const label = blankToUndefined(await input({message: 'Label'}))
    const description = blankToUndefined(await input({message: 'Description'}))

    return {description, id, label}
  }

  /**
   * Resolve the instance fields from the `--file` flag. The value may point at a
   * file or contain the raw JSON directly. Only `id` is mandatory; at least one
   * updatable property must also be present. Errors (halting the command) when
   * the data is not valid JSON or does not meet those requirements.
   */
  private async resolveFromFile(): Promise<ResolvedInstanceFields> {
    const {source, value} = await this.resolveFlagFile('file')

    let parsedFile: unknown
    try {
      parsedFile = JSON.parse(value ?? '')
    } catch {
      return this.error(`Extension instance data from ${source} is not valid JSON`)
    }

    const fileData = parsedFile as {
      description?: unknown
      env?: unknown
      extensionRelease?: null | {id?: unknown}
      id?: unknown
      label?: unknown
    }

    if (typeof fileData?.id !== 'string') {
      return this.error(`Extension instance data from ${source} must contain an "id" string property`)
    }

    const fields: ResolvedInstanceFields = {
      description: typeof fileData.description === 'string' ? fileData.description : undefined,
      env: fileData.env,
      extensionReleaseId: typeof fileData.extensionRelease?.id === 'string' ? fileData.extensionRelease.id : undefined,
      id: fileData.id,
      label: typeof fileData.label === 'string' ? fileData.label : undefined,
    }

    if (!this.hasUpdate(fields)) {
      return this.error(
        `Extension instance data from ${source} must contain "id" and at least one of "label", "description", "extensionReleaseId" or "env"`,
      )
    }

    return fields
  }

  /**
   * Resolve the instance fields from the individual flags. Only `id` is mandatory
   * (prompted for when omitted). When no updatable field is supplied and the
   * command is interactive, the text fields (label and description) are prompted
   * for; in non-interactive mode at least one field must be supplied up front.
   */
  private async resolveFromFlags(): Promise<ResolvedInstanceFields> {
    const {flags} = this

    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Extension instance ID'}),
      required: true,
    })

    // `--env` may be a path to a JSON file or the raw JSON, so resolve it as a
    // file before parsing (matching `instances create`). Only resolve when the
    // flag is provided, so an omitted `--env` doesn't trip resolveFlagFile's
    // `--force` guard.
    let env: unknown
    if (this.flags.env !== undefined) {
      const {value: envRaw} = await this.resolveFlagFile('env')
      env = this.parseEnv(envRaw ?? '')
    }

    let fields: ResolvedInstanceFields = {
      description: flags.description,
      env,
      extensionReleaseId: flags['extension-release-id'],
      id,
      label: flags.label,
    }

    // No updatable field supplied as a flag. When running interactively, prompt
    // for the text fields so the user can change only the ones they want. When
    // non-interactive there is nothing to prompt, so require at least one field up front.
    if (!this.hasUpdate(fields) && this.isInteractive()) {
      fields = await this.promptForFields(id)
    }

    if (!this.hasUpdate(fields)) {
      this.error('Provide at least one field to update: --label, --description, --extension-release-id or --env')
    }

    return fields
  }
}
