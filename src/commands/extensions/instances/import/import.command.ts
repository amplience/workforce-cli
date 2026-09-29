import type {DependencyImportSummary} from '../../../../base-commands/import-base-command.js'

import {dependencyImportFlags, ImportBaseCommand, importFlags} from '../../../../base-commands/import-base-command.js'
import {buildImporter} from '../../../shared/import-transports.service.js'

export default class ExtensionsInstancesImport extends ImportBaseCommand<typeof ExtensionsInstancesImport> {
  static description =
    "Import extension instances from a .json or .jsonl file into the hub assigned to the default profile. Each instance's extension and release are resolved by label against the target hub; pass --with-dependencies to also create or update them there from --dependencies-dir. See docs/paradigms/import-export.md, docs/paradigms/secrets.md and docs/paradigms/substitutions.md for details."
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --dependencies-dir ./deps`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --dependencies-dir ./deps --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --with-dependencies --dependencies-dir ./deps`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --dependencies-dir ./deps --log-file ./import.log 2> import.log`,
  ]
  static flags = {
    ...importFlags,
    ...dependencyImportFlags,
  }

  async run(): Promise<DependencyImportSummary> {
    const {hubId, token} = this.profile
    const def = buildImporter('extension-instance', token, hubId)
    const dir = await this.resolveDependenciesDir()

    return this.importWithDependencies({
      def,
      dir,
      entityNoun: 'extension instance',
      withDependencies: this.flags['with-dependencies'],
    })
  }
}
