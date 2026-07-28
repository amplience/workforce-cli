import {Flags} from '@oclif/core'

import type {ImportResult, ImportSummary} from '../../../types/import.js'

import {BaseImportCommand} from '../../../base-commands/import-command.js'
import {importFlags} from '../../../lib/import/import-flags.js'
import {confirm} from '../../../lib/prompts.js'
import {formatResultLines} from './import.presenter.js'
import {
  applyTonePlan,
  fetchExistingTonesByLabel,
  ImportTone,
  parseTones,
  planCounts,
  planToneImport,
  TonePlan,
  toPlannedResult,
} from './import.service.js'

export default class TonesImport extends BaseImportCommand<typeof TonesImport> {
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
    ...importFlags({fileChar: 'F', forceChar: 'f', noun: 'tones'}),
    replace: Flags.boolean({
      allowNo: true,
      char: 'r',
      description: 'Replace tones that already exist on the hub',
      required: false,
    }),
  }

  async run(): Promise<ImportSummary> {
    const {hubId, token} = this.profile

    const {items: tones, source} = await this.resolveImportItems<ImportTone>({
      emptyMessage: (src) => `No tones found in ${src}`,
      parse: parseTones,
    })

    const replace = await this.resolveFlagBoolean('replace', {
      default: false,
      prompt: () =>
        confirm({
          default: false,
          message: 'Replace tones that already exist?',
        }),
    })

    const existingByLabel = await this.withProgress('Loading existing tones of voice...', () =>
      fetchExistingTonesByLabel(token, hubId),
    )

    const plans = planToneImport(tones, existingByLabel, {replace})
    const counts = planCounts(plans)

    if (!this.dryRun) {
      const confirmed = await this.confirm(
        `You are about to create ${counts.create} and update ${counts.update} tones. Are you sure?`,
      )

      if (!confirmed) {
        return this.error('Aborted', {exit: 1})
      }
    }

    return this.runImport<TonePlan, ImportResult>({
      formatResultLines,
      items: plans,
      label: (plan) => `Importing tone "${plan.tone.label}"`,
      noun: {plural: 'tones', singular: 'tone'},
      process: (plan) => (this.dryRun ? Promise.resolve(toPlannedResult(plan)) : applyTonePlan(token, hubId, plan)),
      source,
    })
  }
}
