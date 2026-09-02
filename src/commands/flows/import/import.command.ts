import {Flags} from '@oclif/core'

import type {DependencyImportSummary} from '../../../base-commands/import-base-command.js'

import {ImportBaseCommand, importFlags} from '../../../base-commands/import-base-command.js'
import {extractReferences} from '../../../lib/dependencies/extract-references.js'
import {rewriteFlowDefinition} from '../../../lib/import/rewrite-references.js'
import {buildImporter} from '../../shared/import-transports.service.js'

export default class FlowsImport extends ImportBaseCommand<typeof FlowsImport> {
  static description =
    'Import content flows from a .json or .jsonl file into the hub assigned to the default profile. Pass --with-dependencies to also import the entities each flow depends on. See docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --log-file ./import.log`,
    `<%= config.bin %> <%= command.id %> --file ./export.json --log-file ./import.log`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --dry-run --log-file ./import.log`,
    `<%= config.bin %> <%= command.id %> --file ./flows.jsonl --with-dependencies --dependencies-dir ./deps --log-file ./import.log`,
  ]
  static flags = {
    ...importFlags,
    'dependencies-dir': Flags.string({
      description: 'Directory to read flow dependencies from (required with --with-dependencies)',
    }),
    'with-dependencies': Flags.boolean({
      default: false,
      description: 'Also import the entities each flow depends on, from --dependencies-dir',
    }),
  }

  async run(): Promise<DependencyImportSummary> {
    const {hubId, token} = this.profile
    const def = buildImporter('flow', token, hubId)

    if (!this.flags['with-dependencies']) {
      const summary = await this.runImport({def, entityNoun: 'flow'})
      return {counts: summary.counts, dependencies: {}, dryRun: summary.dryRun, total: summary.total}
    }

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
    })
  }
}
