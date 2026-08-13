import type {Flow} from '../../../types/flows.js'
import type {ImporterDefinition, ImporterTransport} from '../importer.js'

/** A flow as read from an import file (after its ids have been rewritten). */
export type FlowImportItem = {description: string; flow: string; id?: string; label: string}

export type FlowCreateInput = {cmsHubId: string; description: string; flow: string; label: string}
export type FlowUpdateInput = {description: string; flow: string; id: string; label: string}
export type FlowTransport = ImporterTransport<Flow, FlowCreateInput, FlowUpdateInput>

/** Importer for content flows — matched by label. */
export function createFlowImporter(
  transport: FlowTransport,
  hubId: string,
  parse: (contents: string) => FlowImportItem[],
): ImporterDefinition<FlowImportItem, Flow, FlowCreateInput, FlowUpdateInput> {
  return {
    buildCreate: (item) => ({cmsHubId: hubId, description: item.description, flow: item.flow, label: item.label}),
    buildUpdate: (item, existing) => ({
      description: item.description,
      flow: item.flow,
      id: existing.id,
      label: item.label,
    }),
    existingKey: (entity) => entity.label,
    kind: 'flow',
    label: (item) => item.label,
    matchKey: (item) => item.label,
    parse,
    sourceId: (item) => item.id,
    transport,
  }
}
