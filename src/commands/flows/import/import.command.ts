import type {DependencyImportSummary} from '../../../base-commands/import-base-command.js'

import {dependencyImportFlags, ImportBaseCommand, importFlags} from '../../../base-commands/import-base-command.js'
import {extractReferences} from '../../../lib/dependencies/extract-references.js'
import {rewriteFlowDefinition} from '../../../lib/import/rewrite-references.js'
import {buildImporter} from '../../shared/import-transports.service.js'

export default class FlowsImport extends ImportBaseCommand<typeof FlowsImport> {
  static description =
    'Import content flows from a .json or .jsonl file into the hub assigned to the default profile. Dependency references (e.g. brands, extensions) are resolved by label against the target hub; pass --with-dependencies to also create or update them there from --dependencies-dir. See docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --dependencies-dir ./deps --log-file ./import.log`,
    `<%= config.bin %> <%= command.id %> --file ./export.json --dependencies-dir ./deps --log-file ./import.log`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --dependencies-dir ./deps --dry-run --log-file ./import.log`,
    `<%= config.bin %> <%= command.id %> --file ./flows.jsonl --with-dependencies --dependencies-dir ./deps --log-file ./import.log`,
    `<%= config.bin %> <%= command.id %> --file ./flows.jsonl --dependencies-dir ./deps --allow-unresolved-dependencies --log-file ./import.log`,
  ]
  static flags = {
    ...importFlags,
    ...dependencyImportFlags,
  }

  async run(): Promise<DependencyImportSummary> {
    const {hubId, token} = this.profile
    const def = buildImporter('flow', token, hubId)
    const dir = await this.resolveDependenciesDir()

    return this.importWithDependencies({
      def,
      dependencyReferences: (flow) => extractReferences(flow.flow),
      dir,
      entityNoun: 'flow',
      rewriteDependencies(flow, idMap) {
        const {json, unmapped} = rewriteFlowDefinition(flow.flow, idMap)
        return {unmapped, value: {...flow, flow: json}}
      },
      withDependencies: this.flags['with-dependencies'],
    })
  }
}
