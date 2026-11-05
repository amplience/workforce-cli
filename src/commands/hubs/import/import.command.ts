import {Flags} from '@oclif/core'

import type {AllStagesImportSummary} from '../../../types/import.js'

import {ImportBaseCommand} from '../../../base-commands/import-base-command.js'
import {importFlags} from '../../../base-commands/import-flags.js'
import {type BackupManifest, readManifest} from '../../../lib/backup/manifest.js'
import {input} from '../../../lib/prompts.js'

export default class HubsImport extends ImportBaseCommand<typeof HubsImport> {
  static description =
    'Import every entity in a directory produced by "hubs export" (one file per entity type) into the hub assigned to the default profile, creating or updating entities by matching on label. Entities are imported in dependency order so references between them resolve. See docs/guides/backup-to-source-control.md and docs/paradigms/import-export.md for details.'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --dir ./hub-backup`,
    `<%= config.bin %> <%= command.id %> --dir ./hub-backup --dry-run`,
    `<%= config.bin %> <%= command.id %> --dir ./hub-backup --secrets-file ./secrets.json`,
    `<%= config.bin %> <%= command.id %> --profile target-hub --dir ./hub-backup --force`,
  ]
  static flags = {
    backup: importFlags.backup,
    'backup-dir': importFlags['backup-dir'],
    dir: Flags.string({
      description: 'Directory to read the hub export from (the layout "hubs export --output" writes)',
    }),
    'dry-run': importFlags['dry-run'],
    force: importFlags.force,
    'log-file': importFlags['log-file'],
    'secrets-file': importFlags['secrets-file'],
    'substitutions-file': importFlags['substitutions-file'],
    'substitutions-output': Flags.string({
      description:
        'Write the substituted (but not secret-replaced) contents of every file in --dir to this directory instead of importing. Requires --dry-run',
      required: false,
    }),
  }

  async run(): Promise<AllStagesImportSummary> {
    const {value: dir} = await this.resolveFlagValue('dir', {
      prompt: () => input({message: 'Directory to read the hub export from'}),
      required: true,
    })

    await this.checkBackupFromProfileHub(dir)

    return this.importAllStages(dir)
  }

  /**
   * A plain `hubs export` directory can be imported into any hub, but an import
   * backup is a snapshot of one hub, so restoring it elsewhere should be avoided.
   */
  private async checkBackupFromProfileHub(dir: string): Promise<void> {
    let manifest: BackupManifest
    try {
      manifest = await readManifest(dir)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return
      }

      throw error
    }

    const {hubId, name} = this.profile
    if (manifest.hubId !== hubId) {
      this.error(
        `${dir} is a backup of hub "${manifest.hubId}" (profile "${manifest.profile}"), but profile "${name}" is assigned to hub "${hubId}". Use --profile to target the hub it was taken from.`,
      )
    }
  }
}
