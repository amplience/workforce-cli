import {readFile} from 'node:fs/promises'
import {join} from 'node:path'

import type {EntityKind} from '../../lib/flow-export/entity-kinds.js'
import type {Stage} from '../../lib/import/orchestrate.js'
import type {AIModel} from '../../types/ai-models.js'
import type {Extension, ExtensionRelease} from '../../types/extensions.js'
import type {Flow} from '../../types/flows.js'

import {ENTITY_FILE_BASENAME} from '../../lib/flow-export/entity-kinds.js'
import {createAiModelImporter, toAiModelItem} from '../../lib/import/importers/ai-model.js'
import {createAudienceImporter, toAudienceItem} from '../../lib/import/importers/audience.js'
import {createBrandImporter, toBrandItem} from '../../lib/import/importers/brand.js'
import {createCustomTemplateImporter, toTemplateItem} from '../../lib/import/importers/custom-template.js'
import {createExtensionInstanceImporter, toInstanceItem} from '../../lib/import/importers/extension-instance.js'
import {createExtensionReleaseImporter, toReleaseItem} from '../../lib/import/importers/extension-release.js'
import {createExtensionImporter, toExtensionItem} from '../../lib/import/importers/extension.js'
import {createFlowImporter, FlowImportItem} from '../../lib/import/importers/flow.js'
import {createToneImporter, toToneItem} from '../../lib/import/importers/tone.js'
import {createWebhookImporter, toWebhookItem} from '../../lib/import/importers/webhook.js'
import {parseImportFile} from '../../lib/import/parse-import-file.js'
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
import {createExtension, fetchExtensions, updateExtension} from '../extensions/extensions.service.js'
import {
  createExtensionInstance,
  fetchExtensionInstances,
  updateExtensionInstance,
} from '../extensions/instances/instances.service.js'
import {
  createExtensionRelease,
  fetchExtensionReleases,
  updateExtensionRelease,
} from '../extensions/releases/releases.service.js'
import {createContentFlow, fetchAllContentFlows, updateContentFlow} from '../flows/flows.service.js'
import {parseFlows} from '../flows/import/import.service.js'
import {
  createContentGenerationTone,
  fetchAllContentGenerationTones,
  updateContentGenerationTone,
} from '../tones/tones.service.js'
import {createWebhookListener, fetchAllWebhookListeners, updateWebhookListener} from '../webhooks/webhooks.service.js'

/** An instance shape carrying just the fields needed to detect externally-managed extensions. */
type InstanceWithExtensionPermissions = {
  extension?: {cmsHub?: {userPermissions?: string[]}; id?: string}
}

/** Read a dependency file for a type, trying the ndjson then json extension. */
export async function readTypeFile(dir: string, basename: string): Promise<string | undefined> {
  for (const extension of ['jsonl', 'json']) {
    try {
      // eslint-disable-next-line no-await-in-loop
      return await readFile(join(dir, `${basename}.${extension}`), 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error
      }
    }
  }

  return undefined
}

/**
 * Collect the externally-managed extension ids from already-parsed instances —
 * the exporting user lacked READ permission (`extension.cmsHub.userPermissions`
 * omits `READ`). These extensions (and their releases) are globally installed on
 * every hub, so their ids are referenced as-is rather than created or updated.
 */
export function globalExtensionIdsFromInstances(instances: readonly InstanceWithExtensionPermissions[]): Set<string> {
  const global = new Set<string>()
  for (const {extension} of instances) {
    if (extension?.id !== undefined && !(extension.cmsHub?.userPermissions ?? []).includes('READ')) {
      global.add(extension.id)
    }
  }

  return global
}

/**
 * Compute the externally-managed extension ids from the extension-instance
 * dependency file in `dir`. The permission is only recorded on the instances
 * file's nested extension, so the set is derived from there.
 */
export async function computeGlobalExtensionIds(dir: string): Promise<Set<string>> {
  const contents = await readTypeFile(dir, ENTITY_FILE_BASENAME['extension-instance'])
  if (contents === undefined) {
    return new Set()
  }

  const entries = parseImportFile(contents, (parsed) => parsed as InstanceWithExtensionPermissions, {
    arrayTypeError: 'File must contain a JSON array of extension instances',
  })

  return globalExtensionIdsFromInstances(entries)
}

async function listAllExtensions(token: string, hubId: string): Promise<Extension[]> {
  const all: Extension[] = []
  let after: string | undefined
  let hasNextPage = true
  while (hasNextPage) {
    // eslint-disable-next-line no-await-in-loop
    const page = await fetchExtensions(token, hubId, {after, first: 50})
    all.push(...page.extensions)
    hasNextPage = page.pageInfo.hasNextPage
    after = page.pageInfo.endCursor ?? undefined
    if (after === undefined) break
  }

  return all
}

