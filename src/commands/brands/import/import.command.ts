import {Flags} from '@oclif/core'

import type {ImporterDefinition} from '../../../lib/import/importer.js'
import type {BrandCreateInput, BrandImportItem, BrandUpdateInput} from '../../../lib/import/importers/brand.js'
import type {Brand} from '../../../types/brands.js'
import type {ImportActionCounts} from '../../../types/import.js'

import {formatOutcomeLines, ImportBaseCommand, importFlags} from '../../../base-commands/import-base-command.js'
import {FileLogger} from '../../../lib/file-logger.js'
import {emitActionLog} from '../../../lib/import/action-log.js'
import {countsLine, emptyCounts} from '../../../lib/import/counts.js'
import {orchestrate, Stage} from '../../../lib/import/orchestrate.js'
import {input} from '../../../lib/prompts.js'
import {buildImporter} from '../../shared/import-transports.service.js'

type BrandImporter = ImporterDefinition<BrandImportItem, Brand, BrandCreateInput, BrandUpdateInput>

/** The referenced tone as read from an exported brand (more than the importer's `{id}`). */
type BrandTone = {description?: string; id?: string; label?: string}

/** A parsed brand with its (optional) embedded tone. */
type BrandItem = BrandImportItem & {tone?: BrandTone | null}

/** A tone import item extracted from a brand's embedded tone. */
type ToneItem = {description?: string; id?: string; label: string}

export type BrandsImportSummary = {
  created: number
  dryRun: boolean
  failed: number
  skipped: number
  tonesCreated: number
  tonesUpdated: number
  total: number
  updated: number
}

export default class BrandsImport extends ImportBaseCommand<typeof BrandsImport> {
  static description = 'Import brands from a .json or .jsonl file into the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --with-dependencies`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --force`,
  ]
  static flags = {
    ...importFlags,
    'with-dependencies': Flags.boolean({
      description: 'Create or update the tones of voice referenced by the brands on the target hub',
      required: false,
    }),
  }

  async run(): Promise<BrandsImportSummary> {
    const {hubId, token} = this.profile
    const dryRun = this.flags['dry-run'] ?? false
    const withDependencies = this.flags['with-dependencies'] ?? false
    const brandDef = buildImporter('brand', token, hubId)

    const {source, value: contents} = await this.resolveFlagFile('file', {
      prompt: () => input({message: 'Path to a .json or .jsonl file to import, or the file contents'}),
      required: true,
    })
    const brands = this.parseBrands(brandDef, contents, source)

    if (!withDependencies) {
      // The tone is only imported/linked with --with-dependencies; otherwise the
      // brand's (source-hub) tone id is dropped so it is neither sent nor linked.
      const items: BrandImportItem[] = brands.map((brand) => ({...brand, tone: undefined}))
      const summary = await this.importParsed(brandDef, items, {entityNoun: 'brand'})
      return {
        created: summary.counts.created,
        dryRun,
        failed: summary.counts.failed,
        skipped: summary.counts.skipped,
        tonesCreated: 0,
        tonesUpdated: 0,
        total: summary.total,
        updated: summary.counts.updated,
      }
    }

    return this.importWithDependencies({brandDef, brands, dryRun, hubId, source, token})
  }

  private async importWithDependencies(options: {
    brandDef: BrandImporter
    brands: BrandItem[]
    dryRun: boolean
    hubId: string
    source: string
    token: string
  }): Promise<BrandsImportSummary> {
    const {brandDef, brands, dryRun, source, token} = options
    const toneDef = buildImporter('tone', token, options.hubId)

    // A tone label is ambiguous when it maps to more than one tone id in the
    // import file, or when more than one existing tone on the hub shares it — in
    // either case the brand referencing it is skipped (matching the bespoke rule).
    const importAmbiguousToneLabels = findAmbiguousToneLabels(brands)
    const existingTones = await this.withProgress('Loading existing tones of voice...', () => toneDef.transport.list())
    const duplicateExistingToneLabels = findDuplicateLabels(existingTones.map((tone) => tone.label))

    const isToneAmbiguous = (brand: BrandItem): boolean => {
      const label = brand.tone?.label
      return label !== undefined && (importAmbiguousToneLabels.has(label) || duplicateExistingToneLabels.has(label))
    }

    const skippedBrands = brands.filter((brand) => isToneAmbiguous(brand))
    const importableBrands = brands.filter((brand) => !isToneAmbiguous(brand))

    if (!dryRun) {
      const confirmed = await this.confirm(
        `You are about to import ${importableBrands.length} and skip ${skippedBrands.length} brand(s) and their tones. Are you sure?`,
      )
      if (!confirmed) {
        return this.error('Aborted', {exit: 1})
      }
    }

    const toneItems = dedupeTones(importableBrands)
    const stages: Stage[] = [
      {def: toneDef as unknown as Stage['def'], items: toneItems as unknown[]},
      {def: brandDef as unknown as Stage['def'], items: importableBrands as unknown[]},
    ]

    const log = FileLogger.open(
      this.flags['log-file'],
      `${dryRun ? 'dry run: ' : ''}import ${brands.length} brand(s) and their tones from ${source}`,
    )

    this.log(
      `${dryRun ? 'Previewing import of' : 'Importing'} ${brands.length} brand(s) and their tones from ${source}...`,
    )

    for (const brand of skippedBrands) {
      this.logToStderr(`Skipped brand "${brand.label}" - its tone label is ambiguous (matches more than one tone)`)
    }

    const {stages: results} = await orchestrate(stages, {
      dryRun,
      onResult: (kind, outcome, spinner) =>
        emitActionLog({
          failed: outcome.action === 'failed',
          lines: formatOutcomeLines(outcome.label ?? '', kind, outcome, dryRun),
          log,
          spinner,
        }),
      onStageStart: (kind, total) => {
        const message = `Importing ${total} ${kind}(s)...`
        this.logToStderr(message)
        log?.write([message])
      },
    })

    await log?.close()

    const toneCounts = results.find((stage) => stage.kind === 'tone')?.counts ?? emptyCounts()
    const brandCounts = results.find((stage) => stage.kind === 'brand')?.counts ?? emptyCounts()

    const summary: BrandsImportSummary = {
      created: brandCounts.created,
      dryRun,
      failed: brandCounts.failed,
      skipped: brandCounts.skipped + skippedBrands.length,
      tonesCreated: toneCounts.created,
      tonesUpdated: toneCounts.updated,
      total: brands.length,
      updated: brandCounts.updated,
    }

    this.log('')
    this.log(renderSummary(summary))

    return summary
  }

  private parseBrands(def: BrandImporter, contents: string, source: string): BrandItem[] {
    let brands: BrandItem[]
    try {
      brands = def.parse(contents) as BrandItem[]
    } catch (error) {
      return this.error(error instanceof Error ? error.message : `Could not parse ${source}`)
    }

    if (brands.length === 0) {
      return this.error(`No brands found in ${source}`)
    }

    return brands
  }
}

