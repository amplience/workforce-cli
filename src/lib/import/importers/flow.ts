import type {Flow} from '../../../types/flows.js'
import type {ImporterDefinition, ImporterTransport} from '../importer.js'

/** A flow as read from an import file (after its ids have been rewritten). */
export type FlowImportItem = {description: string; flow: string; id?: string; label: string}

export type FlowCreateInput = {cmsHubId: string; description: string; flow: string; label: string}
export type FlowUpdateInput = {description: string; flow: string; id: string; label: string}
export type FlowTransport = ImporterTransport<Flow, FlowCreateInput, FlowUpdateInput>

/**
 * Validate a parsed value as a flow object and normalise it into an
 * `ImportFlow`. `location` describes where the value came from (e.g. a line or
 * array index) and is used in error messages.
 */
export function toFlow(parsed: unknown, location: string): FlowImportItem {
  const data = parsed as {description?: unknown; flow?: unknown; id?: unknown; label?: unknown}

  if (typeof data?.label !== 'string' || typeof data?.description !== 'string' || typeof data?.flow !== 'string') {
    throw new TypeError(`${location} must contain "label", "description" and "flow" string properties`)
  }

  const flow: FlowImportItem = {description: data.description, flow: data.flow, label: data.label}

  if (typeof data.id === 'string') {
    flow.id = data.id
  }

  return flow
}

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
