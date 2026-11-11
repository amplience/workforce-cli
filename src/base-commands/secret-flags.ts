import {Flags} from '@oclif/core'

/**
 * The `--secret`/`--secret-file` pair for commands that accept a webhook signing secret. `--secret` exists
 * only to reject inline values with guidance; resolve both through `BaseCommand.resolveSecret`.
 * Pass `exclusive` to name other flags that cannot be combined with either.
 */
export function secretFlags({exclusive = []}: {exclusive?: string[]} = {}) {
  return {
    secret: Flags.string({
      description: 'Webhook signing secret but cannot be provided directly; use --secret-file instead',
      exclusive: ['secret-file', ...exclusive],
      required: false,
    }),
    'secret-file': Flags.string({
      description: 'Path to a file containing the webhook signing secret, or "-" to read it from stdin',
      exclusive: ['secret', ...exclusive],
      required: false,
    }),
  }
}
