import {Flags} from '@oclif/core'

import type {ExtensionInstance} from '../../../../types/extensions.js'

import {BaseCommandWithProfile} from '../../../../base-commands/base-command-with-profile.js'
import {input} from '../../../../lib/prompts.js'
import {fetchExtension} from '../../get/get.service.js'
import {fetchExtensionRelease} from '../../releases/get/get.service.js'
import {createExtensionInstance, toEnv} from '../instances.service.js'
import {renderCreatedExtensionInstance} from './create.presenter.js'

export default class ExtensionsInstancesCreate extends BaseCommandWithProfile<typeof ExtensionsInstancesCreate> {
  static description = 'Create an extension instance for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./exported-instance.json`,
    `<%= config.bin %> <%= command.id %> --extension-id RXh0ZW5zaW9uOjMwZmI= --label "My instance" --env ./env.json`,
    `<%= config.bin %> <%= command.id %> --extension-id RXh0ZW5zaW9uOjMwZmI= --label "My instance" --env '{"key":"value"}' --extension-release-id RXh0ZW5zaW9uUmVsZWFzZTozMGZi`,
  ]
  static flags = {
    description: Flags.string({description: 'The description of the instance', exclusive: ['file']}),
    env: Flags.string({
      description: 'Path to a JSON file (or the raw JSON) containing the env configuration for the instance',
      exclusive: ['file'],
    }),
    'extension-id': Flags.string({
      description: 'The id of the extension to create the instance for',
      exclusive: ['file'],
    }),
    'extension-release-id': Flags.string({
      description: 'The id of the extension release to pin the instance to',
      exclusive: ['file'],
    }),
    file: Flags.string({
      description:
        'Path to an instance JSON file (as produced by "extensions instances get --json" or "extensions instances export"), or the raw contents',
      exclusive: ['description', 'env', 'extension-id', 'extension-release-id', 'label'],
    }),
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt'}),
    label: Flags.string({description: 'The label of the instance', exclusive: ['file']}),
  }

  async run(): Promise<ExtensionInstance> {
    const {flags} = this

    let description: string | undefined
    let env: unknown
    let extensionId: string
    let extensionReleaseId: string | undefined
    let label: string

    if (flags.file === undefined) {
      extensionId = (
        await this.resolveFlagValue('extension-id', {
          prompt: () => input({message: 'Extension id'}),
          required: true,
        })
      ).value
      label = (
        await this.resolveFlagValue('label', {
          prompt: () => input({message: 'Label'}),
          required: true,
        })
      ).value

      const {value: envRaw} = await this.resolveFlagFile('env', {
        prompt: () => input({message: 'Env (JSON)'}),
        required: true,
      })
      env = this.parseEnv(envRaw)

      description = flags.description
      extensionReleaseId = flags['extension-release-id']
    } else {
      // The `--file` flag may point at an exported instance file or contain the
      // raw JSON directly. `resolveFlagFile` reads the file when the value is a
      // path to one, otherwise it uses the value as-is.
      const {source, value} = await this.resolveFlagFile('file', {required: true})

      let parsedFile: unknown
      try {
        parsedFile = JSON.parse(value ?? '')
      } catch {
        return this.error(`Extension instance data from ${source} is not valid JSON`)
      }

      const fileData = parsedFile as {
        description?: unknown
        env?: unknown
        extension?: {id?: unknown}
        extensionRelease?: null | {id?: unknown}
        label?: unknown
      }

      if (typeof fileData?.extension?.id !== 'string' || typeof fileData?.label !== 'string') {
        return this.error(
          `Extension instance data from ${source} must contain an "extension" object with an "id" string and a "label" string property`,
        )
      }

      if (fileData.env === undefined) {
        return this.error(`Extension instance data from ${source} must contain an "env" property`)
      }

      extensionId = fileData.extension.id
      label = fileData.label
      env = fileData.env
      description = typeof fileData.description === 'string' ? fileData.description : undefined
      extensionReleaseId =
        typeof fileData.extensionRelease?.id === 'string' ? fileData.extensionRelease.id : undefined
    }

    await this.checkReferencesOnProfileHub(extensionId, extensionReleaseId)

    const confirmed = await this.confirm(`Are you sure you want to create instance "${label}"?`)

    if (!confirmed) {
      return this.abort()
    }

    const created = await this.withProgress('Creating extension instance...', () =>
      createExtensionInstance(this.profile.token, {
        cmsHubId: this.profile.hubId,
        description,
        env,
        extensionId,
        extensionReleaseId,
        label,
      }),
    )

    this.log(renderCreatedExtensionInstance(created))

    return created
  }

  /**
   * The instance is created on the profile's hub, but its extension and release
   * could come from any hub. Public extensions and those whose owning hub
   * reports no READ permission are globally managed and can still be used.
   */
  private async checkReferencesOnProfileHub(extensionId: string, extensionReleaseId?: string): Promise<void> {
    const {hubId, name, token} = this.profile
    const extension = await this.withProgress('Checking extension...', () => fetchExtension(token, extensionId))
    const permissions = extension?.cmsHub.userPermissions
    const isGloballyManaged =
      extension?.visibility === 'PUBLIC' || (permissions !== undefined && !permissions.includes('READ'))

    if (extension === undefined || (extension.cmsHub.id !== hubId && !isGloballyManaged)) {
      this.error(`Extension "${extensionId}" does not exist on the hub assigned to profile "${name}"`)
    }

    if (extensionReleaseId === undefined) {
      return
    }

    const release = await this.withProgress('Checking extension release...', () =>
      fetchExtensionRelease(token, extensionReleaseId),
    )

    if (release?.extension.id !== extensionId) {
      this.error(`Extension release "${extensionReleaseId}" is not a release of extension "${extensionId}"`)
    }
  }

  /**
   * Parse the raw `--env` value (JSON) into a value for the env argument,
   * erroring (and halting the command) when it is not valid JSON.
   */
  private parseEnv(raw: string | undefined): unknown {
    const env = toEnv(raw ?? '')
    if (env === null) {
      return this.error('The --env value is not valid JSON')
    }

    return env
  }
}
