import {Flags} from '@oclif/core'

import type {ImportRecordSummary} from '../../../lib/backup/import-record.js'
import type {EntityKind} from '../../../lib/dependencies/entity-kinds.js'
import type {DependencyCollection} from '../../../lib/dependencies/resolve-dependencies.js'
import type {ExportFormat} from '../../../lib/export.js'
import type {ImportOutcome} from '../../../lib/import/importer.js'
import type {AIModel} from '../../../types/ai-models.js'
import type {ImportActionCounts} from '../../../types/import.js'
import type {CleanEntity, CleanTargets, DeletableKind} from './clean.service.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {ImportRecord} from '../../../lib/backup/import-record.js'
import {redactArgv} from '../../../lib/error-report.js'
import {getDefaultLogFilePath} from '../../../lib/file-logger.js'
import {emptyCounts, tally} from '../../../lib/import/counts.js'
import {forEachWithProgress} from '../../../lib/import/progress-loop.js'
import {ImportReporter} from '../../../lib/import/reporter.js'
import {Spinner} from '../../../lib/progress.js'
import {input} from '../../../lib/prompts.js'
import {enableContentGenerationModel} from '../../ai-models/ai-models.service.js'
import {fetchHubName} from '../../profiles/profiles.service.js'
import {fetchEntireHub} from '../../shared/dependencies.service.js'
import {type HubCleanSummary, renderCleanPreview, renderCleanSummary} from './clean.presenter.js'
import {collectCleanTargets, createCollectionSnapshotter, deleteEntity, DELETION_ORDER} from './clean.service.js'

