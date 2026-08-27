import {Flags} from '@oclif/core'

/**
 * Flags controlling an import's automatic pre-change backup. Spread into
 * `importFlags` so every import command gets them without individual changes.
 */
export const backupFlags = {
  backup: Flags.boolean({
    allowNo: true,
    default: true,
    description: 'Back up the entities this import would overwrite, and record every applied change, before importing',
  }),
  'backup-dir': Flags.string({
    description: 'Directory to write the backup to, instead of the default ~/.amplience/workforce/backups location',
  }),
}
