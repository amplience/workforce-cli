import {beforeEach, describe, expect, it, vi} from 'vitest'

import type {FileLogger} from '../file-logger.js'
import type {Spinner} from '../progress.js'

import {emitActionLog} from './action-log.js'
import {ImportReporter} from './reporter.js'

vi.mock('../file-logger.js', () => ({
  FileLogger: {open: vi.fn()},
}))

vi.mock('./action-log.js', () => ({
  emitActionLog: vi.fn(),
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

  it('writes a terminal message to stderr only', () => {
    open('dry-run').toTerminal('Skipped flow "A"')

    expect(stderr).toHaveBeenCalledExactlyOnceWith('[dry-run] Skipped flow "A"')
    expect(log.write).not.toHaveBeenCalled()
  })

  it('writes the same prefixed line to both destinations', () => {
    open('dry-run').toTerminalAndLog('Importing 2 brand(s)...')

    expect(stderr).toHaveBeenCalledExactlyOnceWith('[dry-run] Importing 2 brand(s)...')
    expect(log.write).toHaveBeenCalledExactlyOnceWith(['[dry-run] Importing 2 brand(s)...'])
  })

  it('writes log-only messages to the log, prefixed', () => {
    open('dry-run').toLog(['Replaced Secret "a"', 'Replaced Secret "b"'])

    expect(log.write).toHaveBeenCalledExactlyOnceWith([
      '[dry-run] Replaced Secret "a"',
      '[dry-run] Replaced Secret "b"',
    ])
    expect(stderr).not.toHaveBeenCalled()
  })

  it('delegates item outcomes to the action log with its own logger', () => {
    const spinner = {} as Spinner
    open('live').outcome({failed: true, lines: ['Failed to import flow "A": boom'], spinner})

    expect(emitActionLog).toHaveBeenCalledExactlyOnceWith({
      failed: true,
      lines: ['Failed to import flow "A": boom'],
      log,
      spinner,
    })
  })

  it('formats a result line for every action', () => {
    const reporter = open('dry-run')

    expect(reporter.outcomeLines('A', 'flow', {action: 'created'})).to.deep.equal(['[dry-run] Created flow "A"'])
    expect(reporter.outcomeLines('A', 'flow', {action: 'deleted'})).to.deep.equal(['[dry-run] Deleted flow "A"'])
    expect(reporter.outcomeLines('A', 'flow', {action: 'updated'})).to.deep.equal(['[dry-run] Updated flow "A"'])
    expect(reporter.outcomeLines('A', 'flow', {action: 'none'})).to.deep.equal(['[dry-run] Reused existing flow "A"'])
    expect(reporter.outcomeLines('A', 'flow', {action: 'skipped', reason: 'exists'})).to.deep.equal([
      '[dry-run] Skipped flow "A" (exists)',
    ])
    expect(reporter.outcomeLines('A', 'flow', {action: 'skipped'})).to.deep.equal(['[dry-run] Skipped flow "A"'])
    expect(reporter.outcomeLines('A', 'flow', {action: 'failed', error: 'boom'})).to.deep.equal([
      '[dry-run] Failed to import flow "A": boom',
    ])
    expect(reporter.outcomeLines('A', 'flow', {action: 'failed'})).to.deep.equal([
      '[dry-run] Failed to import flow "A": unknown error',
    ])
  })

  it('closes the underlying log', async () => {
    await open('live').close()

    expect(log.close).toHaveBeenCalledOnce()
  })
})
