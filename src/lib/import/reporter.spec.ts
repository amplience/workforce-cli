import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {FileLogger} from '../file-logger.js'
import type {Spinner} from '../progress.js'

import {ImportReporter} from './reporter.js'

vi.mock('../file-logger.js', () => ({
  FileLogger: {open: vi.fn()},
}))

const {FileLogger: FileLoggerMock} = await import('../file-logger.js')
const openMock = vi.mocked(FileLoggerMock.open)

describe('ImportReporter', () => {
  let log: FileLogger
  let stderr: ReturnType<typeof vi.fn<(message: string) => void>>

  const open = (mode: 'dry-run' | 'live') =>
    ImportReporter.open({header: 'import 2 flow(s)', logFile: './import.log', mode, stderr})

  beforeEach(() => {
    vi.clearAllMocks()
    log = {close: vi.fn(), write: vi.fn()} as unknown as FileLogger
    stderr = vi.fn()
    openMock.mockReturnValue(log)
  })

  it('prefixes the log header in a dry run', () => {
    open('dry-run')

    expect(openMock).toHaveBeenCalledExactlyOnceWith('./import.log', '[dry-run] import 2 flow(s)')
  })

  it('leaves the log header unprefixed in a live run', () => {
    open('live')

    expect(openMock).toHaveBeenCalledExactlyOnceWith('./import.log', 'import 2 flow(s)')
  })

  it('formats a message without emitting it', () => {
    expect(open('dry-run').format('Created flow "A"')).to.equal('[dry-run] Created flow "A"')
    expect(open('live').format('Created flow "A"')).to.equal('Created flow "A"')
  })

  it('writes the same prefixed line to both destinations', () => {
    open('dry-run').toTerminalAndLog('Importing 2 brand(s)...')

    expect(stderr).toHaveBeenCalledExactlyOnceWith('[dry-run] Importing 2 brand(s)...')
    expect(log.write).toHaveBeenCalledExactlyOnceWith(['[dry-run] Importing 2 brand(s)...'], 'info')
  })

  it('writes log-only messages to the log, prefixed', () => {
    open('dry-run').toLog(['Replaced Secret "a"', 'Replaced Secret "b"'])

    expect(log.write).toHaveBeenCalledExactlyOnceWith([
      '[dry-run] Replaced Secret "a"',
      '[dry-run] Replaced Secret "b"',
    ])
    expect(stderr).not.toHaveBeenCalled()
  })

  it('writes the log line at the given level', () => {
    open('live').toTerminalAndLog('Failed to import flow "A": boom', 'error')

    expect(stderr).toHaveBeenCalledExactlyOnceWith('Failed to import flow "A": boom')
    expect(log.write).toHaveBeenCalledExactlyOnceWith(['Failed to import flow "A": boom'], 'error')
  })

  describe('result', () => {
    it('shows a failure on the terminal and logs it as an error', () => {
      open('dry-run').result('flow', 'A', {action: 'failed', error: 'boom'})

      expect(stderr).toHaveBeenCalledExactlyOnceWith('[dry-run] Failed to import flow "A": boom')
      expect(log.write).toHaveBeenCalledExactlyOnceWith(['[dry-run] Failed to import flow "A": boom'], 'error')
    })

    it('says so when a failure has no message', () => {
      open('live').result('flow', 'A', {action: 'failed'})

      expect(stderr).toHaveBeenCalledExactlyOnceWith('Failed to import flow "A": unknown error')
    })

    it.each([
      ['skipped for a problem', {action: 'skipped', reason: 'not valid JSON'}, 'Skipped flow "A" (not valid JSON)'],
      ['matched', {action: 'skipped', reason: 'exists', targetId: 'id-1'}, 'Skipped flow "A" (exists)'],
      ['skipped without a reason', {action: 'skipped'}, 'Skipped flow "A"'],
    ] as const)('shows an item that was %s on the terminal and in the log', (_name, outcome, line) => {
      open('live').result('flow', 'A', outcome)

      expect(stderr).toHaveBeenCalledExactlyOnceWith(line)
      expect(log.write).toHaveBeenCalledExactlyOnceWith([line], 'info')
    })

    it.each([
      ['created', {action: 'created'}, 'Created flow "A"'],
      ['deleted', {action: 'deleted'}, 'Deleted flow "A"'],
      ['updated', {action: 'updated'}, 'Updated flow "A"'],
      ['reused', {action: 'none'}, 'Reused existing flow "A"'],
    ] as const)('only logs an item that was %s', (_name, outcome, line) => {
      open('live').result('flow', 'A', outcome)

      expect(stderr).not.toHaveBeenCalled()
      expect(log.write).toHaveBeenCalledExactlyOnceWith([line])
    })
  })

  describe('with a spinner attached', () => {
    const originalIsTTY = process.stderr.isTTY

    afterEach(() => {
      process.stderr.isTTY = originalIsTTY
    })

    it('persists terminal lines above the spinner on a TTY, instead of writing to stderr', () => {
      process.stderr.isTTY = true
      const spinner = {persist: vi.fn()} as unknown as Spinner
      const reporter = open('live')

      reporter.attachSpinner(spinner)
      reporter.result('flow', 'A', {action: 'skipped', reason: 'not valid JSON'})

      expect(spinner.persist).toHaveBeenCalledExactlyOnceWith('Skipped flow "A" (not valid JSON)')
      expect(stderr).not.toHaveBeenCalled()
    })

    it('writes to stderr once detached', () => {
      process.stderr.isTTY = true
      const reporter = open('live')

      reporter.attachSpinner({persist: vi.fn()} as unknown as Spinner)
      reporter.attachSpinner()
      reporter.result('flow', 'A', {action: 'skipped', reason: 'not valid JSON'})

      expect(stderr).toHaveBeenCalledExactlyOnceWith('Skipped flow "A" (not valid JSON)')
    })
  })

  it('closes the underlying log', async () => {
    await open('live').close()

    expect(log.close).toHaveBeenCalledOnce()
  })
})
