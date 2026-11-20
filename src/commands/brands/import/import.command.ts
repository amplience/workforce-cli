import type {DependencyImportSummary} from '../../../types/import.js'

import {ImportBaseCommand} from '../../../base-commands/import-base-command.js'
import {dependencyImportFlags, importFlags} from '../../../base-commands/import-flags.js'
import {buildImporter} from '../../shared/import-transports.service.js'

export default class BrandsImport extends ImportBaseCommand<typeof BrandsImport> {
  static deprecationOptions = {
    message: '⚠️ Brands commands are deprecated and will be removed in a future release.',
  }
  static description =
    'Import brands from a .json or .jsonl file into the hub assigned to the default profile. The tone of voice each brand depends on is resolved by label against the target hub; pass --with-dependencies to also create or update it there from --dependencies-dir. See docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./brands.jsonl --dependencies-dir ./deps`,
    `<%= config.bin %> <%= command.id %> --file ./brands.jsonl --dependencies-dir ./deps --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./brands.jsonl --with-dependencies --dependencies-dir ./deps --force`,
    `<%= config.bin %> <%= command.id %> --profile target-hub --file ./brands.jsonl --dependencies-dir ./deps`,
  ]
  static flags = {
    ...importFlags,
    ...dependencyImportFlags,
  }
  static state = 'deprecated'

  async run(): Promise<DependencyImportSummary> {
    const {hubId, token} = this.profile
    const def = buildImporter('brand', token, hubId)
    const dir = await this.resolveDependenciesDir()

    return this.importWithDependencies({def, dir, entityNoun: 'brand', resolveOnly: !this.flags['with-dependencies']})
  }
}
