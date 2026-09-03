import {captureOutput} from '@oclif/test'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {ApiError} from '../lib/api-error.js'
import {writeErrorReport} from '../lib/error-report.js'
import {BaseCommand} from './base-command.js'

vi.mock('../lib/error-report.js', () => ({
  writeErrorReport: vi.fn(),
}))

const writeErrorReportMock = vi.mocked(writeErrorReport)

// Error thrown from run() — configured per test.
let errorToThrow: Error | undefined

class ThrowingCommand extends BaseCommand {
  async run(): Promise<void> {
    if (errorToThrow !== undefined) throw errorToThrow
  }
}

class ExplicitErrorCommand extends BaseCommand {
  async run(): Promise<void> {
    this.error('Something the user should fix')
  }
}

class AbortingCommand extends BaseCommand {
  async run(): Promise<void> {
    this.abort()
  }
}

describe('BaseCommand error handling', () => {
  beforeEach(() => {
    errorToThrow = undefined
    writeErrorReportMock.mockReset()
    writeErrorReportMock.mockReturnValue('/tmp/logs/error.log')
    vi.stubEnv('DEBUG', '')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('renders a friendly message and writes a report for a known API error', async () => {
    errorToThrow = new ApiError('Failed to reach the Amplience API: ECONNREFUSED', 'network')

    const {error} = await captureOutput(async () => ThrowingCommand.run([]))

    expect(error?.message).toContain('Could not reach the Amplience API')
    expect(error?.message).toContain('/tmp/logs/error.log')
    expect(writeErrorReportMock).toHaveBeenCalledOnce()
  })

  it('passes through deliberate this.error() calls while still writing a report', async () => {
    const {error} = await captureOutput(async () => ExplicitErrorCommand.run([]))

    expect(error?.message).toBe('Something the user should fix')
    expect(writeErrorReportMock).toHaveBeenCalledOnce()
  })

  it('does not write a report for a deliberate abort()', async () => {
    const {stderr} = await captureOutput(async () => AbortingCommand.run([]))

    expect(stderr).toContain('Aborted')
    expect(writeErrorReportMock).not.toHaveBeenCalled()
  })

  it('writes a report and points the user at it for an unexpected error', async () => {
    errorToThrow = new Error('kaboom')

    const {error} = await captureOutput(async () => ThrowingCommand.run([]))

    expect(writeErrorReportMock).toHaveBeenCalledOnce()
    expect(error?.message).toContain('An unexpected error occurred: kaboom')
    expect(error?.message).toContain('/tmp/logs/error.log')
    expect(error?.message).toContain('github.com/amplience/workforce-cli/issues')
  })

  it('hints at --verbose when not run verbosely', async () => {
    errorToThrow = new Error('kaboom')

    const {error, stderr} = await captureOutput(async () => ThrowingCommand.run([]))

    expect(error?.message).toContain('Re-run with --verbose')
    expect(stderr).not.toContain('kaboom')
  })

  it('prints the stack trace to stderr when --verbose is passed', async () => {
    errorToThrow = new Error('kaboom')

    const {error, stderr} = await captureOutput(async () => ThrowingCommand.run(['--verbose']))

    expect(stderr).toContain('kaboom')
    expect(error?.message).not.toContain('Re-run with --verbose')
  })

  it('prints the stack trace to stderr when DEBUG is set', async () => {
    errorToThrow = new Error('kaboom')
    vi.stubEnv('DEBUG', '1')

    const {stderr} = await captureOutput(async () => ThrowingCommand.run([]))

    expect(stderr).toContain('kaboom')
  })

  it('still fails gracefully when the report cannot be written', async () => {
    errorToThrow = new Error('kaboom')
    // eslint-disable-next-line unicorn/no-useless-undefined
    writeErrorReportMock.mockReturnValue(undefined)

    const {error} = await captureOutput(async () => ThrowingCommand.run([]))

    expect(error?.message).toContain('An unexpected error occurred: kaboom')
    expect(error?.message).toContain('github.com/amplience/workforce-cli/issues')
  })
})
