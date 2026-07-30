import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {FileLogger} from '../../../lib/file-logger.js'
import {emitActionLog} from '../../../lib/import/action-log.js'
import {forEachWithProgress} from '../../../lib/import/progress-loop.js'
import {input} from '../../../lib/prompts.js'
import {BrandImportSummary, buildImportSummary, formatResultLines, renderImportSummary} from './import.presenter.js'
import {
  BrandImportResult,
  createImportContext,
  fetchExistingBrands,
  fetchExistingTones,
  findAmbiguousToneLabels,
  findDuplicateLabels,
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
      description: 'Create or update the tones of voice referenced by the brands on the target hub',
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

    // Brands are matched by label rather than id, because ids are not stable
    // across hubs. A label used by more than one brand — in the import file or on
    // the hub — is ambiguous, so those brands are ignored rather than created or
    // updated. The same applies to a brand's referenced tone, but only when
    // --with-dependencies is set: a tone label shared by more than one tone id in
    // the import data, or by more than one existing tone on the hub, is ambiguous,
    // so brands referencing it are skipped. Without --with-dependencies the tone
    // is ignored, so tone ambiguity does not block the brand.
    const [
      {byLabel: existingByLabel, duplicateLabels: duplicateExistingLabels},
      {byLabel: tonesByLabel, duplicateLabels: duplicateExistingToneLabels},
    ] = await this.withProgress('Loading existing brands and tones...', () =>
      Promise.all([fetchExistingBrands(token, hubId), fetchExistingTones(token, hubId)]),
    )

    const duplicateImportLabels = findDuplicateLabels(brands)
    const ambiguousImportToneLabels = findAmbiguousToneLabels(brands)

    const hasAmbiguousTone = (brand: ImportBrand): boolean =>
      withDependencies &&
      brand.toneLabel !== undefined &&
      (ambiguousImportToneLabels.has(brand.toneLabel) || duplicateExistingToneLabels.has(brand.toneLabel))

    const isAmbiguous = (brand: ImportBrand): boolean =>
      duplicateImportLabels.has(brand.label) || duplicateExistingLabels.has(brand.label) || hasAmbiguousTone(brand)

    const importable = brands.filter((brand) => !isAmbiguous(brand))
    const toUpdate = importable.filter((brand) => existingByLabel.has(brand.label)).length
    const toCreate = importable.filter((brand) => !existingByLabel.has(brand.label)).length
    const toSkip = total - toUpdate - toCreate

    if (!dryRun) {
      const confirmed = await this.confirm(
        `You are about to create ${toCreate}, update ${toUpdate} and skip ${toSkip} brands. Are you sure?`,
      )

      if (!confirmed) {
        return this.error('Aborted', {exit: 1})
      }
    }

    const context = createImportContext({
      ambiguousImportToneLabels,
      dryRun,
      duplicateExistingLabels,
      duplicateExistingToneLabels,
      duplicateImportLabels,
      existingByLabel,
      hubId,
      token,
      tonesByLabel,
      withDependencies,
    })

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

    const summary = buildImportSummary(results, {
      dryRun,
      tonesCreated: context.createdToneLabels.size,
      tonesUpdated: context.updatedToneLabels.size,
    })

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
