import {Command, Flags} from '@oclif/core'

import type {EntityRef} from '../lib/dependencies/entity-kinds.js'
import type {ExportFormat} from '../lib/export.js'

import {createResolvers} from '../commands/shared/dependencies.service.js'
import {prepareOutputDir, writeDependencies} from '../lib/dependencies/dependency-writer.js'
import {collectReferences} from '../lib/dependencies/extract-references.js'
import {resolveDependencies} from '../lib/dependencies/resolve-dependencies.js'
import {input} from '../lib/prompts.js'
import {BaseCommandWithProfile} from './base-command-with-profile.js'

/** Flags that add optional dependency export to a per-entity export command. */
export const dependencyExportFlags = {
  'dependencies-outdir': Flags.string({
    description: 'Directory to write dependencies to (required with --with-dependencies)',
  }),
  'with-dependencies': Flags.boolean({
    default: false,
    description: 'Also export the entities each item depends on, into --dependencies-outdir',
  }),
}

/**
 * A base command for entity exports that can also export the dependency-tree
 * closure of the exported entities to a directory, in the same per-type layout a
 * flow export writes. Subclasses stream their own entities to stdout, then call
 * `exportDependencies` when `--with-dependencies` is set.
 */
export abstract class ExportBaseCommand<T extends typeof Command> extends BaseCommandWithProfile<T> {
  /**
   * The de-duplicated dependency references found directly on the given entities,
   * excluding each entity's own id so it is never written as its own dependency.
   * Suitable for entities whose references are plain id fields; entities that
   * embed a nested definition (e.g. a flow) should extract their own seeds.
   */
  protected entitySeeds(entities: ReadonlyArray<{id: string}>): EntityRef[] {
    const seen = new Set<string>()
    const seeds: EntityRef[] = []
    for (const entity of entities) {
      for (const ref of collectReferences(entity)) {
        if (ref.id !== entity.id && !seen.has(ref.id)) {
          seen.add(ref.id)
          seeds.push(ref)
        }
      }
    }

    return seeds
  }

  /**
   * Resolve and write the dependency-tree closure for the given seed references.
   * Dependencies that cannot be found are skipped with a warning so the export
   * still succeeds with those that do resolve.
   */
  protected async exportDependencies(seeds: EntityRef[], outdir: string, format: ExportFormat): Promise<void> {
    const resolvers = createResolvers(this.profile.token, this.profile.hubId)
    const {collection, missing} = await this.withProgress('Resolving dependencies...', (update) =>
      resolveDependencies(seeds, resolvers, (resolved, queued) =>
        update(`Resolving dependencies... ${resolved} resolved, ${queued} queued, ${resolved + queued} total`),
      ),
    )

    for (const ref of missing) {
      this.warn(`Skipped ${ref.kind} dependency "${ref.id}" because it could not be found.`)
    }

    const written = await writeDependencies(outdir, collection, format)
    const total = written.reduce((sum, file) => sum + file.count, 0)
    this.logToStderr(`Wrote ${total} ${total === 1 ? 'dependency' : 'dependencies'} to ${outdir}`)
  }

  /**
   * Resolve the required `--dependencies-outdir`: prompt in an interactive
   * terminal, or error when non-interactive. The directory is prepared (created
   * if missing, required empty otherwise).
   */
  protected async resolveDependenciesOutdir(): Promise<string> {
    let outdir = (this.flags as {'dependencies-outdir'?: string})['dependencies-outdir']
    if (outdir === undefined) {
      if (!process.stderr.isTTY) {
        return this.error('The --dependencies-outdir flag is required when using --with-dependencies')
      }

      outdir = await input({message: 'Directory to write dependencies to'})
    }

    try {
      await prepareOutputDir(outdir)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : 'Could not prepare the dependencies output directory')
    }

    return outdir
  }
}
