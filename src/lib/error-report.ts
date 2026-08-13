import {appendFileSync, mkdirSync, renameSync, statSync} from 'node:fs'
import {homedir} from 'node:os'
import path from 'node:path'
import {inspect} from 'node:util'

import {ApiError} from './graphql.js'

const LOGS_DIR = path.join('.amplience', 'workforce', 'logs')
const LOG_FILE = 'error.log'

/** Rotate the log once it grows beyond this size so it never grows unbounded. */
const MAX_LOG_BYTES = 1_000_000

/** Flag names whose values are secrets and must never be written to the log. */
const SECRET_FLAG_PATTERN = /^(-t|--token|--password|--authorization|--secret)$/i

/** Matches "Bearer <token>" so any leaked access token can be scrubbed. */
const BEARER_PATTERN = /Bearer\s+[\w.\-~+/]+=*/gi

/** Variable keys whose values are secrets and must never be written to the log. */
const SECRET_VARIABLE_PATTERN = /^(token|password|secret|authorization|apiKey|api_key)$/i

const REDACTED = '[REDACTED]'

export interface ErrorReportContext {
  /** The raw argv the command was invoked with (secrets are redacted). */
  argv?: readonly string[]
  /** The oclif command id (e.g. "flows get"). */
  commandId?: string
  error: unknown
  /** Override the log file path. Intended for tests. */
  logPath?: string
  /** The CLI version (from `this.config.version`). */
  version?: string
}

/**
 * Absolute path to the persistent error log in the user's home directory.
 */
export function getErrorLogPath(): string {
  return path.join(homedir(), LOGS_DIR, LOG_FILE)
}

/**
 * Redact secret flag values from an argv array so tokens and passwords are
 * never persisted. Handles both `--token value` and `--token=value` forms.
 */
export function redactArgv(argv: readonly string[]): string[] {
  const result: string[] = []

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const [name] = arg.split('=', 1)

    if (SECRET_FLAG_PATTERN.test(name)) {
      if (arg.includes('=')) {
        result.push(`${name}=${REDACTED}`)
      } else {
        result.push(arg)
        // The following token, if present, is the secret value.
        if (i + 1 < argv.length) {
          result.push(REDACTED)
          i += 1
        }
      }

      continue
    }

    result.push(arg)
  }

  return result
}

/**
 * Scrub any "Bearer <token>" occurrences from free text (error messages and
 * stack traces) as a defence-in-depth measure.
 */
function scrubSecrets(text: string): string {
  return text.replaceAll(BEARER_PATTERN, `Bearer ${REDACTED}`)
}

/** Redact top-level variable values whose keys look like secrets. */
function redactVariables(variables: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(variables).map(([key, value]) => [key, SECRET_VARIABLE_PATTERN.test(key) ? REDACTED : value]),
  )
}

/** Extract the GraphQL operation name from a query string, or return '(anonymous)'. */
function extractOperationName(query: string): string {
  const match = /^\s*(query|mutation|subscription)\s+(\w+)/m.exec(query)
  return match ? match[2] : '(anonymous)'
}

/**
 * Build the full, human-readable report body for an error.
 */
export function formatErrorReport(context: ErrorReportContext): string {
  const {argv, commandId, error, version} = context
  const err = error instanceof Error ? error : undefined

  const lines: string[] = [
    '=== workforce-cli error report ===',
    `Timestamp:    ${new Date().toISOString()}`,
    `CLI version:  ${version ?? 'unknown'}`,
    `Node version: ${process.version}`,
    `Platform:     ${process.platform} ${process.arch}`,
    `Command:      ${commandId ?? 'unknown'}`,
    `Arguments:    ${argv ? redactArgv(argv).join(' ') : 'unknown'}`,
    `Error name:   ${err?.name ?? typeof error}`,
    `Error:        ${scrubSecrets(err?.message ?? inspect(error))}`,
  ]

  if (error instanceof ApiError) {
    lines.push(`API error type: ${error.type}`)

    if (error.statusCode !== undefined) {
      lines.push(`API status:     ${error.statusCode}`)
    }

    if (error.query) {
      lines.push(`GQL operation:  ${extractOperationName(error.query)}`)
    }

    if (error.variables !== undefined) {
      lines.push(`GQL variables:  ${scrubSecrets(JSON.stringify(redactVariables(error.variables)))}`)
    }
  }

  if (err?.stack) {
    lines.push('Stack trace:', scrubSecrets(err.stack))
  }

  if (err?.cause !== undefined) {
    lines.push('Cause:', scrubSecrets(inspect(err.cause)))
  }

  lines.push('===================================', '')

  return lines.join('\n')
}

/**
 * Persist a detailed error report to the rolling log file and return the path
 * it was written to, or `undefined` if the report could not be written (writing
 * a report must never mask the original error).
 */
export function writeErrorReport(context: ErrorReportContext): string | undefined {
  const logPath = context.logPath ?? getErrorLogPath()

  try {
    mkdirSync(path.dirname(logPath), {mode: 0o700, recursive: true})
    rotateIfNeeded(logPath)
    appendFileSync(logPath, formatErrorReport(context), {mode: 0o600})
    return logPath
  } catch {
    return undefined
  }
}

/**
 * Rotate the log to `<file>.1` once it exceeds the size cap so it never grows
 * without bound. A single previous generation is kept.
 */
function rotateIfNeeded(logPath: string): void {
  try {
    if (statSync(logPath).size >= MAX_LOG_BYTES) {
      renameSync(logPath, `${logPath}.1`)
    }
  } catch {
    // File does not exist yet (or cannot be stat'd) — nothing to rotate.
  }
}
