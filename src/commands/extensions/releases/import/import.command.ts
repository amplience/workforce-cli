import type {DependencyImportSummary} from '../../../../types/import.js'

import {ImportBaseCommand} from '../../../../base-commands/import-base-command.js'
import {dependencyImportFlags, importFlags} from '../../../../base-commands/import-flags.js'
import {buildImporter} from '../../../shared/import-transports.service.js'

export default class ExtensionsReleasesImport extends ImportBaseCommand<typeof ExtensionsReleasesImport> {
  static description =
    'Import extension releases from a .json or .jsonl file into the hub assigned to the default profile. Releases are matched by (extension, label); the extension each release belongs to is resolved by label against the target hub, and pass --with-dependencies to also create or update it there from --dependencies-dir. See docs/paradigms/import-export.md, docs/paradigms/secrets.md and docs/paradigms/substitutions.md for details.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./releases.jsonl --dependencies-dir ./deps`,
    `<%= config.bin %> <%= command.id %> --file ./releases.jsonl --dependencies-dir ./deps --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./releases.jsonl --with-dependencies --dependencies-dir ./deps --force`,
    `<%= config.bin %> <%= command.id %> --profile target-hub --file ./releases.jsonl --dependencies-dir ./deps`,
  ]
  static flags = {
    ...importFlags,
    ...dependencyImportFlags,
  }

  async run(): Promise<DependencyImportSummary> {
    const {hubId, token} = this.profile
    const def = buildImporter('extension-release', token, hubId)
    const dir = await this.resolveDependenciesDir()

    return this.importWithDependencies({
      def,
      dir,
      entityNoun: 'extension release',
      resolveOnly: !this.flags['with-dependencies'],
    })
  }
}
