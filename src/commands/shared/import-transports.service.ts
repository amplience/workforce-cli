import {readFile} from 'node:fs/promises'
import {join} from 'node:path'

import type {EntityKind, EntityRef} from '../../lib/dependencies/entity-kinds.js'
import type {ContentTransform} from '../../lib/import/content-transform.js'
import type {Stage} from '../../lib/import/orchestrate.js'
import type {AIModel} from '../../types/ai-models.js'
import type {Flow} from '../../types/flows.js'

import {ENTITY_FILE_BASENAME} from '../../lib/dependencies/entity-kinds.js'
import {createAiModelImporter, toAiModelItem} from '../../lib/import/importers/ai-model.js'
import {createAudienceImporter, toAudienceItem} from '../../lib/import/importers/audience.js'
import {createBrandImporter, toBrandItem} from '../../lib/import/importers/brand.js'
import {createCustomTemplateImporter, toTemplateItem} from '../../lib/import/importers/custom-template.js'
import {
  collectGlobalExtensionIds,
  createExtensionInstanceImporter,
  toInstanceItem,
} from '../../lib/import/importers/extension-instance.js'
import {createExtensionReleaseImporter, toReleaseItem} from '../../lib/import/importers/extension-release.js'
import {createExtensionImporter, toExtensionItem} from '../../lib/import/importers/extension.js'
import {createFlowImporter, toFlow} from '../../lib/import/importers/flow.js'
import {createToneImporter, toToneItem} from '../../lib/import/importers/tone.js'
import {createWebhookImporter, toWebhookItem} from '../../lib/import/importers/webhook.js'
import {parseImportFile} from '../../lib/import/parse-import-file.js'
import {pruneDependencyStages} from '../../lib/import/prune-dependencies.js'
import {
  disableContentGenerationModel,
  enableContentGenerationModel,
  fetchContentGenerationModels,
} from '../ai-models/ai-models.service.js'
import {createAudience, fetchAllAudiences, updateAudience} from '../audiences/audiences.service.js'
import {createBrand, fetchBrands, updateBrand} from '../brands/brands.service.js'
import {
  createCustomTemplate,
  fetchCustomTemplates,
  updateCustomTemplate,
} from '../custom-templates/custom-templates.service.js'
import {createExtension, listAllExtensions, updateExtension} from '../extensions/extensions.service.js'
import {
  createExtensionInstance,
  fetchExtensionInstances,
  updateExtensionInstance,
} from '../extensions/instances/instances.service.js'
import {createExtensionRelease, listReleases, updateExtensionRelease} from '../extensions/releases/releases.service.js'
import {
  createContentFlow,
  fetchAllContentFlows,
  setContentFlowStatus,
  updateContentFlow,
} from '../flows/flows.service.js'
import {
  createContentGenerationTone,
  fetchAllContentGenerationTones,
  updateContentGenerationTone,
} from '../tones/tones.service.js'
import {createWebhookListener, fetchAllWebhookListeners, updateWebhookListener} from '../webhooks/webhooks.service.js'

/** Read a dependency file for a type, trying the ndjson then json extension. */
async function readTypeFile(
  dir: string,
  basename: string,
): Promise<undefined | {contents: string; extension: 'json' | 'jsonl'}> {
  for (const extension of ['jsonl', 'json'] as const) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const contents = await readFile(join(dir, `${basename}.${extension}`), 'utf8')
      return {contents, extension}
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error
      }
    }
  }

  return undefined
}

/**
 * Seed the shared set of extension ids this hub does not own, from the instances
 * file (the only place `extension.cmsHub.userPermissions` is recorded). The set
 * is mutable: the extension importer adds to it as it reuses public and
 * other-hub extensions, so the extension-release stage skips their releases too.
 */
