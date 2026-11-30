import {Flags} from '@oclif/core'

/** The flags shared by every import command. Spread into a subclass's `static flags`. */
export const importFlags = {
  backup: Flags.boolean({
    allowNo: true,
    default: true,
    description: 'Back up the entities this import would overwrite, and record every applied change, before importing.',
  }),
  'backup-dir': Flags.string({
    description: 'Directory to write the backup to, instead of the default ~/.amplience/workforce/backups location.',
  }),
  'dry-run': Flags.boolean({
    description: 'Preview the changes without applying them.',
    required: false,
  }),
  file: Flags.string({
    description: 'Path to a .json or .jsonl file, or the raw file contents, to import.',
    required: false,
  }),
  force: Flags.boolean({
    char: 'f',
    description: 'Skip the confirmation prompt.',
    required: false,
  }),
  'log-file': Flags.string({
    description:
      'Append the action log to this file, in addition to writing it to stderr (defaults to ~/.amplience/workforce/logs/<profile-name>/<command-name>.log).',
  }),
  'secrets-file': Flags.string({
    description:
      'Path to a JSON file mapping placeholder tokens to real secret values. See https://github.com/amplience/workforce-cli/blob/main/docs/user-guides/supply-secrets.md for the format.',
    required: false,
  }),
  'substitutions-file': Flags.string({
    description:
      'Path to a JSON file mapping arbitrary strings to replacement values. See https://github.com/amplience/workforce-cli/blob/main/docs/user-guides/change-values-on-import.md for the format.',
    required: false,
  }),
  'substitutions-output': Flags.string({
    description:
      'Write the substituted (but not secret-replaced) import contents to this directory, including any --dependencies-dir files when --with-dependencies is used. Requires --dry-run.',
    required: false,
  }),
}

/**
 * The flags shared by every import command that resolves dependency references against
 * `--dependencies-dir`, whether or not `--with-dependencies` is also creating/updating them.
 * Spread into a subclass's `static flags` alongside `importFlags`.
 */
export const dependencyImportFlags = {
  'dependencies-dir': Flags.string({
    description: 'Directory to read dependencies from (required).',
  }),
  'with-dependencies': Flags.boolean({
    default: false,
    description: 'Also create or update each dependency in the target hub, from --dependencies-dir.',
  }),
}

export type ImportFlagValues = {
  backup?: boolean
  'backup-dir'?: string
  'dry-run'?: boolean
  file?: string
  force?: boolean
  'log-file'?: string
  'secrets-file'?: string
  'substitutions-file'?: string
  'substitutions-output'?: string
}
