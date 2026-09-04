import {Flags} from '@oclif/core'

import type {DependencyImportSummary} from '../../../../base-commands/import-base-command.js'

import {ImportBaseCommand, importFlags} from '../../../../base-commands/import-base-command.js'
import {buildImporter} from '../../../shared/import-transports.service.js'

export default class ExtensionsInstancesImport extends ImportBaseCommand<typeof ExtensionsInstancesImport> {
  static description =
    'Import extension instances from a .json or .jsonl file into the hub assigned to the default profile. See docs/paradigms/import-export.md, docs/paradigms/secrets.md and docs/paradigms/substitutions.md for details.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --with-dependencies --dependencies-dir ./deps`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --log-file ./import.log 2> import.log`,
  ]
  static flags = {
    ...importFlags,
    'dependencies-dir': Flags.string({
      description:
        'Directory to read the instances\u2019 extension and release dependencies from (required with --with-dependencies)',
    }),
    'with-dependencies': Flags.boolean({
      default: false,
      description: 'Also create or update each instance\u2019s extension and release, from --dependencies-dir',
    }),
  }

  async run(): Promise<DependencyImportSummary> {
    const {hubId, token} = this.profile
    const def = buildImporter('extension-instance', token, hubId)

    if (!this.flags['with-dependencies']) {
      const summary = await this.runImport({def, entityNoun: 'extension instance'})
      return {counts: summary.counts, dependencies: {}, dryRun: summary.dryRun, total: summary.total}
    }

    const dir = await this.resolveDependenciesDir()
    return this.importWithDependencies({def, dir, entityNoun: 'extension instance'})
  }
}
