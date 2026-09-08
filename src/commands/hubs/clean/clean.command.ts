import {Flags} from '@oclif/core'

import type {ExportFormat} from '../../../lib/export.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {ImportRecord} from '../../../lib/backup/import-record.js'
import {type EntityKind} from '../../../lib/dependencies/entity-kinds.js'
import {redactArgv} from '../../../lib/error-report.js'
import {forEachWithProgress} from '../../../lib/import/progress-loop.js'
import {ImportReporter} from '../../../lib/import/reporter.js'
import {input} from '../../../lib/prompts.js'
import {renderKeyValueTable} from '../../../lib/table.js'
import {enableContentGenerationModel} from '../../ai-models/ai-models.service.js'
import {fetchHubName} from '../../profiles/profiles.service.js'
import {fetchEntireHub} from '../../shared/dependencies.service.js'
import {
  type CleanPlan,
  type CleanTarget,
  collectCleanTargets,
  createCollectionSnapshotter,
  deleteEntity,
} from './clean.service.js'

/** One entity a clean acts on: a deletion, or an ai-model to re-enable. */
type CleanOp = CleanTarget & {action: 'delete' | 'enable'}

/** The machine-readable result of a hub clean. */
export type HubCleanSummary = {
  /** Where the pre-clean backup was written, or `undefined` when `--no-backup` was used. */
  backupDir?: string
  /** The number of entities deleted, per kind. */
  deleted: Record<string, number>
  /** The number of AI models re-enabled. */
  enabled: number
  /** Entities that could not be deleted, with the error for each. */
  failed: Array<{error: string; id: string; kind: string; label: string}>
  /** The number of entities the clean attempted to delete. */
  total: number
}

