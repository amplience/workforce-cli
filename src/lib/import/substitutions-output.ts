import {writeFile} from 'node:fs/promises'
import {basename, join} from 'node:path'

import type {ContentSource} from './content-transform.js'

import {ENTITY_FILE_BASENAME} from '../dependencies/entity-kinds.js'

/** The filename for the main entity's `--substitutions-output` copy: the original basename when `--file` was a path, else `<entityNoun>.json`. */
export function deriveMainFilename(source: string, entityNoun: string): string {
  const match = /^"(.+)"$/.exec(source)
  return match ? basename(match[1]) : `${entityNoun}.json`
}

/**
 * Build the `onSubstituted` callback for the transform. The same callback is used for the main file
 * and every dependency file, naming the output file from `source`.
 */
export function createSubstitutionsOutputWriter(options: {
  entityNoun: string
  logToStderr: (message: string) => void
  outdir: string
}): (contents: string, source: ContentSource) => Promise<void> {
  const {entityNoun, logToStderr, outdir} = options

  return async (contents, source) => {
    const filename =
      source.entityKind === undefined
        ? deriveMainFilename(source.path, entityNoun)
        : `${ENTITY_FILE_BASENAME[source.entityKind]}.${source.extension ?? 'json'}`
    const file = join(outdir, filename)
    await writeFile(file, contents, 'utf8')
    logToStderr(`[dry-run] Wrote substituted contents to ${file}`)
  }
}
