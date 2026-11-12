import {Flags} from '@oclif/core'
import {CLIError} from '@oclif/core/errors'

import type {FlowRunStatus} from '../../../types/flows.js'

import {checkbox} from '../../../lib/prompts.js'
import {FLOW_RUN_STATUSES} from '../../../types/flows.js'

const STATUS_LIST = FLOW_RUN_STATUSES.join(', ')

function normaliseStatuses(input: string): FlowRunStatus[] {
  const statuses: FlowRunStatus[] = []

  for (const part of input.split(',')) {
    const status = part.trim().toUpperCase()

    if (status === '') {
      continue
    }

    if (!(FLOW_RUN_STATUSES as readonly string[]).includes(status)) {
      throw new CLIError(`Invalid status "${part.trim()}". Expected one or more of: ${STATUS_LIST}`)
    }

    if (!statuses.includes(status as FlowRunStatus)) {
      statuses.push(status as FlowRunStatus)
    }
  }

  return statuses
}

/** The `--flow-id` flag shared by the flow run commands. Optional. */
export const flowIdFlag = Flags.string({
  description: 'Only include runs of the content flow with this id',
})

/**
 * Build the `--status` flag shared by the flow run commands; it validates and
 * normalises the comma-separated value. Pass `prompts` for commands that ask for
 * statuses when the flag is omitted, so the help text says so.
 */
export function createStatusFlag(options: {prompts: boolean}) {
  const base = `Only include runs with these statuses, as a comma-separated list (${STATUS_LIST})`

  return Flags.string({
    description: options.prompts
      ? `${base}. Prompts when omitted in an interactive terminal`
      : `${base}. Runs are not filtered by status when omitted`,
    async parse(input) {
      return normaliseStatuses(input).join(',')
    },
  })
}

/** Convert the `--status` flag value into the statuses to filter by; empty means no filtering. */
export function parseStatuses(value?: string): FlowRunStatus[] {
  return value === undefined ? [] : normaliseStatuses(value)
}

/**
 * Let the user pick zero or more statuses. Returns `undefined` when the caller
 * suppresses it (e.g. `--json` output, which is meant for scripts). Whether a terminal
 * is available is decided by `resolveFlagValue`, which only invokes prompts when interactive.
 */
export function createStatusPrompt(suppressed: boolean): () => Promise<string | undefined> {
  return async () => {
    if (suppressed) {
      return
    }

    const selected = await checkbox<FlowRunStatus>({
      choices: FLOW_RUN_STATUSES.map((status) => ({name: status, value: status})),
      message: 'Filter by status (select none to include all)',
    })

    return selected.join(',')
  }
}
