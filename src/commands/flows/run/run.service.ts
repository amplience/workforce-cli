import {parse} from 'csv-parse/sync'
import {stringify} from 'csv-stringify/sync'

import type {RunContentFlowInput} from '../../../types/flows.js'

import {graphqlRequest} from '../../../lib/graphql.js'
import {fetchContentFlow} from '../flows.service.js'

type RunContentFlowResponse = {
  runContentFlow?: string
}

const RUN_CONTENT_FLOW_MUTATION = `
  mutation ($input: RunContentFlowInput!) {
    runContentFlow(input: $input)
  }
`

/** Trigger a content flow run via the Amplience GraphQL API, returning the id of the created run. */
export async function runContentFlow(token: string, input: RunContentFlowInput): Promise<string> {
  const data = await graphqlRequest<RunContentFlowResponse>(token, RUN_CONTENT_FLOW_MUTATION, 'run flow', {input})
  if (!data.runContentFlow) {
    throw new Error('The API did not return a run id')
  }

  return data.runContentFlow
}

type FlowActionDefinition = {
  action?: string
  id?: string
}

type FlowDefinition = {
  actions?: FlowActionDefinition[]
}

/**
 * Find the id of a flow's `webhook-trigger` action by parsing its `flow` JSON
 * definition. `RunContentFlowInput.trigger.actionId` must reference this
 * action for the mutation to invoke the flow at its intended entry point.
 */
export async function resolveTriggerActionId(token: string, flowId: string): Promise<string> {
  const flow = await fetchContentFlow(token, flowId)
  if (flow === undefined) {
    throw new Error(`Flow "${flowId}" was not found`)
  }

  let definition: FlowDefinition
  try {
    definition = JSON.parse(flow.flow) as FlowDefinition
  } catch {
    throw new Error(`Flow "${flowId}" has an invalid flow definition`)
  }

  const triggerAction = definition.actions?.find(
    (action) => action.action === 'webhook-trigger' || action.action === 'chat-message',
  )

  if (triggerAction?.id === undefined) {
    throw new Error(`Flow "${flowId}" has no webhook-trigger or chat-trigger action`)
  }

  return triggerAction.id
}

export type RunRow = {
  flowId: string
  input: string
  label: string
  row: number
}

export type RunResult = {
  error?: string
  flowId: string
  input: string
  label: string
  row: number
  runId?: string
  status: 'failed' | 'success'
}

/** Strip anything but letters and digits so header variants (spacing, case, punctuation) all match. */
function normalizeHeader(header: string): string {
  return header.toLowerCase().replaceAll(/[^a-z0-9]/g, '')
}

/**
 * Parse a `--source` CSV into flow run rows. The header row is required and its
 * "Flow ID", "Input" and "Label" columns are matched case-insensitively (ignoring
 * spacing and punctuation); any other columns are ignored. Throws if any of them
 * are missing — a structural problem with the whole file, not a single row.
 */
export function parseRunRowsCsv(contents: string): RunRow[] {
  // eslint-disable-next-line camelcase -- csv-parse's option is snake_case
  const records = parse(contents, {columns: true, skip_empty_lines: true, trim: true}) as Array<Record<string, string>>

  if (records.length === 0) {
    return []
  }

  const headers = Object.keys(records[0])
  const flowIdHeader = headers.find((header) => normalizeHeader(header) === 'flowid')
  const inputHeader = headers.find((header) => normalizeHeader(header) === 'input')
  const labelHeader = headers.find((header) => normalizeHeader(header) === 'label')

  if (flowIdHeader === undefined || inputHeader === undefined || labelHeader === undefined) {
    throw new Error('The CSV must have a header row with "Flow ID", "Input" and "Label" columns')
  }

  return records.map((record, index) => ({
    flowId: record[flowIdHeader] ?? '',
    input: record[inputHeader] ?? '',
    label: record[labelHeader] ?? '',
    row: index + 2, // +1 for the header row, +1 to make it 1-based
  }))
}

const RESULTS_CSV_COLUMNS = ['row', 'flowId', 'label', 'input', 'status', 'runId', 'error'] as const

/** Write the per-row outcome of a `--source` bulk run to a results CSV, including a status/error column per row. */
export function writeRunResultsCsv(results: RunResult[]): string {
  return stringify(results, {columns: RESULTS_CSV_COLUMNS, header: true})
}