async function computeGlobalExtensionIds(dir: string): Promise<Set<string>> {
  const file = await readTypeFile(dir, ENTITY_FILE_BASENAME['extension-instance'])
  if (file === undefined) {
    return new Set()
  }

  return collectGlobalExtensionIds(
    parseImportFile(file.contents, toInstanceItem, {
      arrayTypeError: 'File must contain a JSON array of extension instances',
    }),
  )
}

/**
 * The union of every importer definition `buildImporter` can return, used as the
 * return type of its `EntityKind` overload (the dependency-stage loop) where the
 * kind is not a literal.
 */
type BuiltImporter =
  | ReturnType<typeof createAiModelImporter>
  | ReturnType<typeof createAudienceImporter>
  | ReturnType<typeof createBrandImporter>
  | ReturnType<typeof createCustomTemplateImporter>
  | ReturnType<typeof createExtensionImporter>
  | ReturnType<typeof createExtensionInstanceImporter>
  | ReturnType<typeof createExtensionReleaseImporter>
  | ReturnType<typeof createFlowImporter>
  | ReturnType<typeof createToneImporter>
  | ReturnType<typeof createWebhookImporter>

/**
 * Build a per-kind importer with its transport and parser wired to existing
 * services. `globalExtensionIds` only affects the extension and
 * extension-release importers; a single-entity port that never touches
 * extensions owned by another hub can omit it. Overloaded so a literal `kind` yields that
 * entity's concrete importer type (for single-entity command ports), while an
 * `EntityKind` variable yields the union (for the dependency-stage loop).
 */
