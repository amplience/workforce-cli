import type {ImportResult, ImportSummary} from '../../../types/import.js'

import {BaseImportCommand} from '../../../base-commands/import-command.js'
import {importFlags} from '../../../lib/import/import-flags.js'
import {fetchHubName} from '../../profiles/profiles.service.js'
import {formatResultLines} from './import.presenter.js'
import {
  applyTemplatePlan,
  fetchExistingTemplatesByLabel,
  ImportTemplate,
  parseTemplates,
  planTemplateImport,
  TemplatePlan,
  toPlannedResult,
} from './import.service.js'

export default class CustomTemplatesImport extends BaseImportCommand<typeof CustomTemplatesImport> {
  static description =
    'Import custom templates from a .json or .jsonl file into the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --dry-run`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --force`,
    `<%= config.bin %> <%= command.id %> --file ./export.jsonl --log-file ./import.log 2> import.log`,
  ]
  static flags = {
    ...importFlags({fileChar: 'F', forceChar: 'f', noun: 'custom templates'}),
  }

  async run(): Promise<ImportSummary> {
    const {hubId, token} = this.profile

    const {items: templates, source} = await this.resolveImportItems<ImportTemplate>({
      emptyMessage: (src) => `No custom templates found in ${src}`,
      parse: parseTemplates,
    })

    const total = templates.length
    const templateWord = total === 1 ? 'template' : 'templates'

    if (!this.dryRun) {
      const hubDisplay = this.flags.force ? hubId : await fetchHubName(token, hubId)
      const confirmed = await this.confirm(
        `You are about to import ${total} ${templateWord} into hub "${hubDisplay}" (${hubId}). Are you sure?`,
      )

      if (!confirmed) {
        return this.error('Aborted', {exit: 1})
      }
    }

    const existingByLabel = await this.withProgress('Loading existing custom templates...', () =>
      fetchExistingTemplatesByLabel(token, hubId),
    )

    const plans = planTemplateImport(templates, existingByLabel)

    return this.runImport<TemplatePlan, ImportResult>({
      formatResultLines,
      items: plans,
      label: (plan) => `Importing template "${plan.template.label}"`,
      noun: {logSingular: 'custom template', plural: 'templates', singular: 'template'},
      process: (plan) => (this.dryRun ? Promise.resolve(toPlannedResult(plan)) : applyTemplatePlan(token, hubId, plan)),
      source,
    })
  }
}