export default class HubsClean extends BaseCommandWithProfile<typeof HubsClean> {
  static description =
    'Permanently remove every Workforce entity from the hub assigned to the default profile, except globally-managed entities. AI models cannot be removed and are enabled instead. A backup is taken first by default. See docs/paradigms/import-export.md for the backup layout.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --confirm "My Hub"`,
    `<%= config.bin %> <%= command.id %> --confirm "My Hub" --backup-dir ./hub-backup`,
  ]
  static flags = {
    backup: Flags.boolean({
      allowNo: true,
      default: true,
      description: 'Back up every entity this run removes, and record every applied change, before cleaning',
    }),
    'backup-dir': Flags.string({
      description: 'Directory to write the backup to, instead of the default ~/.amplience/workforce/backups location',
    }),
    confirm: Flags.string({
      description: 'The exact hub name, for non-interactive use',
    }),
    'log-file': Flags.string({
      description:
        'Append the action log to this file, in addition to writing it to stderr (defaults to ~/.amplience/workforce/logs/<profile-name>/<command-name>.log)',
    }),
    output: Flags.string({
      default: 'ndjson',
      description: 'Output format for the backup files',
      options: ['ndjson', 'json'],
    }),
  }

  async run(): Promise<HubCleanSummary> {
    const {hubId, token} = this.profile
    const hubName = await fetchHubName(token, hubId)

    const collection = await this.withProgress('Fetching hub entities...', (update) =>
      fetchEntireHub(token, hubId, update),
    )
    const targets = collectCleanTargets(collection, hubId)

    const total = Object.values(targets.deletions).reduce((sum, entities) => sum + entities.length, 0)
    if (total === 0 && targets.modelsToEnable.length === 0) {
      this.logToStderr(`Hub "${hubName}" is already clean - nothing to remove or enable.`)
      return {entities: {}, hubId, hubName, total: 0}
    }

    this.logToStderr('')
    this.logToStderr(
      `THIS IS DESTRUCTIVE AND CANNOT BE UNDONE. Every entity below will be permanently removed from "${hubName}", except globally-managed entities.`,
    )
    this.logToStderr('')
    this.logToStderr(renderCleanPreview(hubName, targets))
    this.logToStderr('')

    await this.confirmPhrase(hubName)

    const {value: output} = await this.resolveFlagValue('output', {required: true})
    const format = output as ExportFormat

    const record = await this.openRecord(collection, format)
    const reporter = this.openReporter(`clean hub "${hubName}"`)
    reporter.toTerminalAndLog(`Cleaning hub "${hubName}"...`)

    await this.snapshotAll(record, reporter, targets)

    const entities: Record<string, ImportActionCounts> = {}

    for (const kind of DELETION_ORDER) {
      const items = targets.deletions[kind]
      if (items.length === 0) {
        continue
      }

      reporter.toTerminalAndLog(`Deleting ${items.length} ${kind}(s)...`)

      // eslint-disable-next-line no-await-in-loop
      entities[kind] = await this.deleteStage({items, kind, record, reporter, token})
    }

    if (targets.modelsToEnable.length > 0 || targets.modelsAlreadyEnabled.length > 0) {
      reporter.toTerminalAndLog(`Enabling ${targets.modelsToEnable.length} ai-model(s)...`)
      entities['ai-model'] = await this.enableModels({hubId, record, reporter, targets, token})
    }

    await reporter.close()
    const backup = await record.finish()

    const summary: HubCleanSummary = {backup, entities, hubId, hubName, total}

    this.log('')
    this.log(renderCleanSummary(summary))
    this.logBackupHint(backup)

    return summary
  }

  /** Resolve the exact confirmation phrase (the hub name), prompting in a TTY or requiring `--confirm` non-interactively. */
  private async confirmPhrase(hubName: string): Promise<void> {
    let typed = this.flags.confirm

    if (typed === undefined) {
      if (!process.stderr.isTTY) {
        return this.error(
          `The --confirm flag is required (with the exact hub name "${hubName}") when running non-interactively`,
        )
      }

      typed = await input({message: `Are you sure? Type "${hubName}" to confirm`})
    }

    if (typed !== hubName) {
      return this.abort('Confirmation phrase did not match - nothing was deleted.')
    }
  }

  /** Delete one entity, tallying and returning the outcome the journal/reporter expect. */
  private async deleteOne(
    token: string,
    kind: DeletableKind,
    item: CleanEntity,
    counts: ImportActionCounts,
  ): Promise<ImportOutcome> {
    try {
      const deleted = await deleteEntity(token, kind, item)
      const action = deleted ? 'deleted' : 'failed'
      tally(counts, action)
      return deleted
        ? {action, label: item.label, targetId: item.id}
        : {action, error: 'The API reported the delete did not take effect', label: item.label, targetId: item.id}
    } catch (error) {
      tally(counts, 'failed')
      return {
        action: 'failed',
        error: error instanceof Error ? error.message : String(error),
        label: item.label,
        targetId: item.id,
      }
    }
  }

  /** Delete a batch of entities of one kind, tallying, journalling and reporting each outcome. */
  private async deleteStage(options: {
    items: CleanEntity[]
    kind: DeletableKind
    record: ImportRecord
    reporter: ImportReporter
    token: string
  }): Promise<ImportActionCounts> {
    const {items, kind, record, reporter, token} = options
    const counts = emptyCounts()

    await forEachWithProgress<CleanEntity, ImportOutcome>(items, {
      label: (item) => reporter.format(`Deleting ${kind} "${item.label ?? item.id}"`),
      onResult(outcome, item, _index, spinner) {
        record.record(kind, outcome)
        reporter.outcome({
          failed: outcome.action === 'failed',
          lines: reporter.outcomeLines(item.label ?? item.id, kind, outcome),
          spinner,
        })
      },
      process: (item) => this.deleteOne(token, kind, item, counts),
    })

    return counts
  }

  /** Enable every disabled ai-model; already-enabled ones are reported as skipped with no API call. */
  private async enableModels(options: {
    hubId: string
    record: ImportRecord
    reporter: ImportReporter
    targets: CleanTargets
    token: string
  }): Promise<ImportActionCounts> {
    const {hubId, record, reporter, targets, token} = options
    const counts = emptyCounts()
    const toEnable = new Set(targets.modelsToEnable.map((model) => model.id))
    const models = [...targets.modelsToEnable, ...targets.modelsAlreadyEnabled]

    await forEachWithProgress<AIModel, ImportOutcome>(models, {
      label: (model) => reporter.format(`Enabling ai-model "${model.label ?? model.id}"`),
      onResult(outcome, model, _index, spinner) {
        record.record('ai-model', outcome)
        reporter.outcome({
          failed: outcome.action === 'failed',
          lines: reporter.outcomeLines(model.label ?? model.id, 'ai-model', outcome),
          spinner,
        })
      },
      async process(model) {
        if (!toEnable.has(model.id)) {
          tally(counts, 'skipped')
          return {action: 'skipped', label: model.label, reason: 'already enabled', targetId: model.id}
        }

        try {
          const enabled = await enableContentGenerationModel(token, hubId, model.id)
          const action = enabled ? 'updated' : 'failed'
          tally(counts, action)
          return enabled
            ? {action, label: model.label, targetId: model.id}
            : {action, error: 'The API reported the model was not enabled', label: model.label, targetId: model.id}
        } catch (error) {
          tally(counts, 'failed')
          return {
            action: 'failed' as const,
            error: error instanceof Error ? error.message : String(error),
            label: model.label,
            targetId: model.id,
          }
        }
      },
    })

    return counts
  }

  /** Print a backup's restore hint after the run's summary, if one was taken. */
  private logBackupHint(backup: ImportRecordSummary | undefined): void {
    if (backup === undefined) {
      return
    }

    this.log('')
    for (const line of backup.hint) {
      this.log(line)
    }
  }

  /**
   * Open this run's backup: disabled for `--no-backup`, otherwise prepares the
   * backup directory and its journal before anything is deleted. Serves
   * snapshots from the already-fetched hub collection rather than re-fetching.
   */
  private async openRecord(collection: DependencyCollection, format: ExportFormat): Promise<ImportRecord> {
    if (this.flags.backup === false) {
      return ImportRecord.disabled()
    }

    const {hubId, name: profile} = this.profile

    try {
      return await ImportRecord.open({
        argv: redactArgv(this.argv),
        cliVersion: this.config.version,
        commandId: this.id ?? 'hubs clean',
        // Nominal: this run spans every kind, and the manifest never reads this field.
        entityKind: 'flow',
        format,
        hubId,
        overrideDir: this.flags['backup-dir'],
        profile,
        snapshot: createCollectionSnapshotter(collection),
      })
    } catch (error) {
      return this.error(
        `Could not prepare the backup directory: ${error instanceof Error ? error.message : String(error)}. Re-run with --no-backup to clean without one, or choose a different --backup-dir.`,
      )
    }
  }

  private openReporter(header: string): ImportReporter {
    return ImportReporter.open({
      header,
      logFile: this.flags['log-file'] ?? getDefaultLogFilePath(this.profile.name, this.id ?? 'hubs clean'),
      mode: 'live',
      stderr: (message) => this.logToStderr(message),
    })
  }

  /** Snapshot every kind up front, before any mutation, so the backup is complete even if a later stage fails. */
  private async snapshotAll(record: ImportRecord, reporter: ImportReporter, targets: CleanTargets): Promise<void> {
    const stages: Array<[EntityKind, CleanEntity[]]> = [
      ...DELETION_ORDER.map((kind): [EntityKind, CleanEntity[]] => [kind, targets.deletions[kind]]),
      ['extension-release', targets.releases],
      ['ai-model', [...targets.modelsToEnable, ...targets.modelsAlreadyEnabled]],
    ]

    if (stages.every(([, entities]) => entities.length === 0)) {
      return
    }

    const spinner = new Spinner('Backing up existing entities...').start()
    reporter.attachSpinner(spinner)

    try {
      for (const [kind, entities] of stages) {
        if (entities.length === 0) {
          continue
        }

        // eslint-disable-next-line no-await-in-loop
        const outcome = await record.snapshot(kind, entities, ({index, label, ref, total: kindTotal}) => {
          const percent = Math.round(((index + 1) / kindTotal) * 100)
          spinner.update(`[${percent}%] Backing up ${kind} "${label ?? ref.id}"`)
        })

        for (const file of outcome.written) {
          reporter.toTerminalAndLog(`Backed up ${file.count} ${file.kind}(s)`)
        }

        for (const ref of outcome.missing) {
          reporter.toTerminalAndLog(`Could not back up ${ref.kind} "${ref.id}" (it may already be gone)`)
        }
      }
    } finally {
      spinner.stop()
      reporter.attachSpinner()
    }
  }
}
