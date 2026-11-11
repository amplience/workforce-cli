import {Flags} from '@oclif/core'
import {readdir, readFile} from 'node:fs/promises'
import {join} from 'node:path'

import {findSecretPlaceholders} from '../../../lib/secret-placeholder.js'

/** Flags shared by every `exports secrets` command. */
export const secretSourceFlags = {
  dir: Flags.string({
    description:
      'Path to a directory of export files (.json/.jsonl, searched recursively) to scan for secret placeholders',
    required: true,
  }),
}

/** Every distinct `{{WORKFORCE_CLI:...}}` secret placeholder in any .json/.jsonl file under `dir`, sorted alphabetically. */
export async function collectExportSecrets(dir: string): Promise<string[]> {
  const placeholders = new Set<string>()

  for (const contents of await readExportFiles(dir)) {
    for (const placeholder of findSecretPlaceholders(contents)) placeholders.add(placeholder)
  }

  return [...placeholders].sort()
}

async function readExportFiles(dir: string): Promise<string[]> {
  let entries: string[]

  try {
    entries = await readdir(dir, {recursive: true})
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error(`Directory not found: "${dir}"`, {cause: error})
    }

    throw error
  }

  const files = entries.filter((entry) => /\.jsonl?$/.test(entry))

  return Promise.all(files.map((file) => readFile(join(dir, file), 'utf8')))
}
