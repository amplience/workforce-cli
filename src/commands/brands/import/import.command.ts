import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {FileLogger} from '../../../lib/file-logger.js'
import {emitActionLog} from '../../../lib/import/action-log.js'
import {forEachWithProgress} from '../../../lib/import/progress-loop.js'
import {input} from '../../../lib/prompts.js'
import {fetchHubName} from '../../profiles/profiles.service.js'
import {BrandImportSummary, buildImportSummary, formatResultLines, renderImportSummary} from './import.presenter.js'
import {
  BrandImportResult,
  createImportContext,
  fetchExistingBrandsByLabel,
  fetchExistingTonesByLabel,
  ImportBrand,
  importBrand,
  parseBrands,
} from './import.service.js'

export default class BrandsImport extends BaseCommandWithProfile<typeof BrandsImport> {
  static description = 'Import brands from a .json or .jsonl file into the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --with-dependencies`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --force`,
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
    'with-dependencies': Flags.boolean({
      description: 'Create any tones of voice referenced by the brands that are missing on the target hub',
      required: false,
    }),
  }

  async run(): Promise<BrandImportSummary> {
    const {hubId, token} = this.profile

    const {source, value: contents} = await this.resolveFlagFile('file', {
      prompt: () => input({message: 'Path to a .json or .jsonl file to import, or the file contents'}),
      required: true,
    })

    const brands = this.parseBrandsContent(contents, source)
    const total = brands.length
    const brandWord = total === 1 ? 'brand' : 'brands'

    const dryRun = this.flags['dry-run']
    const withDependencies = this.flags['with-dependencies']

    if (!dryRun) {
      const hubDisplay = this.flags.force ? hubId : await fetchHubName(token, hubId)
      const confirmed = await this.confirm(
        `You are about to import ${total} ${brandWord} into hub "${hubDisplay}" (${hubId}). Are you sure?`,
      )

      if (!confirmed) {
        return this.error('Aborted', {exit: 1})
      }
    }

    const [existingByLabel, tonesByLabel] = await this.withProgress('Loading existing brands and tones...', () =>
      Promise.all([fetchExistingBrandsByLabel(token, hubId), fetchExistingTonesByLabel(token, hubId)]),
    )

    const context = createImportContext({dryRun, existingByLabel, hubId, token, tonesByLabel, withDependencies})

    const log = FileLogger.open(
      this.flags['log-file'],
      `${dryRun ? 'dry run: ' : ''}import ${total} brand(s) from ${source}`,
    )

    this.log(`${dryRun ? 'Previewing import of' : 'Importing'} ${total} ${brandWord} from ${source}...`)
    this.log('')

    const results = await forEachWithProgress<ImportBrand, BrandImportResult>(brands, {
      label: (brand) => `Importing brand "${brand.label}"`,
      onResult: (result, _item, _index, spinner) =>
        emitActionLog({
          failed: result.action === 'failed',
          lines: formatResultLines(result, dryRun),
          log,
          spinner,
        }),
      process(brand) {
        return importBrand(context, brand)
      },
    })

    await log?.close()

    const summary = buildImportSummary(results, {dryRun, tonesCreated: context.createdToneLabels.size})

    this.log('')
    this.log(renderImportSummary(summary))

    return summary
  }

  private parseBrandsContent(contents: string, source: string): ImportBrand[] {
    let brands
    try {
      brands = parseBrands(contents)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : `Could not parse ${source}`)
    }

    if (brands.length === 0) {
      return this.error(`No brands found in ${source}`)
    }

    return brands
  }
}
