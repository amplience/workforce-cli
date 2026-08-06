import type {ExportFormat} from '../../lib/export.js'
import type {EntityRef} from '../../lib/flow-export/entity-kinds.js'

import {writeDependencies} from '../../lib/flow-export/dependency-writer.js'
import {resolveDependencies} from '../../lib/flow-export/resolve-dependencies.js'
import {createResolvers} from '../flows/export/dependencies.service.js'

/**
 * Resolve the dependency-tree closure for the given seed references and write it
 * to `outdir`, one file per entity type (reusing the flow-export resolver and
 * writer). Returns the references that could not be found and the number of
 * dependencies written, so the caller can warn and report.
 */
export async function resolveAndWriteDependencies(options: {
  format: ExportFormat
  hubId: string
  outdir: string
  seeds: EntityRef[]
  token: string
}): Promise<{missing: EntityRef[]; total: number}> {
  const {format, hubId, outdir, seeds, token} = options
  const resolvers = createResolvers(token, hubId)
  const {collection, missing} = await resolveDependencies(seeds, resolvers)
  const written = await writeDependencies(outdir, collection, format)
  const total = written.reduce((sum, file) => sum + file.count, 0)
  return {missing, total}
}
