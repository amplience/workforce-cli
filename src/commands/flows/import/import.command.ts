import type {DependencyImportSummary} from '../../../types/import.js'

import {ImportBaseCommand} from '../../../base-commands/import-base-command.js'
import {dependencyImportFlags, importFlags} from '../../../base-commands/import-flags.js'
import {isInvalidFlowJson} from '../../../lib/import/importers/flow.js'
import {rewriteFlowDefinition} from '../../../lib/import/rewrite-references.js'
import {buildImporter} from '../../shared/import-transports.service.js'

export default class FlowsImport extends ImportBaseCommand<typeof FlowsImport> {
  static description =
    'Import content flows from a .json or .jsonl file into the hub assigned to the default profile. Dependency references (e.g. brands, extensions) are resolved by label against the target hub; pass --with-dependencies to also create or update them there from --dependencies-dir. See docs/paradigms/import-export.md, docs/paradigms/secrets.md and docs/paradigms/substitutions.md for details.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./flows.jsonl --dependencies-dir ./deps`,
    `<%= config.bin %> <%= command.id %> --file ./flows.jsonl --dependencies-dir ./deps --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./flows.jsonl --dependencies-dir ./deps --secrets-file ./secrets.json`,
    `<%= config.bin %> <%= command.id %> --file ./flows.jsonl --with-dependencies --dependencies-dir ./deps --force`,
    `<%= config.bin %> <%= command.id %> --profile target-hub --file ./flows.jsonl --dependencies-dir ./deps`,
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
      dependencyReferences: (flow) => def.dependencyReferences?.(flow) ?? [],
      dir,
      entityNoun: 'flow',
      resolveOnly: !this.flags['with-dependencies'],
      rewriteDependencies(flow, idMap) {
        // An unparseable flow is skipped by the importer's `decide`, so there is nothing to rewrite.
        if (isInvalidFlowJson(flow)) {
          return {unmapped: [], value: flow}
        }

        const {json, unmapped} = rewriteFlowDefinition(flow.flow, idMap)
        return {unmapped, value: {...flow, flow: json}}
      },
    })
  }
}
