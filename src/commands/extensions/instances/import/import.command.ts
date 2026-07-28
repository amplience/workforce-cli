import {Flags} from '@oclif/core'

import type {InstanceImportSummary} from '../../../../types/extensions.js'
import type {ImportResult, ImportSummary} from '../../../../types/import.js'

import {BaseImportCommand} from '../../../../base-commands/import-command.js'
import {importFlags} from '../../../../lib/import/import-flags.js'
import {fetchHubName} from '../../../profiles/profiles.service.js'
import {fetchExtensionInstances} from '../instances.service.js'
import {dryRunMutations, liveMutations} from './import.mutations.js'
import {buildInstanceSummary, formatResultLines, renderInstanceSummary} from './import.presenter.js'
import {createInstanceImporter, fetchExtensionsByLabel, parseInstances} from './import.service.js'

export default class ExtensionsInstancesImport extends BaseImportCommand<typeof ExtensionsInstancesImport> {
  static description =
    'Import extension instances from a .json or .jsonl file into the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --with-dependencies`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --with-dependencies --force`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --log-file ./import.log 2> import.log`,
  ]
  static flags = {
    ...importFlags({noun: 'extension instances'}),
    'with-dependencies': Flags.boolean({
      description: "Create or update each instance's extension and release if they do not already exist",
      required: false,
    }),
  }

  async run(): Promise<InstanceImportSummary> {
    const {hubId, token} = this.profile

    const {items: instances, source} = await this.resolveImportItems({
      emptyMessage: (src) => `No extension instances found in ${src}`,
      parse: parseInstances,
    })

    // maintain order of creation for releases, so that older releases are created first
    instances.sort((a, b) => a.extensionRelease.createdDate.localeCompare(b.extensionRelease.createdDate))
    const total = instances.length
    const instanceWord = total === 1 ? 'instance' : 'instances'

    const withDependencies = Boolean((this.flags as Record<string, unknown>)['with-dependencies'])

    if (!this.dryRun) {
      const hubDisplay = this.flags.force ? hubId : await fetchHubName(token, hubId)
      const confirmed = await this.confirm(
        `You are about to import ${total} ${instanceWord} into hub "${hubDisplay}" (${hubId}). Are you sure?`,
      )

      if (!confirmed) {
        return this.error('Aborted', {exit: 1})
      }
    }

    const existing = await this.withProgress('Loading existing extension instances...', () =>
      fetchExtensionInstances(token, hubId),
    )
    const existingInstancesByLabel = new Map(existing.map((instance) => [instance.label, instance]))

    const existingExtensionsByLabel = await this.withProgress('Loading existing extensions...', () =>
      fetchExtensionsByLabel(token, hubId),
    )

    const mutations = this.dryRun ? dryRunMutations() : liveMutations(token)
    const importInstance = createInstanceImporter(token, {
      existingExtensionsByLabel,
      existingInstancesByLabel,
      hubId,
      mutations,
      withDependencies,
    })

    return this.runImport<(typeof instances)[number], ImportResult, InstanceImportSummary>({
      buildSummary: (base: ImportSummary) => buildInstanceSummary(base, {withDependencies}),
      formatResultLines,
      items: instances,
      label: (instance) => `Importing instance "${instance.label}"`,
      noun: {plural: 'instances', singular: 'instance'},
      process: importInstance,
      renderSummary: renderInstanceSummary,
      source,
    })
  }
}