async function listReleases(token: string, extensionId: string): Promise<ExtensionRelease[]> {
  const all: ExtensionRelease[] = []
  let after: string | undefined
  let hasNextPage = true
  while (hasNextPage) {
    // eslint-disable-next-line no-await-in-loop
    const page = await fetchExtensionReleases(token, extensionId, {after, first: 50})
    all.push(...page.releases)
    hasNextPage = page.pageInfo.hasNextPage
    after = page.pageInfo.endCursor ?? undefined
    if (after === undefined) break
  }

  return all
}

/** The union of every importer definition the wiring can produce. */
type AnyImporter =
  | ReturnType<typeof createAiModelImporter>
  | ReturnType<typeof createAudienceImporter>
  | ReturnType<typeof createBrandImporter>
  | ReturnType<typeof createCustomTemplateImporter>
  | ReturnType<typeof createExtensionImporter>
  | ReturnType<typeof createExtensionInstanceImporter>
  | ReturnType<typeof createExtensionReleaseImporter>
  | ReturnType<typeof createToneImporter>
  | ReturnType<typeof createWebhookImporter>

/** Build a per-kind importer with its transport and parser wired to existing services. */
export function buildImporter(
  kind: 'ai-model',
  token: string,
  hubId: string,
  globalExtensionIds: Set<string>,
): ReturnType<typeof createAiModelImporter>
export function buildImporter(
  kind: 'audience',
  token: string,
  hubId: string,
  globalExtensionIds: Set<string>,
): ReturnType<typeof createAudienceImporter>
export function buildImporter(
  kind: 'brand',
  token: string,
  hubId: string,
  globalExtensionIds: Set<string>,
): ReturnType<typeof createBrandImporter>
export function buildImporter(
  kind: 'custom-template',
  token: string,
  hubId: string,
  globalExtensionIds: Set<string>,
): ReturnType<typeof createCustomTemplateImporter>
export function buildImporter(
  kind: 'extension',
  token: string,
  hubId: string,
  globalExtensionIds: Set<string>,
): ReturnType<typeof createExtensionImporter>
export function buildImporter(
  kind: 'extension-instance',
  token: string,
  hubId: string,
  globalExtensionIds: Set<string>,
): ReturnType<typeof createExtensionInstanceImporter>
export function buildImporter(
  kind: 'extension-release',
  token: string,
  hubId: string,
  globalExtensionIds: Set<string>,
): ReturnType<typeof createExtensionReleaseImporter>
export function buildImporter(
  kind: 'tone',
  token: string,
  hubId: string,
  globalExtensionIds: Set<string>,
): ReturnType<typeof createToneImporter>
export function buildImporter(
  kind: 'webhook',
  token: string,
  hubId: string,
  globalExtensionIds: Set<string>,
): ReturnType<typeof createWebhookImporter>
export function buildImporter(
  kind: EntityKind,
  token: string,
  hubId: string,
  globalExtensionIds: Set<string>,
): AnyImporter
export function buildImporter(
  kind: EntityKind,
  token: string,
  hubId: string,
  globalExtensionIds: Set<string>,
): AnyImporter {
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
          create: (input) => createExtension(token, input),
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
      )
    }

    case 'extension-release': {
      return createExtensionReleaseImporter(
        {
          create: (input) => createExtensionRelease(token, input),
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
]

/**
 * Load each present dependency file from `dir` and pair it with its importer, in
 * dependency order. A type whose file is absent contributes no stage. The set of
 * externally-managed extension ids is supplied by the caller (derived from the
 * dependency instances file or from the instances being imported).
 */
export async function buildDependencyStages(
  token: string,
  hubId: string,
  dir: string,
  globalExtensionIds: Set<string>,
): Promise<Stage[]> {
  const stages: Stage[] = []

  for (const kind of STAGE_ORDER) {
    const importer = buildImporter(kind, token, hubId, globalExtensionIds)
    // eslint-disable-next-line no-await-in-loop
    const contents = await readTypeFile(dir, ENTITY_FILE_BASENAME[kind])
    if (contents === undefined) {
      continue
    }

    const items = importer.parse(contents)
    stages.push({def: importer as unknown as Stage['def'], items: items as unknown[]})
  }

  return stages
}

/** Build the flow importer wired to the flow service for the given hub. */
export function buildFlowImporter(token: string, hubId: string) {
  return createFlowImporter(
    {
      create: (input) => createContentFlow(token, input) as Promise<Flow>,
      list: () => fetchAllContentFlows(token, hubId),
      update: (input) => updateContentFlow(token, input) as Promise<Flow>,
    },
    hubId,
    parseFlows as (contents: string) => FlowImportItem[],
  )
}

/**
 * Build the ordered dependency stages from the folder produced by
 * `flows export --with-dependencies`. The externally-managed extension ids are
 * derived from the folder's extension-instance file.
 */
export async function buildDependencyStagesFromDir(token: string, hubId: string, dir: string): Promise<Stage[]> {
  const globalExtensionIds = await computeGlobalExtensionIds(dir)
  return buildDependencyStages(token, hubId, dir, globalExtensionIds)
}