/** Tone labels that map to more than one distinct tone id across the brands. */
function findAmbiguousToneLabels(brands: BrandItem[]): Set<string> {
  const idsByLabel = new Map<string, Set<string>>()
  for (const brand of brands) {
    const label = brand.tone?.label
    if (label === undefined) {
      continue
    }

    const ids = idsByLabel.get(label) ?? new Set<string>()
    ids.add(brand.tone?.id ?? '')
    idsByLabel.set(label, ids)
  }

  const ambiguous = new Set<string>()
  for (const [label, ids] of idsByLabel) {
    if (ids.size > 1) {
      ambiguous.add(label)
    }
  }

  return ambiguous
}

/** Labels that appear more than once in a list. */
function findDuplicateLabels(labels: string[]): Set<string> {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const label of labels) {
    if (seen.has(label)) {
      duplicates.add(label)
    } else {
      seen.add(label)
    }
  }

  return duplicates
}

/** The unique tones (by id) referenced by the brands, as tone import items. */
function dedupeTones(brands: BrandItem[]): ToneItem[] {
  const items: ToneItem[] = []
  const seen = new Set<string>()
  for (const brand of brands) {
    const {tone} = brand
    if (tone?.label === undefined) {
      continue
    }

    const key = tone.id ?? tone.label
    if (seen.has(key)) {
      continue
    }

    seen.add(key)
    items.push({description: tone.description, id: tone.id, label: tone.label})
  }

  return items
}

function renderSummary(summary: BrandsImportSummary): string {
  const brandCounts: ImportActionCounts = {
    created: summary.created,
    failed: summary.failed,
    skipped: summary.skipped,
    updated: summary.updated,
  }
  const lines = [
    `Brands: ${countsLine(brandCounts)}`,
    `Tones: ${summary.tonesCreated} created, ${summary.tonesUpdated} updated`,
  ]
  if (summary.dryRun) {
    lines.push('Dry run — no changes were made. Re-run without --dry-run to apply.')
  }

  return lines.join('\n')
}

