import {Flags} from '@oclif/core'

import type {Tone} from '../../../types/tones.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {Spinner} from '../../../lib/progress.js'
import {confirm, input} from '../../../lib/prompts.js'
import {
  createContentGenerationTone,
  fetchAllContentGenerationTones,
  updateContentGenerationTone,
} from '../tones.service.js'
import {renderImportSummary} from './import.presenter.js'
import {ImportResult, ImportSummary, ImportTone, parseTones} from './import.service.js'

export default class TonesImport extends BaseCommandWithProfile<typeof TonesImport> {
  static description = 'Import tones of voice from a .json or .jsonl file into the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl`,
    `<%= config.bin %> <%= command.id %> --file ./export.json`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --replace`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --replace --force`,
  ]
  static flags = {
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

    const replace = await this.resolveFlagBoolean('replace', {
      default: false,
      prompt: () =>
        confirm({
          default: false,
          message: 'Replace tones that already exist?',
        }),
    })

    // Tones are matched by label (name) rather than id, because ids are not
    // stable across hubs. Load the existing tones up front so each imported tone
    // can be resolved to an existing one to update, or created when none matches.
    const existing = await this.withProgress('Loading existing tones of voice...', () =>
      fetchAllContentGenerationTones(token, hubId),
    )
    const existingByLabel = new Map(existing.map((tone) => [tone.label, tone]))

    const total = tones.length
    const toUpdate = replace ? tones.filter((tone) => existingByLabel.has(tone.label)).length : 0
    const toCreate = tones.filter((tone) => !existingByLabel.has(tone.label)).length

    const confirmed = await this.confirm(
      `You are about to create ${toCreate} and update ${toUpdate} tones. Are you sure?`,
    )

    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }

    const results: ImportResult[] = []

    this.log(`Importing ${total} ${total === 1 ? 'tone' : 'tones'} from ${source}...`)
    this.log('')

    const spinner = new Spinner('').start()

    for (let index = 0; index < total; index++) {
      const percent = Math.round(((index + 1) / total) * 100)
      const progress = `[${percent}%]`.padStart(6)
      // eslint-disable-next-line no-await-in-loop
      const result = await this.importTone({
        existingByLabel,
        hubId,
        progress,
        replace,
        spinner,
        token,
        tone: tones[index],
      })
      results.push(result)
    }

    spinner.stop()

    const summary: ImportSummary = {
      created: results.filter((result) => result.action === 'created').length,
      failed: results.filter((result) => result.action === 'failed').length,
      results,
      skipped: results.filter((result) => result.action === 'skipped').length,
      total,
      updated: results.filter((result) => result.action === 'updated').length,
    }

    this.log('')
    this.log(renderImportSummary(summary))

    return summary
  }

  /**
   * Import a single tone, matching it against the existing tones by label. When
   * a tone with the same label exists it is updated (only when `replace` is set,
   * otherwise it is skipped); when none exists it is created. Updates the spinner
   * for transient progress and persists permanent lines for skips and errors.
   */
  private async importTone(options: {
    existingByLabel: Map<string, Tone>
    hubId: string
    progress: string
    replace: boolean
    spinner: Spinner
    token: string
    tone: ImportTone
  }): Promise<ImportResult> {
    const {existingByLabel, hubId, progress, replace, spinner, token, tone} = options

    const existing = existingByLabel.get(tone.label)

    if (existing && !replace) {
      spinner.persist(`${progress} Skipping existing tone "${tone.label}" (use --replace to overwrite)`)
      return {action: 'skipped', tone}
    }

    try {
      if (existing) {
        spinner.update(`${progress} Updating tone "${tone.label}"`)
        await updateContentGenerationTone(token, {
          description: tone.description,
          id: existing.id,
          label: tone.label,
        })
        return {action: 'updated', tone}
      }

      spinner.update(`${progress} Creating tone "${tone.label}"`)
      await createContentGenerationTone(token, {
        cmsHubId: hubId,
        description: tone.description,
        label: tone.label,
      })
      return {action: 'created', tone}
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      spinner.persist(`${progress} Failed to import tone "${tone.label}": ${message}`)
      return {action: 'failed', error: message, tone}
    }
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
