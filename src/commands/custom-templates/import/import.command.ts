import type {DependencyImportSummary} from '../../../types/import.js'

import {ImportBaseCommand} from '../../../base-commands/import-base-command.js'
import {dependencyImportFlags, importFlags} from '../../../base-commands/import-flags.js'
import {buildImporter} from '../../shared/import-transports.service.js'

export default class CustomTemplatesImport extends ImportBaseCommand<typeof CustomTemplatesImport> {
  static description =
'Import custom templates from a .json or .jsonl file into the hub assigned to the default profile. AI model dependencies are resolved by their global id against the target hub; pass --with-dependencies to also create or update them there from --dependencies-dir. See docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./templates.jsonl --dependencies-dir ./deps`,
    `<%= config.bin %> <%= command.id %> --file ./templates.jsonl --dependencies-dir ./deps --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./templates.jsonl --with-dependencies --dependencies-dir ./deps --force`,
    `<%= config.bin %> <%= command.id %> --profile target-hub --file ./templates.jsonl --dependencies-dir ./deps`,
  ]
  static flags = {
    ...importFlags,
    ...dependencyImportFlags,
  }

  async run(): Promise<DependencyImportSummary> {
    const {hubId, token} = this.profile
    const def = buildImporter('custom-template', token, hubId)

    const dir = await this.resolveDependenciesDir()
    return this.importWithDependencies({
      def,
      dir,
      entityNoun: 'custom template',
      resolveOnly: !this.flags['with-dependencies'],
    })
  }
}
