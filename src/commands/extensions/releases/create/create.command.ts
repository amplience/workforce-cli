import {Flags} from '@oclif/core'

import type {ExtensionRelease, ExtensionReleaseSourceFile} from '../../../../types/extensions.js'

import {BaseCommandWithProfile} from '../../../../base-commands/base-command-with-profile.js'
import {input} from '../../../../lib/prompts.js'
import {fetchExtension} from '../../get/get.service.js'
import {createExtensionRelease, toSourceFiles} from '../releases.service.js'
import {renderCreatedExtensionRelease} from './create.presenter.js'

export default class ExtensionsReleasesCreate extends BaseCommandWithProfile<typeof ExtensionsReleasesCreate> {
  static description = 'Create an extension release on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./release.json`,
    `<%= config.bin %> <%= command.id %> --extension-id RXh0ZW5zaW9uOjMwYzkyMTBm --label "1.0.0" --source-files ./source-files.json`,
    `<%= config.bin %> <%= command.id %> --extension-id RXh0ZW5zaW9uOjMwYzkyMTBm --label "1.0.0" --source-files ./source-files.json --no-draft --latest`,
  ]
  static flags = {
    draft: Flags.boolean({
      allowNo: true,
      description: 'Whether the release is a draft (defaults to true). Use --no-draft to publish on creation.',
      exclusive: ['file'],
    }),
    'extension-id': Flags.string({
      description: 'The id of the extension to create the release for.',
      exclusive: ['file'],
    }),
    file: Flags.string({
      description:
        'Path to a release JSON file (as produced by "extensions releases get --json" or "extensions releases export"), or the raw contents.',
      exclusive: ['draft', 'extension-id', 'label', 'latest', 'release-notes', 'source-files'],
    }),
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.'}),
    label: Flags.string({
      description: 'The label of the release (e.g. a version number).',
      exclusive: ['file'],
    }),
    latest: Flags.boolean({
      allowNo: true,
      description: 'Whether to mark the release as latest (defaults to false).',
      exclusive: ['file'],
    }),
    'release-notes': Flags.string({description: 'Release notes for the release.', exclusive: ['file']}),
    'source-files': Flags.string({
      description: 'Path to a JSON file (or the raw JSON) containing an array of {path, content} source files.',
      exclusive: ['file'],
    }),
  }

  async run(): Promise<ExtensionRelease> {
    const {flags} = this

    let draft: boolean | undefined
    let extensionId: string
    let label: string
    let latest: boolean | undefined
    let releaseNotes: string | undefined
    let sourceFiles: ExtensionReleaseSourceFile[]

    if (flags.file === undefined) {
      const {value: sourceFilesRaw} = await this.resolveFlagFile('source-files', {
        prompt: () => input({message: 'Source files (JSON array of {path, content})'}),
        required: true,
      })
      sourceFiles = this.parseSourceFiles(sourceFilesRaw)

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

      releaseNotes = flags['release-notes']
      draft = flags.draft
      latest = flags.latest
    } else {
      // The `--file` flag may point at an exported release file or contain the
      // raw JSON directly. `resolveFlagFile` reads the file when the value is a
      // path to one, otherwise it uses the value as-is.
      const {source, value} = await this.resolveFlagFile('file', {required: true})

      let parsedFile: unknown
      try {
        parsedFile = JSON.parse(value ?? '')
      } catch {
        return this.error(`Extension release data from ${source} is not valid JSON`)
      }

      const fileData = parsedFile as {
        draft?: unknown
        extension?: {id?: unknown}
        label?: unknown
        latest?: unknown
        releaseNotes?: unknown
        sourceFiles?: unknown
      }

      if (typeof fileData?.extension?.id !== 'string' || typeof fileData?.label !== 'string') {
        return this.error(
          `Extension release data from ${source} must contain an "extension" object with an "id" string and a "label" string property`,
        )
      }

      const fileSourceFiles = toSourceFiles(fileData.sourceFiles)
      if (fileSourceFiles === null) {
        return this.error(
          `Extension release data from ${source} must contain a "sourceFiles" array of {path, content} objects`,
        )
      }

      extensionId = fileData.extension.id
      label = fileData.label
      sourceFiles = fileSourceFiles
      releaseNotes = typeof fileData.releaseNotes === 'string' ? fileData.releaseNotes : undefined
      draft = typeof fileData.draft === 'boolean' ? fileData.draft : undefined
      latest = typeof fileData.latest === 'boolean' ? fileData.latest : undefined
    }

    // A release changes its extension, so the extension must belong to the hub.
    const extensionHubId = await this.withProgress('Checking extension...', async () => {
      const extension = await fetchExtension(this.profile.token, extensionId)
      return extension?.cmsHub.id
    })

    if (extensionHubId !== this.profile.hubId) {
      this.error(`Extension "${extensionId}" does not exist on the hub assigned to profile "${this.profile.name}"`)
    }

    const confirmed = await this.confirm(`Are you sure you want to create release "${label}"?`)

    if (!confirmed) {
      return this.abort()
    }

    const created = await this.withProgress('Creating extension release...', () =>
      createExtensionRelease(this.profile.token, {
        draft,
        extensionId,
        label,
        latest,
        releaseNotes,
        sourceFiles,
      }),
    )

    this.log(renderCreatedExtensionRelease(created))

    return created
  }

  /**
   * Parse the raw `--source-files` value (JSON) into an array of source files,
   * erroring (and halting the command) when it is not valid JSON or not an array
   * of {path, content} objects.
   */
  private parseSourceFiles(raw: string | undefined): ExtensionReleaseSourceFile[] {
    let parsed: unknown
    try {
      parsed = JSON.parse(raw ?? '')
    } catch {
      return this.error('The --source-files value is not valid JSON')
    }

    const sourceFiles = toSourceFiles(parsed)
    if (sourceFiles === null) {
      return this.error('The --source-files value must be a JSON array of {path, content} objects')
    }

    return sourceFiles
  }
}
