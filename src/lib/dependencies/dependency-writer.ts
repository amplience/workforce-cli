import {mkdir, readdir, writeFile} from 'node:fs/promises'
import {join} from 'node:path'

import type {ExportFormat} from '../export.js'
import type {EntityKind} from './entity-kinds.js'
import type {DependencyCollection} from './resolve-dependencies.js'

import {formatExport} from '../export.js'
import {ENTITY_FILE_BASENAME} from './entity-kinds.js'

/** A dependency file written to the output directory. */
export type WrittenFile = {
  count: number
  file: string
  kind: EntityKind
}

/**
 * Prepare the dependency output directory. Creates it (with parents) when it
 * does not exist; when it already exists it must be empty, otherwise this throws
 * so an export never overwrites unrelated content.
 */
export async function prepareOutputDir(dir: string, mode?: number): Promise<void> {
  let entries: string[]

  try {
    entries = await readdir(dir)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      await mkdir(dir, {mode, recursive: true})
      return
    }

    throw error
  }

  if (entries.length > 0) {
    throw new Error(`Output directory "${dir}" is not empty. Choose an empty or new directory.`)
  }
}

/**
 * Write the resolved dependencies to `dir`, one file per entity kind that has at
 * least one entity. Each file uses the same serialisation as the flows output
 * (`<type>.jsonl` for ndjson, `<type>.json` for a JSON array). File names are
 * fixed per kind, so no user- or entity-derived value ever forms a path segment.
 */
export async function writeDependencies(
  dir: string,
  collection: DependencyCollection,
  format: ExportFormat,
  mode?: number,
): Promise<WrittenFile[]> {
  const extension = format === 'json' ? 'json' : 'jsonl'
  const written: WrittenFile[] = []

  for (const [kind, entities] of collection) {
    if (entities.size === 0) {
      continue
    }

    const items = [...entities.values()]
    const file = join(dir, `${ENTITY_FILE_BASENAME[kind]}.${extension}`)

    // eslint-disable-next-line no-await-in-loop
    await writeFile(file, formatExport(items, format), {encoding: 'utf8', mode})

    written.push({count: items.length, file, kind})
  }

  return written
}
