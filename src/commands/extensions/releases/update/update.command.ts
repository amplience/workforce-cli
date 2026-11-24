import {Flags} from '@oclif/core'

import type {ExtensionRelease, ExtensionReleaseSourceFile} from '../../../../types/extensions.js'

import {BaseCommandWithProfile} from '../../../../base-commands/base-command-with-profile.js'
import {input} from '../../../../lib/prompts.js'
import {fetchExtensionRelease} from '../get/get.service.js'
import {toSourceFiles, updateExtensionRelease} from '../releases.service.js'
import {renderUpdatedExtensionRelease} from './update.presenter.js'

type ResolvedReleaseFields = {
  deprecated?: boolean
  draft?: boolean
  id: string
  label?: string
  latest?: boolean
  releaseNotes?: string
  sourceFiles?: ExtensionReleaseSourceFile[]
}

/** Treat a blank (or whitespace-only) interactive answer as "leave unchanged". */
const blankToUndefined = (value: string | undefined): string | undefined =>
  value === undefined || value.trim() === '' ? undefined : value

export default class ExtensionsReleasesUpdate extends BaseCommandWithProfile<typeof ExtensionsReleasesUpdate> {
  static description = 'Update an extension release on the hub assigned to the default profile.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi --label "1.0.1"`,
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi --no-draft`,
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi --latest`,
    `<%= config.bin %> <%= command.id %> --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi --deprecated`,
    `<%= config.bin %> <%= command.id %> --file ./release.json`,
  ]
  static flags = {
    deprecated: Flags.boolean({
      allowNo: true,
      description: 'Whether the release is archived. Use --deprecated to archive it.',
    }),
    draft: Flags.boolean({
      allowNo: true,
      description: 'Whether the release is a draft. Use --no-draft to publish it.',
    }),
    file: Flags.string({
      description:
        'Path to a release JSON file (as produced by "extensions releases get --json" or "extensions releases export"), or the raw contents, to update from instead of the other flags.',
      exclusive: ['deprecated', 'draft', 'id', 'label', 'latest', 'release-notes', 'source-files'],
    }),
    force: Flags.boolean({char: 'f', description: 'Skip the confirmation prompt.'}),
    id: Flags.string({description: 'The id of the extension release to update.'}),
    label: Flags.string({description: 'The new label of the release.'}),
    latest: Flags.boolean({
      allowNo: true,
      description: 'Whether the release is the latest. Use --latest to mark it as latest.',
    }),
    'release-notes': Flags.string({description: 'The new release notes for the release.'}),
    'source-files': Flags.string({
      description: 'Path to a JSON file (or the raw JSON) containing an array of {path, content} source files.',
    }),
  }

  async run(): Promise<ExtensionRelease> {
    const fields = this.flags.file === undefined ? await this.resolveFromFlags() : await this.resolveFromFile()

    const ownerHubId = await this.withProgress('Checking extension release...', async () => {
      const entity = await fetchExtensionRelease(this.profile.token, fields.id)
      return entity?.extension.cmsHub?.id
    })

    if (ownerHubId !== this.profile.hubId) {
      this.error(
        `Extension release "${fields.id}" does not exist on the hub assigned to profile "${this.profile.name}"`,
      )
    }

    const confirmed = await this.confirm(`Are you sure you want to update release "${fields.id}"?`)

    if (!confirmed) {
      return this.abort()
    }

    const updated = await this.withProgress('Updating extension release...', () =>
      updateExtensionRelease(this.profile.token, fields),
    )

    this.log(renderUpdatedExtensionRelease(updated))

    return updated
  }

  /** Whether at least one updatable field (other than the id) is present. */
  private hasUpdate(fields: ResolvedReleaseFields): boolean {
    return (
      fields.label !== undefined ||
      fields.releaseNotes !== undefined ||
      fields.sourceFiles !== undefined ||
      fields.draft !== undefined ||
      fields.deprecated !== undefined ||
      fields.latest !== undefined
    )
  }

  /**
   * Parse the raw `--source-files` value (JSON) into an array of source files,
   * erroring (and halting the command) when it is not valid JSON or not an array
   * of {path, content} objects.
   */
  private parseSourceFiles(raw: string): ExtensionReleaseSourceFile[] {
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      return this.error('The --source-files value is not valid JSON')
    }

    const sourceFiles = toSourceFiles(parsed)
    if (sourceFiles === null) {
      return this.error('The --source-files value must be a JSON array of {path, content} objects')
    }

    return sourceFiles
  }

  /**
   * Interactively prompt for the text fields (label and release notes), treating
   * a blank answer as "leave unchanged". Used when the command is run without any
   * update flags so the user can fill in only the fields they want to change.
   */
  private async promptForFields(id: string): Promise<ResolvedReleaseFields> {
    const label = blankToUndefined(await input({message: 'Label'}))
    const releaseNotes = blankToUndefined(await input({message: 'Release notes'}))

    return {id, label, releaseNotes}
  }

  /**
   * Resolve the release fields from the `--file` flag. The value may point at a
   * file or contain the raw JSON directly. Only `id` is mandatory; at least one
   * updatable property must also be present. Errors (halting the command) when
   * the data is not valid JSON or does not meet those requirements.
   */
  private async resolveFromFile(): Promise<ResolvedReleaseFields> {
    const {source, value} = await this.resolveFlagFile('file')

    let parsedFile: unknown
    try {
      parsedFile = JSON.parse(value ?? '')
    } catch {
      return this.error(`Extension release data from ${source} is not valid JSON`)
    }

    const fileData = parsedFile as {
      deprecated?: unknown
      draft?: unknown
      id?: unknown
      label?: unknown
      latest?: unknown
      releaseNotes?: unknown
      sourceFiles?: unknown
    }

    if (typeof fileData?.id !== 'string') {
      return this.error(`Extension release data from ${source} must contain an "id" string property`)
    }

    let sourceFiles: ExtensionReleaseSourceFile[] | undefined
    if (fileData.sourceFiles !== undefined) {
      const parsed = toSourceFiles(fileData.sourceFiles)
      if (parsed === null) {
        return this.error(`The "sourceFiles" in ${source} must be an array of {path, content} objects`)
      }

      sourceFiles = parsed
    }

    const fields: ResolvedReleaseFields = {
      deprecated: typeof fileData.deprecated === 'boolean' ? fileData.deprecated : undefined,
      draft: typeof fileData.draft === 'boolean' ? fileData.draft : undefined,
      id: fileData.id,
      label: typeof fileData.label === 'string' ? fileData.label : undefined,
      latest: typeof fileData.latest === 'boolean' ? fileData.latest : undefined,
      releaseNotes: typeof fileData.releaseNotes === 'string' ? fileData.releaseNotes : undefined,
      sourceFiles,
    }

    if (!this.hasUpdate(fields)) {
      return this.error(
        `Extension release data from ${source} must contain "id" and at least one of "label", "releaseNotes", "sourceFiles", "draft", "deprecated" or "latest"`,
      )
    }

    return fields
  }

  /**
   * Resolve the release fields from the individual flags. The id is prompted for
   * when omitted, and when no updatable field is supplied the text fields (label
   * and release notes) are prompted for interactively.
   */
  private async resolveFromFlags(): Promise<ResolvedReleaseFields> {
    const {flags} = this

    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Extension release ID'}),
      required: true,
    })

    const sourceFilesRaw = flags['source-files']
    const sourceFiles = sourceFilesRaw === undefined ? undefined : this.parseSourceFiles(sourceFilesRaw)

    let fields: ResolvedReleaseFields = {
      deprecated: flags.deprecated,
      draft: flags.draft,
      id,
      label: flags.label,
      latest: flags.latest,
      releaseNotes: flags['release-notes'],
      sourceFiles,
    }

    // No updatable field supplied as a flag. When running interactively, prompt
    // for the text fields so the user can change only the ones they want. When
    // non-interactive there is nothing to prompt, so require at least one field up front.
    if (!this.hasUpdate(fields) && this.isInteractive()) {
      fields = await this.promptForFields(id)
    }

    if (!this.hasUpdate(fields)) {
      this.error(
        'Provide at least one field to update: --label, --release-notes, --source-files, --draft, --deprecated or --latest',
      )
    }

    return fields
  }
}
