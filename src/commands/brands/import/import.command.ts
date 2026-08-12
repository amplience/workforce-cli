import {Flags} from '@oclif/core'

import type {BrandImportItem} from '../../../lib/import/importers/brand.js'
import type {DependencyImportSummary} from '../../shared/import-summary.presenter.js'

import {ImportBaseCommand, importFlags} from '../../../base-commands/import-base-command.js'
import {rewriteReferences} from '../../../lib/flow-import/rewrite-references.js'
import {orchestrate} from '../../../lib/import/orchestrate.js'
import {input} from '../../../lib/prompts.js'
import {renderDependencyImportSummary} from '../../shared/import-summary.presenter.js'
import {buildDependencyStages, buildImporter} from '../../shared/import-transports.service.js'

export default class BrandsImport extends ImportBaseCommand<typeof BrandsImport> {
  static description =
    'Import brands from a .json or .jsonl file into the hub assigned to the default profile. Pass --with-dependencies to also import the tones of voice each brand references.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --force`,
    `<%= config.bin %> <%= command.id %> --file ./brands.jsonl --with-dependencies --dependencies-dir ./deps`,
  ]
  static flags = {
    ...importFlags,
    'dependencies-dir': Flags.string({
      description: 'Directory to read brand dependencies from (required with --with-dependencies)',
    }),
    'with-dependencies': Flags.boolean({
      default: false,
      description: 'Also import the tones of voice each brand references, from --dependencies-dir',
    }),
  }

  async run(): Promise<DependencyImportSummary> {
    const {hubId, token} = this.profile
    const def = buildImporter('brand', token, hubId, new Set())

    if (!this.flags['with-dependencies']) {
      const summary = await this.runImport({def, entityNoun: 'brand'})
      return {
        dependencies: {},
        dryRun: summary.dryRun,
        parent: summary.counts,
        parentKind: 'brands',
        total: summary.total,
      }
    }

    const dir = await this.resolveDependenciesDir()
    const dryRun = this.flags['dry-run'] ?? false

    const {source, value: contents} = await this.resolveFlagFile('file', {
      prompt: () => input({message: 'Path to a .json or .jsonl file to import, or the file contents'}),
      required: true,
    })
    const brands = this.parseBrandsContent(def.parse, contents, source)

    if (!dryRun) {
      const confirmed = await this.confirm(
        `You are about to import ${brands.length} brand(s) and their dependencies. Are you sure?`,
      )
      if (!confirmed) {
        return this.error('Aborted', {exit: 1})
      }
    }

    this.logToStderr(
      `${dryRun ? 'Previewing import of' : 'Importing'} ${brands.length} brand(s) and their dependencies from ${source}...`,
    )

    const stages = await buildDependencyStages(token, hubId, dir, new Set())
    const {idMap, stages: stageResults} = await orchestrate(stages, {dryRun})

    for (const stage of stageResults) {
      for (const outcome of stage.outcomes) {
        const label = outcome.label ?? outcome.sourceId ?? ''
        if (outcome.action === 'skipped' && outcome.reason !== undefined) {
          this.logToStderr(`Skipped ${stage.kind} "${label}" - ${outcome.reason}`)
        } else if (outcome.action === 'failed' && outcome.error !== undefined) {
          this.logToStderr(`Failed to import ${stage.kind} "${label}" - ${outcome.error}`)
        }
      }

      for (const ref of stage.unresolved) {
        this.logToStderr(`Unresolved ${ref.kind} dependency "${ref.id}" in ${stage.kind} "${ref.from}" - ${ref.reason}`)
      }
    }

    const rewritten = brands.map((brand) => rewriteReferences(brand, idMap))
    const brandSummary = await this.importParsed(def, rewritten, {confirm: false, entityNoun: 'brand'})

    const dependencies: DependencyImportSummary['dependencies'] = {}
    for (const stage of stageResults) {
      dependencies[stage.kind] = stage.counts
    }

    const summary: DependencyImportSummary = {
      dependencies,
      dryRun,
      parent: brandSummary.counts,
      parentKind: 'brands',
      total: brandSummary.total,
    }

    this.log('')
    this.log(renderDependencyImportSummary(summary))

    return summary
  }

  private parseBrandsContent(
    parse: (contents: string) => BrandImportItem[],
    contents: string,
    source: string,
  ): BrandImportItem[] {
    let brands
    try {
      brands = parse(contents)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : `Could not parse ${source}`)
    }

    if (brands.length === 0) {
      return this.error(`No brands found in ${source}`)
    }

    return brands
  }

  private async resolveDependenciesDir(): Promise<string> {
    let dir = this.flags['dependencies-dir']
    if (dir === undefined) {
      if (!process.stderr.isTTY) {
        return this.error('The --dependencies-dir flag is required when using --with-dependencies')
      }

      dir = await input({message: 'Directory to read dependencies from'})
    }

    return dir
  }
}
