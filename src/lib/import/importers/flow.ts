import type {Flow, FlowStatus} from '../../../types/flows.js'
import type {ImporterDefinition, ImporterTransport} from '../importer.js'

import {extractReferences} from '../../dependencies/extract-references.js'

/** A flow as read from an import file (after its ids have been rewritten). */
export type FlowImportItem = {
  description: string
  flow: string
  id?: string
  label: string
  status?: FlowStatus
}

export type FlowCreateInput = {cmsHubId: string; description: string; flow: string; label: string; status?: FlowStatus}
export type FlowUpdateInput = {description: string; flow: string; id: string; label: string; status?: FlowStatus}
export type FlowTransport = ImporterTransport<Flow, FlowCreateInput, FlowUpdateInput>

/**
 * Validate a parsed value as a flow object and normalise it into an
 * `ImportFlow`. `location` describes where the value came from (e.g. a line or
 * array index) and is used in error messages.
 */
export function toFlow(parsed: unknown, location: string): FlowImportItem {
  const data = parsed as {description?: unknown; flow?: unknown; id?: unknown; label?: unknown; status?: unknown}

  if (typeof data?.label !== 'string' || typeof data?.description !== 'string' || typeof data?.flow !== 'string') {
    throw new TypeError(`${location} must contain "label", "description" and "flow" string properties`)
  }

  const flow: FlowImportItem = {description: data.description, flow: data.flow, label: data.label}

  if (typeof data.id === 'string') {
    flow.id = data.id
  }

  if (data.status === 'ENABLED' || data.status === 'DISABLED') {
    flow.status = data.status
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
    buildCreate: (item) => ({
      cmsHubId: hubId,
      description: item.description,
      flow: item.flow,
      label: item.label,
      status: item.status,
    }),
    buildUpdate: (item, existing) => ({
      description: item.description,
      flow: item.flow,
      id: existing.id,
      label: item.label,
      status: item.status,
    }),
    // The flow definition is a serialised-JSON string, so references inside it are invisible to the
    // generic object-walking `collectReferences` — extract them from the parsed definition instead.
    dependencyReferences: (item) => extractReferences(item.flow),
    existingKey: (entity) => entity.label,
    kind: 'flow',
    label: (item) => item.label,
    matchKey: (item) => item.label,
    parse,
    sourceId: (item) => item.id,
    transport,
  }
}
