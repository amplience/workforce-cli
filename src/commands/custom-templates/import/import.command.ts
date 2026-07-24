import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {ImportLog} from '../../../lib/import/import-log.js'
import {forEachWithProgress} from '../../../lib/import/progress-loop.js'
import {Spinner} from '../../../lib/progress.js'
import {input} from '../../../lib/prompts.js'
import {fetchHubName} from '../../profiles/profiles.service.js'
import {buildImportSummary, formatResultLines, renderImportSummary, TemplateImportSummary} from './import.presenter.js'
import {
  createImportContext,
  fetchExistingTemplatesByLabel,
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

    if (!dryRun) {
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

    const context = createImportContext({dryRun, existingByLabel, hubId, token})

    const log = ImportLog.open(
      this.flags['log-file'],
      `${dryRun ? 'dry run: ' : ''}import ${total} custom template(s) from ${source}`,
    )

    this.log(`${dryRun ? 'Previewing import of' : 'Importing'} ${total} ${templateWord} from ${source}...`)
    this.log('')

    const results = await forEachWithProgress<ImportTemplate, TemplateImportResult>(templates, {
      label: (template) => `Importing template "${template.label}"`,
      onResult: (result, _item, _index, spinner) => this.emitActionLog(result, dryRun, spinner, log),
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

  private emitActionLog(
    result: TemplateImportResult,
    dryRun: boolean,
    spinner: Spinner,
    log: ImportLog | undefined,
  ): void {
    const lines = formatResultLines(result, dryRun)

    if (log !== undefined) {
      log.write(lines, result.action === 'failed' ? 'error' : 'info')
    }

    if (process.stderr.isTTY) {
      // Suppress detail on interactive terminals to avoid flooding; surface only failures.
      if (result.action === 'failed') {
        spinner.persist(lines.at(-1) as string)
      }

      return
    }

    for (const line of lines) {
      process.stderr.write(`${line}\n`)
    }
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
