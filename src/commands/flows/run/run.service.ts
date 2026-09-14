import {parse} from 'csv-parse/sync'
import {stringify} from 'csv-stringify/sync'

import type {RunContentFlowInput} from '../../../types/flows.js'

import {graphqlRequest} from '../../../lib/graphql.js'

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

export type RunRow = {
  flowId: string
  input: string
  row: number
}

export type RunResult = {
  error?: string
  flowId: string
  input: string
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
 * "Flow ID" and "Input" columns are matched case-insensitively (ignoring spacing
 * and punctuation); any other columns are ignored. Throws if either column is
 * missing — a structural problem with the whole file, not a single row.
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

  if (flowIdHeader === undefined || inputHeader === undefined) {
    throw new Error('The CSV must have a header row with "Flow ID" and "Input" columns')
  }

  return records.map((record, index) => ({
    flowId: record[flowIdHeader] ?? '',
    input: record[inputHeader] ?? '',
    row: index + 2, // +1 for the header row, +1 to make it 1-based
  }))
}

const RESULTS_CSV_COLUMNS = ['row', 'flowId', 'input', 'status', 'runId', 'error'] as const

/** Write the per-row outcome of a `--source` bulk run to a results CSV, including a status/error column per row. */
export function writeRunResultsCsv(results: RunResult[]): string {
  return stringify(results, {columns: RESULTS_CSV_COLUMNS, header: true})
}
