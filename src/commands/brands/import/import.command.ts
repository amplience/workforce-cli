import {Flags} from '@oclif/core'

import type {DependencyImportSummary} from '../../../base-commands/import-base-command.js'

import {ImportBaseCommand, importFlags} from '../../../base-commands/import-base-command.js'
import {buildImporter} from '../../shared/import-transports.service.js'

export default class BrandsImport extends ImportBaseCommand<typeof BrandsImport> {
  static description =
    'Import brands from a .json or .jsonl file into the hub assigned to the default profile. Pass --with-dependencies to also import the tones of voice each brand depends on. See docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.'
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
      description: 'Also import the tones of voice each brand depends on, from --dependencies-dir',
    }),
  }

  async run(): Promise<DependencyImportSummary> {
    const {hubId, token} = this.profile
    const def = buildImporter('brand', token, hubId)

    if (!this.flags['with-dependencies']) {
      const summary = await this.runImport({def, entityNoun: 'brand'})
      return {counts: summary.counts, dependencies: {}, dryRun: summary.dryRun, total: summary.total}
    }

    const dir = await this.resolveDependenciesDir()
    return this.importWithDependencies({def, dir, entityNoun: 'brand'})
  }
}