export function buildImporter(
  kind: 'ai-model',
  token: string,
  hubId: string,
  globalExtensionIds?: Set<string>,
): ReturnType<typeof createAiModelImporter>
export function buildImporter(
  kind: 'audience',
  token: string,
  hubId: string,
  globalExtensionIds?: Set<string>,
): ReturnType<typeof createAudienceImporter>
export function buildImporter(
  kind: 'brand',
  token: string,
  hubId: string,
  globalExtensionIds?: Set<string>,
): ReturnType<typeof createBrandImporter>
export function buildImporter(
  kind: 'custom-template',
  token: string,
  hubId: string,
  globalExtensionIds?: Set<string>,
): ReturnType<typeof createCustomTemplateImporter>
export function buildImporter(
  kind: 'extension',
  token: string,
  hubId: string,
  globalExtensionIds?: Set<string>,
): ReturnType<typeof createExtensionImporter>
export function buildImporter(
  kind: 'extension-instance',
  token: string,
  hubId: string,
  globalExtensionIds?: Set<string>,
): ReturnType<typeof createExtensionInstanceImporter>
export function buildImporter(
  kind: 'extension-release',
  token: string,
  hubId: string,
  globalExtensionIds?: Set<string>,
): ReturnType<typeof createExtensionReleaseImporter>
export function buildImporter(
  kind: 'flow',
  token: string,
  hubId: string,
  globalExtensionIds?: Set<string>,
): ReturnType<typeof createFlowImporter>
export function buildImporter(
  kind: 'tone',
  token: string,
  hubId: string,
  globalExtensionIds?: Set<string>,
): ReturnType<typeof createToneImporter>
export function buildImporter(
  kind: 'webhook',
  token: string,
  hubId: string,
  globalExtensionIds?: Set<string>,
): ReturnType<typeof createWebhookImporter>
export function buildImporter(
  kind: EntityKind,
  token: string,
  hubId: string,
  globalExtensionIds?: Set<string>,
): BuiltImporter
export function buildImporter(
  kind: EntityKind,
  token: string,
  hubId: string,
  globalExtensionIds: Set<string> = new Set(),
): BuiltImporter {
  switch (kind) {
    case 'ai-model': {
      return createAiModelImporter(
        {
          create() {
            throw new Error('AI models cannot be created')
          },
          list: () => fetchContentGenerationModels(token, hubId),
          async update(input) {
            await (input.enabled
              ? enableContentGenerationModel(token, input.hubId, input.id)
              : disableContentGenerationModel(token, input.hubId, input.id))
            return {id: input.id} as AIModel
          },
        },
        hubId,
        (contents) =>
          parseImportFile(contents, toAiModelItem, {arrayTypeError: 'File must contain a JSON array of AI models'}),
      )
    }

    case 'audience': {
      return createAudienceImporter(
        {
          create: (input) => createAudience(token, input),
          list: () => fetchAllAudiences(token, hubId),
          update: (input) => updateAudience(token, input),
        },
        hubId,
        (contents) =>
          parseImportFile(contents, toAudienceItem, {arrayTypeError: 'File must contain a JSON array of audiences'}),
      )
    }

    case 'brand': {
      return createBrandImporter(
        {
          create: (input) => createBrand(token, input),
          list: () => fetchBrands(token, hubId),
          update: (input) => updateBrand(token, input),
        },
        hubId,
        (contents) =>
          parseImportFile(contents, toBrandItem, {arrayTypeError: 'File must contain a JSON array of brands'}),
      )
    }

    case 'custom-template': {
      return createCustomTemplateImporter(
        {
          create: (input) => createCustomTemplate(token, input),
          list: () => fetchCustomTemplates(token, hubId),
          update: (input) => updateCustomTemplate(token, input),
        },
        hubId,
        (contents) =>
          parseImportFile(contents, toTemplateItem, {
            arrayTypeError: 'File must contain a JSON array of custom templates',
          }),
      )
    }

    case 'extension': {
      return createExtensionImporter(
        {
          async create(input) {
            const created = await createExtension(token, input)
            // CreateExtensionInput has no visibility field - apply it as a follow-up update.
            return input.visibility !== undefined && input.visibility !== created.visibility
              ? updateExtension(token, {id: created.id, visibility: input.visibility})
              : created
          },
          list: () => listAllExtensions(token, hubId),
          update: (input) => updateExtension(token, input),
        },
        hubId,
        (contents) =>
          parseImportFile(contents, toExtensionItem, {arrayTypeError: 'File must contain a JSON array of extensions'}),
        globalExtensionIds,
      )
    }

    case 'extension-instance': {
      return createExtensionInstanceImporter(
        {
          create: (input) => createExtensionInstance(token, input),
          list: () => fetchExtensionInstances(token, hubId),
          update: (input) => updateExtensionInstance(token, input),
        },
        hubId,
        (contents) =>
          parseImportFile(contents, toInstanceItem, {
            arrayTypeError: 'File must contain a JSON array of extension instances',
          }),
        globalExtensionIds,
      )
    }

    case 'extension-release': {
      return createExtensionReleaseImporter(
        {
          async create(input) {
            const created = await createExtensionRelease(token, input)
            // The create mutation cannot set `deprecated`, so a deprecated release needs a follow-up update.
            if (input.deprecated) {
              return updateExtensionRelease(token, {deprecated: true, id: created.id})
            }

            return created
          },
          list: () => Promise.resolve([]),
          update: (input) => updateExtensionRelease(token, input),
        },
        (extensionId) => listReleases(token, extensionId),
        (contents) =>
          parseImportFile(contents, toReleaseItem, {
            arrayTypeError: 'File must contain a JSON array of extension releases',
          }),
        globalExtensionIds,
      )
    }

    case 'flow': {
      return createFlowImporter(
        {
          async create(input) {
            const created = (await createContentFlow(token, input)) as Flow
            if (input.status !== undefined) {
              await setContentFlowStatus(token, created.id, input.status)
            }

            return created
          },
          list: () => fetchAllContentFlows(token, hubId),
          async update(input) {
            const updated = (await updateContentFlow(token, input)) as Flow
            if (input.status !== undefined) {
              await setContentFlowStatus(token, updated.id, input.status)
            }

            return updated
          },
        },
        hubId,
        (contents) => parseImportFile(contents, toFlow, {arrayTypeError: 'File must contain a JSON array of flows'}),
      )
    }

    case 'tone': {
      return createToneImporter(
        {
          create: (input) => createContentGenerationTone(token, input),
          list: () => fetchAllContentGenerationTones(token, hubId),
          update: (input) => updateContentGenerationTone(token, input),
        },
        hubId,
        (contents) =>
          parseImportFile(contents, toToneItem, {arrayTypeError: 'File must contain a JSON array of tones'}),
      )
    }

    case 'webhook': {
      return createWebhookImporter(
        {
          create: (input) => createWebhookListener(token, input),
          list: () => fetchAllWebhookListeners(token, hubId),
          update: (input) => updateWebhookListener(token, input),
        },
        hubId,
        (contents) =>
          parseImportFile(contents, toWebhookItem, {arrayTypeError: 'File must contain a JSON array of webhooks'}),
      )
    }
  }
}

