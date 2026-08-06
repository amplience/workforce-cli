import type {Stage} from '../../../lib/import/orchestrate.js'
import type {Flow} from '../../../types/flows.js'

import {createFlowImporter, FlowImportItem} from '../../../lib/import/importers/flow.js'
import {
  buildDependencyStages as buildStages,
  computeGlobalExtensionIds,
} from '../../shared/import-transports.service.js'
import {createContentFlow, fetchAllContentFlows, updateContentFlow} from '../flows.service.js'
import {parseFlows} from './import.service.js'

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
 * Build the ordered dependency stages for a flow import from the folder produced
 * by `flows export --with-dependencies`. The externally-managed extension ids are
 * derived from the folder's extension-instance file.
 */
export async function buildDependencyStages(token: string, hubId: string, dir: string): Promise<Stage[]> {
  const globalExtensionIds = await computeGlobalExtensionIds(dir)
  return buildStages(token, hubId, dir, globalExtensionIds)
}