export default class HubsClean extends BaseCommandWithProfile<typeof HubsClean> {
  static description =
    'Remove every user-created entity from the hub assigned to the default profile, restoring it to a near-empty state (global/shared entities are kept and AI models are all re-enabled). Every entity is backed up first, in the same format as an export so it can be re-imported, and you must type "CLEAN <hub name>" to confirm. This is destructive and cannot be undone. See docs/paradigms/import-export.md for how backups work.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %>`,
    `<%= config.bin %> <%= command.id %> --confirm "CLEAN my-hub"`,
    `<%= config.bin %> <%= command.id %> --confirm "CLEAN my-hub" --log-file ./clean.log`,
    `<%= config.bin %> <%= command.id %> --no-backup --confirm "CLEAN my-hub"`,
  ]
  static flags = {
    backup: Flags.boolean({
      allowNo: true,
      default: true,
      description: 'Back up every entity before deleting it',
    }),
    'backup-dir': Flags.string({
      description: 'Directory to write the backup to, instead of the default ~/.amplience/workforce/backups location',
    }),
    confirm: Flags.string({
      description: 'The confirmation phrase ("CLEAN <hub name>"), to approve without the interactive prompt',
    }),
    'log-file': Flags.string({
      description: 'Append the clean action log to this file, in addition to writing it to stderr',
    }),
    output: Flags.string({
      default: 'ndjson',
      description: 'Output format for the backup files',
      options: ['ndjson', 'json'],
    }),
  }

  async run(): Promise<HubCleanSummary> {
    const {hubId, name: profile, token} = this.profile
    const format = (this.flags.output ?? 'ndjson') as ExportFormat

    const {collection, hubName} = await this.withProgress('Scanning hub...', async (update) => {
      const name = await fetchHubName(token, hubId)
      return {collection: await fetchEntireHub(token, hubId, update), hubName: name}
    })

    const plan = collectCleanTargets(collection, hubId)
    this.printSummary(hubName, plan)

    if (plan.deletions.length === 0 && plan.modelsToEnable.length === 0) {
      this.logToStderr('Nothing to clean: the hub has no removable entities.')
      return {deleted: {}, enabled: 0, failed: [], total: 0}
    }

    await this.confirmClean(hubName)

    const record = await this.openRecord({collection, format, hubId, profile})
    await this.backup(record, plan)

    const reporter = this.openReporter(hubName)
    const {deleted, enabled, failed} = await this.execute(reporter, record, plan)
    const backup = await record.finish()

    const deletedCount = Object.values(deleted).reduce((sum, count) => sum + count, 0)
    reporter.toTerminalAndLog(
      `Deleted ${deletedCount} of ${plan.deletions.length} ${plan.deletions.length === 1 ? 'entity' : 'entities'}; re-enabled ${enabled} AI model(s).`,
    )
    if (backup !== undefined) {
      reporter.toTerminalAndLog(`Every entity was backed up to ${backup.dir} before deletion.`)
    }

    for (const failure of failed) {
      reporter.toTerminalAndLog(`Failed to delete ${failure.kind} "${failure.label}": ${failure.error}`)
    }

    await reporter.close()

    return {backupDir: backup?.dir, deleted, enabled, failed, total: plan.deletions.length}
  }

  /** Snapshot every entity the clean will touch, up front, before anything is deleted. */
  private async backup(record: ImportRecord, plan: CleanPlan): Promise<void> {
    if (record.dir === undefined) {
      return
    }

    const byKind = new Map<EntityKind, CleanTarget[]>()
    for (const target of [...plan.deletions, ...plan.modelsToEnable]) {
      const targets = byKind.get(target.kind) ?? []
      targets.push(target)
      byKind.set(target.kind, targets)
    }

    await this.withProgress('Backing up entities...', async (update) => {
      for (const [kind, targets] of byKind) {
        update(`Backing up ${targets.length} ${kind}(s)...`)
        // eslint-disable-next-line no-await-in-loop
        await record.snapshot(kind, targets)
      }
    })
  }

  /** Gate the clean behind the exact phrase "CLEAN <hub name>", via --confirm or an interactive prompt. */
  private async confirmClean(hubName: string): Promise<void> {
    const phrase = `CLEAN ${hubName}`

    let answer: string
    if (this.flags.confirm !== undefined) {
      answer = this.flags.confirm
    } else if (process.stderr.isTTY) {
      answer = await input({message: `This is destructive and cannot be undone. Type "${phrase}" to confirm`})
    } else {
      return this.error(
        `Refusing to clean without confirmation. Re-run with --confirm "${phrase}" to approve in a non-interactive environment.`,
      )
    }

    if (answer !== phrase) {
      this.logToStderr(`The confirmation phrase did not match "${phrase}".`)
      return this.abort()
    }
  }

  /** Delete every planned entity, then re-enable the disabled AI models, recording each result. */
  private async execute(
    reporter: ImportReporter,
    record: ImportRecord,
    plan: CleanPlan,
  ): Promise<{
    deleted: Record<string, number>
    enabled: number
    failed: Array<{error: string; id: string; kind: string; label: string}>
  }> {
    const {hubId, token} = this.profile
    const ops: CleanOp[] = [
      ...plan.deletions.map((target): CleanOp => ({...target, action: 'delete'})),
      ...plan.modelsToEnable.map((target): CleanOp => ({...target, action: 'enable'})),
    ]

    const deleted: Record<string, number> = {}
    const failed: Array<{error: string; id: string; kind: string; label: string}> = []
    let enabled = 0

    await forEachWithProgress<CleanOp, {error?: string; op: CleanOp}>(ops, {
      label: (op) =>
        op.action === 'delete' ? `Deleting ${op.kind} "${op.label}"` : `Re-enabling AI model "${op.label}"`,
      onResult(result, _op, _index, spinner) {
        const {op} = result
        if (result.error !== undefined) {
          failed.push({error: result.error, id: op.id, kind: op.kind, label: op.label})
          record.record(op.kind, {action: 'failed', error: result.error, label: op.label, sourceId: op.id})
          reporter.outcome({
            failed: true,
            lines: [reporter.format(`Failed to delete ${op.kind} "${op.label}": ${result.error}`)],
            spinner,
          })
          return
        }

        if (op.action === 'delete') {
          deleted[op.kind] = (deleted[op.kind] ?? 0) + 1
          record.record(op.kind, {action: 'deleted', label: op.label, sourceId: op.id, targetId: op.id})
          reporter.outcome({failed: false, lines: [reporter.format(`Deleted ${op.kind} "${op.label}"`)], spinner})
        } else {
          enabled += 1
          record.record('ai-model', {action: 'updated', label: op.label, sourceId: op.id, targetId: op.id})
          reporter.outcome({failed: false, lines: [reporter.format(`Re-enabled AI model "${op.label}"`)], spinner})
        }
      },
      async process(op) {
        try {
          await (op.action === 'delete'
            ? deleteEntity(token, op.kind, op.id)
            : enableContentGenerationModel(token, hubId, op.id))
          return {op}
        } catch (error) {
          return {error: error instanceof Error ? error.message : String(error), op}
        }
      },
    })

    return {deleted, enabled, failed}
  }

  /** Open the pre-clean backup, reusing the already-fetched collection as its snapshot source. */
  private async openRecord(options: {
    collection: Parameters<typeof createCollectionSnapshotter>[0]
    format: ExportFormat
    hubId: string
    profile: string
  }): Promise<ImportRecord> {
    if (this.flags.backup === false) {
      return ImportRecord.disabled()
    }

    try {
      return await ImportRecord.open({
        argv: redactArgv(this.argv),
        cliVersion: this.config.version,
        commandId: this.id ?? 'hubs clean',
        // A clean spans every kind; the manifest does not use entityKind, so a nominal value is fine.
        entityKind: 'flow',
        format: options.format,
        hubId: options.hubId,
        overrideDir: this.flags['backup-dir'],
        profile: options.profile,
        snapshot: createCollectionSnapshotter(options.collection),
      })
    } catch (error) {
      return this.error(
        `Could not prepare the backup directory: ${error instanceof Error ? error.message : String(error)}. Re-run with --no-backup to clean without one, or choose a different --backup-dir.`,
      )
    }
  }

  /** Open the action reporter, writing the clean's actions to stderr and, when --log-file is set, that file. */
  private openReporter(hubName: string): ImportReporter {
    return ImportReporter.open({
      header: `clean hub "${hubName}"`,
      logFile: this.flags['log-file'],
      mode: 'live',
      stderr: (message) => this.logToStderr(message),
    })
  }

  /** Print what the clean will remove, and warn that it is destructive, before asking to confirm. */
  private printSummary(hubName: string, plan: CleanPlan): void {
    const counts = new Map<EntityKind, number>()
    for (const target of plan.deletions) {
      counts.set(target.kind, (counts.get(target.kind) ?? 0) + 1)
    }

    const rows: Array<[string, string]> = [...counts].map(([kind, count]) => [kind, String(count)])
    if (plan.modelsToEnable.length > 0) {
      rows.push(['ai-model', `${plan.modelsToEnable.length} to re-enable`])
    }

    this.logToStderr(renderKeyValueTable(`Clean hub "${hubName}"`, rows))
    this.logToStderr('')
    this.logToStderr('WARNING: this permanently deletes every entity above and cannot be undone.')
    this.logToStderr('')
  }
}
