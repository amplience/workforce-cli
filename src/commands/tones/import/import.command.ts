import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {FileLogger} from '../../../lib/file-logger.js'
import {emitActionLog} from '../../../lib/import/action-log.js'
import {forEachWithProgress} from '../../../lib/import/progress-loop.js'
import {confirm, input} from '../../../lib/prompts.js'
import {buildImportSummary, formatResultLines, renderImportSummary} from './import.presenter.js'
import {
  createImportContext,
  fetchExistingTones,
  findDuplicateLabels,
  ImportResult,
  ImportSummary,
  ImportTone,
  importTone,
  parseTones,
} from './import.service.js'

export default class TonesImport extends BaseCommandWithProfile<typeof TonesImport> {
  static description = 'Import tones of voice from a .json or .jsonl file into the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl`,
    `<%= config.bin %> <%= command.id %> --file ./export.json`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --replace`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --replace --force`,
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
    replace: Flags.boolean({
      allowNo: true,
      char: 'r',
      description: 'Replace tones that already exist on the hub',
      required: false,
    }),
  }

  async run(): Promise<ImportSummary> {
    const {hubId, token} = this.profile

    const {source, value: contents} = await this.resolveFlagFile('file', {
      prompt: () => input({message: 'Path to a .json or .jsonl file to import, or the file contents'}),
      required: true,
    })

    const tones = this.parseTonesContent(contents, source)
    const total = tones.length
    const toneWord = total === 1 ? 'tone' : 'tones'

    const replace = await this.resolveFlagBoolean('replace', {
      default: false,
      prompt: () =>
        confirm({
          default: false,
          message: 'Replace tones that already exist?',
        }),
    })

    const dryRun = this.flags['dry-run']

    // Tones are matched by label (name) rather than id, because ids are not
    // stable across hubs. Load the existing tones up front so each imported tone
    // can be resolved to an existing one to update, or created when none matches.
    // A label used by more than one tone — in the import file or on the hub — is
    // ambiguous, so those tones are ignored rather than updated.
    const {byLabel: existingByLabel, duplicateLabels: duplicateExistingLabels} = await this.withProgress(
      'Loading existing tones of voice...',
      () => fetchExistingTones(token, hubId),
    )

    const duplicateImportLabels = findDuplicateLabels(tones)

    const isAmbiguous = (tone: ImportTone): boolean =>
      duplicateImportLabels.has(tone.label) || duplicateExistingLabels.has(tone.label)

    const importable = tones.filter((tone) => !isAmbiguous(tone))
    const toUpdate = replace ? importable.filter((tone) => existingByLabel.has(tone.label)).length : 0
    const toCreate = importable.filter((tone) => !existingByLabel.has(tone.label)).length
    const toSkip = tones.length - toUpdate - toCreate

    if (!dryRun) {
      const confirmed = await this.confirm(
        `You are about to create ${toCreate}, update ${toUpdate} and skip ${toSkip} tones. Are you sure?`,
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
      replace,
      token,
    })

    const log = FileLogger.open(
      this.flags['log-file'],
      `${dryRun ? 'dry run: ' : ''}import ${total} tone(s) from ${source}`,
    )

    this.log(`${dryRun ? 'Previewing import of' : 'Importing'} ${total} ${toneWord} from ${source}...`)
    this.log('')

    const results = await forEachWithProgress<ImportTone, ImportResult>(tones, {
      label: (tone) => `Importing tone "${tone.label}"`,
      onResult: (result, _item, _index, spinner) =>
        emitActionLog({
          failed: result.action === 'failed',
          lines: formatResultLines(result, dryRun),
          log,
          spinner,
        }),
      process(tone) {
        return importTone(context, tone)
      },
    })

    await log?.close()

    const summary = buildImportSummary(results, {dryRun})

    this.log('')
    this.log(renderImportSummary(summary))

    return summary
  }

  private parseTonesContent(contents: string, source: string): ImportTone[] {
    let tones
    try {
      tones = parseTones(contents)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : `Could not parse ${source}`)
    }

    if (tones.length === 0) {
      return this.error(`No tones found in ${source}`)
    }

    return tones
  }
}
