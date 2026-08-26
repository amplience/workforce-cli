import {Flags} from '@oclif/core'
import {readdir, readFile} from 'node:fs/promises'
import {join} from 'node:path'

import {findSecretPlaceholders} from '../../../lib/secret-placeholder.js'

/** Flags shared by every `exports secrets` command. */
export const secretSourceFlags = {
  dependencies: Flags.string({
    description: 'Path to a dependencies directory, as written by --dependencies-outdir on export commands',
    required: false,
  }),
  file: Flags.string({
    description: 'Path to an exported .json/.jsonl file, its raw contents, or "-" to read from stdin',
    required: false,
  }),
}

export type SecretSourceFlags = {dependencies?: string; file?: string}

/** Whether at least one of --file/--dependencies was provided. */
export function hasSecretSource(flags: SecretSourceFlags): boolean {
  return flags.file !== undefined || flags.dependencies !== undefined
}

/**
 * Collect every distinct `{{WORKFORCE_CLI:...}}` secret placeholder still present across
 * `sources.fileContents` and every .json/.jsonl file (recursively) under `sources.dependencies`,
 * sorted alphabetically. `--file` is resolved to its contents by the caller (via
 * `resolveFlagFile`, which supports a path, raw contents, or stdin) before being passed in here.
 */
export async function collectExportSecrets(sources: {dependencies?: string; fileContents?: string}): Promise<string[]> {
  const placeholders = new Set<string>()

  if (sources.fileContents !== undefined) {
    for (const placeholder of findSecretPlaceholders(sources.fileContents)) placeholders.add(placeholder)
  }

  if (sources.dependencies !== undefined) {
    for (const contents of await readDependencyFiles(sources.dependencies)) {
      for (const placeholder of findSecretPlaceholders(contents)) placeholders.add(placeholder)
    }
  }

  return [...placeholders].sort()
}

async function readDependencyFiles(dir: string): Promise<string[]> {
  let entries: string[]

  try {
    entries = await readdir(dir, {recursive: true})
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error(`Directory not found: "${dir}"`)
    }

    throw error
  }

  const files = entries.filter((entry) => /\.jsonl?$/.test(entry))

  return Promise.all(files.map((file) => readFile(join(dir, file), 'utf8')))
}
