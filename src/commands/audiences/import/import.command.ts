import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {FileLogger} from '../../../lib/file-logger.js'
import {emitActionLog} from '../../../lib/import/action-log.js'
import {forEachWithProgress} from '../../../lib/import/progress-loop.js'
import {input} from '../../../lib/prompts.js'
import {AudienceImportSummary, buildImportSummary, formatResultLines, renderImportSummary} from './import.presenter.js'
import {
  AudienceImportResult,
  createImportContext,
  fetchExistingAudiences,
  findDuplicateLabels,
  ImportAudience,
  importAudience,
  parseAudiences,
} from './import.service.js'

export default class AudiencesImport extends BaseCommandWithProfile<typeof AudiencesImport> {
  static description = 'Import audiences from a .json or .jsonl file into the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --force`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --log-file ./import.log 2> import.log`,
  ]
  static flags = {
    'dry-run': Flags.boolean({
      description: 'Preview the changes without applying them',
      required: false,
    }),
    file: Flags.string({
      char: 'F',
      description: 'Path to a .json or .jsonl file, or the raw file contents, to import',
      required: false,
    }),
    force: Flags.boolean({
      char: 'f',
      description: 'Skip the confirmation prompt',
      required: false,
    }),
    'log-file': Flags.string({
      description: 'Append the action log to this file, in addition to writing it to stderr',
      required: false,
    }),
  }

  async run(): Promise<AudienceImportSummary> {
    const {hubId, token} = this.profile

    const {source, value: contents} = await this.resolveFlagFile('file', {
      prompt: () => input({message: 'Path to a .json or .jsonl file to import, or the file contents'}),
      required: true,
    })

    const audiences = this.parseAudiencesContent(contents, source)
    const total = audiences.length
    const audienceWord = total === 1 ? 'audience' : 'audiences'

    const dryRun = this.flags['dry-run']

    // Audiences are matched by label rather than id, because ids are not stable
    // across hubs. A label used by more than one audience — in the import file or
    // on the hub — is ambiguous, so those audiences are ignored rather than
    // created or updated.
    const {byLabel: existingByLabel, duplicateLabels: duplicateExistingLabels} = await this.withProgress(
      'Loading existing audiences...',
      () => fetchExistingAudiences(token, hubId),
    )

    const duplicateImportLabels = findDuplicateLabels(audiences)

    const isAmbiguous = (audience: ImportAudience): boolean =>
      duplicateImportLabels.has(audience.label) || duplicateExistingLabels.has(audience.label)

    const importable = audiences.filter((audience) => !isAmbiguous(audience))
    const toUpdate = importable.filter((audience) => existingByLabel.has(audience.label)).length
    const toCreate = importable.filter((audience) => !existingByLabel.has(audience.label)).length
    const toSkip = total - toUpdate - toCreate

    if (!dryRun) {
      const confirmed = await this.confirm(
        `You are about to create ${toCreate}, update ${toUpdate} and skip ${toSkip} audiences. Are you sure?`,
      )

      if (!confirmed) {
        return this.error('Aborted', {exit: 1})
      }
    }

    const context = createImportContext({
      dryRun,
      duplicateExistingLabels,
      duplicateImportLabels,
      existingByLabel,
      hubId,
      token,
    })

    const log = FileLogger.open(
      this.flags['log-file'],
      `${dryRun ? 'dry run: ' : ''}import ${total} audience(s) from ${source}`,
    )

    this.log(`${dryRun ? 'Previewing import of' : 'Importing'} ${total} ${audienceWord} from ${source}...`)
    this.log('')

    const results = await forEachWithProgress<ImportAudience, AudienceImportResult>(audiences, {
      label: (audience) => `Importing audience "${audience.label}"`,
      onResult: (result, _item, _index, spinner) =>
        emitActionLog({
          failed: result.action === 'failed',
          lines: formatResultLines(result, dryRun),
          log,
          spinner,
        }),
      process(audience) {
        return importAudience(context, audience)
      },
    })

    await log?.close()

    const summary = buildImportSummary(results, {dryRun})

    this.log('')
    this.log(renderImportSummary(summary))

    return summary
  }

  private parseAudiencesContent(contents: string, source: string): ImportAudience[] {
    let audiences
    try {
      audiences = parseAudiences(contents)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : `Could not parse ${source}`)
    }

    if (audiences.length === 0) {
      return this.error(`No audiences found in ${source}`)
    }

    return audiences
  }
}
