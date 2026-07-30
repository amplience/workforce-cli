import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {FileLogger} from '../../../lib/file-logger.js'
import {emitActionLog} from '../../../lib/import/action-log.js'
import {forEachWithProgress} from '../../../lib/import/progress-loop.js'
import {input} from '../../../lib/prompts.js'
import {buildImportSummary, formatResultLines, renderImportSummary, TemplateImportSummary} from './import.presenter.js'
import {
  createImportContext,
  fetchExistingTemplates,
  findDuplicateLabels,
  ImportTemplate,
  importTemplate,
  parseTemplates,
  TemplateImportResult,
} from './import.service.js'

export default class CustomTemplatesImport extends BaseCommandWithProfile<typeof CustomTemplatesImport> {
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
    'dry-run': Flags.boolean({
      description: 'Preview the changes without applying them',
      required: false,
    }),
    file: Flags.string({
      char: 'F',
      description: 'Path to a .json or .jsonl file, or the raw file contents, to import',
      required: false,
    }),
    force: Flags.boolean({
      char: 'f',
      description: 'Skip the confirmation prompt',
      required: false,
    }),
    'log-file': Flags.string({
      description: 'Append the action log to this file, in addition to writing it to stderr',
      required: false,
    }),
  }

  async run(): Promise<TemplateImportSummary> {
    const {hubId, token} = this.profile

    const {source, value: contents} = await this.resolveFlagFile('file', {
      prompt: () => input({message: 'Path to a .json or .jsonl file to import, or the file contents'}),
      required: true,
    })

    const templates = this.parseTemplatesContent(contents, source)
    const total = templates.length
    const templateWord = total === 1 ? 'template' : 'templates'

    const dryRun = this.flags['dry-run']

    // Templates are matched by label rather than id, because ids are not stable
    // across hubs. Only hub-specific templates are matched (globally installed
    // ones are excluded). A label used by more than one template — in the import
    // file or on the hub — is ambiguous, so those templates are ignored rather
    // than created or updated.
    const {byLabel: existingByLabel, duplicateLabels: duplicateExistingLabels} = await this.withProgress(
      'Loading existing custom templates...',
      () => fetchExistingTemplates(token, hubId),
    )

    const duplicateImportLabels = findDuplicateLabels(templates)

    const isAmbiguous = (template: ImportTemplate): boolean =>
      duplicateImportLabels.has(template.label) || duplicateExistingLabels.has(template.label)

    const importable = templates.filter((template) => !isAmbiguous(template))
    const toUpdate = importable.filter((template) => existingByLabel.has(template.label)).length
    const toCreate = importable.filter((template) => !existingByLabel.has(template.label)).length
    const toSkip = total - toUpdate - toCreate

    if (!dryRun) {
      const confirmed = await this.confirm(
        `You are about to create ${toCreate}, update ${toUpdate} and skip ${toSkip} templates. Are you sure?`,
      )

      if (!confirmed) {
        return this.error('Aborted', {exit: 1})
      }
    }

    const context = createImportContext({
      dryRun,
      duplicateExistingLabels,
      duplicateImportLabels,
      existingByLabel,
      hubId,
      token,
    })

    const log = FileLogger.open(
      this.flags['log-file'],
      `${dryRun ? 'dry run: ' : ''}import ${total} custom template(s) from ${source}`,
    )

    this.log(`${dryRun ? 'Previewing import of' : 'Importing'} ${total} ${templateWord} from ${source}...`)
    this.log('')

    const results = await forEachWithProgress<ImportTemplate, TemplateImportResult>(templates, {
      label: (template) => `Importing template "${template.label}"`,
      onResult: (result, _item, _index, spinner) =>
        emitActionLog({
          failed: result.action === 'failed',
          lines: formatResultLines(result, dryRun),
          log,
          spinner,
        }),
      process(template) {
        return importTemplate(context, template)
      },
    })

    await log?.close()

    const summary = buildImportSummary(results, {dryRun})

    this.log('')
    this.log(renderImportSummary(summary))

    return summary
  }

  private parseTemplatesContent(contents: string, source: string): ImportTemplate[] {
    let templates
    try {
      templates = parseTemplates(contents)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : `Could not parse ${source}`)
    }

    if (templates.length === 0) {
      return this.error(`No custom templates found in ${source}`)
    }

    return templates
  }
}