/** The order dependencies must be imported so every reference resolves before its dependant. */
const STAGE_ORDER: EntityKind[] = [
  'ai-model',
  'extension',
  'extension-release',
  'extension-instance',
  'tone',
  'brand',
  'audience',
  'custom-template',
  'webhook',
  'flow',
]

/**
 * Load every present per-kind file from `dir` (the layout `hubs export` and
 * `--dependencies-outdir` write) and pair each with its importer, in dependency
 * order. A type whose file is absent contributes no stage.
 *
 * When given, `transformContents` is applied to each file's raw contents before
 * it is parsed — the same transform a caller applies to its main import file,
 * so a feature (e.g. secrets, substitutions) behaves identically regardless of
 * which file it sees.
 */
async function loadStages(
  token: string,
  hubId: string,
  dir: string,
  transformContents?: ContentTransform,
): Promise<Stage[]> {
  const globalExtensionIds = await computeGlobalExtensionIds(dir)
  const stages: Stage[] = []

  for (const kind of STAGE_ORDER) {
    const importer = buildImporter(kind, token, hubId, globalExtensionIds)
    // eslint-disable-next-line no-await-in-loop
    const file = await readTypeFile(dir, ENTITY_FILE_BASENAME[kind])
    if (file === undefined) {
      continue
    }

    const filePath = join(dir, ENTITY_FILE_BASENAME[kind])
    // eslint-disable-next-line no-await-in-loop
    const transformed = await transformContents?.(file.contents, {
      entityKind: kind,
      extension: file.extension,
      path: filePath,
    })
    const contents = transformed ?? file.contents

    const items = importer.parse(contents)
    stages.push({def: importer as unknown as Stage['def'], items: items as unknown[]})
  }

  return stages
}

/**
 * Load dependency stages from `dir`, keeping only the entities transitively
 * referenced by `seeds`. A type whose entities are all unreferenced
 * contributes no stage. Pruning always applies: dependencies in the directory
 * that the imported entities do not use are never imported. Used by
 * single-entity `--with-dependencies` imports (e.g. flows), where `seeds` are
 * the references extracted from the entities being imported.
 */
export async function buildDependencyStages(
  token: string,
  hubId: string,
  dir: string,
  options: {
    seeds: EntityRef[]
    transformContents?: ContentTransform
  },
): Promise<Stage[]> {
  const stages = await loadStages(token, hubId, dir, options.transformContents)
  return pruneDependencyStages(stages, options.seeds)
}

/**
 * Load every entity from every present per-kind file in `dir`, unpruned — used
 * by a whole-hub import, where every entity in the directory is imported
 * regardless of whether anything references it (unlike `buildDependencyStages`,
 * which only imports what a set of seed entities transitively reference).
 */
export async function buildAllStages(
  token: string,
  hubId: string,
  dir: string,
  options: {transformContents?: ContentTransform} = {},
): Promise<Stage[]> {
  return loadStages(token, hubId, dir, options.transformContents)
}
