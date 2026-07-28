import {Flags} from '@oclif/core'

export type ImportFlagsOptions = {
  fileChar?: string
  forceChar?: string
  noun: string
}

export function importFlags({fileChar, forceChar}: ImportFlagsOptions) {
  return {
    'dry-run': Flags.boolean({
      description: `Preview the changes without applying them`,
      required: false,
    }),
    file: Flags.string({
      ...(fileChar !== undefined && {char: fileChar as never}),
      description: `Path to a .json or .jsonl file, or the raw file contents, to import`,
      required: false,
    }),
    force: Flags.boolean({
      ...(forceChar !== undefined && {char: forceChar as never}),
      description: `Skip the confirmation prompt`,
      required: false,
    }),
    'log-file': Flags.string({
      description: `Append the action log to this file, in addition to writing it to stderr`,
      required: false,
    }),
  }
}
