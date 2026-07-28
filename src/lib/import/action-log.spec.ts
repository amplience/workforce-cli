import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {FileLogger} from '../file-logger.js'
import type {Spinner} from '../progress.js'

import {emitActionLog} from './action-log.js'

describe('emitActionLog', () => {
  let originalIsTTY: boolean | undefined
  let stderrWrite: ReturnType<typeof vi.spyOn>

  const makeLog = () => ({write: vi.fn()}) as unknown as FileLogger
  const makeSpinner = () => ({persist: vi.fn()}) as unknown as Spinner

  beforeEach(() => {
    originalIsTTY = process.stderr.isTTY
    stderrWrite = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
  })

  afterEach(() => {
    process.stderr.isTTY = originalIsTTY as boolean
    vi.restoreAllMocks()
  })

  it('writes every line at info level for a successful item', () => {
    const log = makeLog()

    emitActionLog({dryRun: false, failed: false, lines: ['Created "A"', 'done'], log, spinner: makeSpinner()})

    expect(log.write).toHaveBeenCalledExactlyOnceWith(['Created "A"', 'done'])
  })

  it('writes the final line of a failed item at error level and the rest at info', () => {
    const log = makeLog()

    emitActionLog({
      dryRun: false,
      failed: true,
      lines: ['Created extension "A"', 'Failed to import "A": boom'],
      log,
      spinner: makeSpinner(),
    })

    expect(log.write).toHaveBeenCalledWith(['Created extension "A"'])
    expect(log.write).toHaveBeenCalledWith(['Failed to import "A": boom'], 'error')
  })

  it('writes a single failed line at error level with no info write', () => {
    const log = makeLog()

    emitActionLog({dryRun: false, failed: true, lines: ['Failed to import "A": boom'], log, spinner: makeSpinner()})

    expect(log.write).toHaveBeenCalledExactlyOnceWith(['Failed to import "A": boom'], 'error')
  })

  it('on a TTY, persists only failures to the spinner and does not write to stderr', () => {
    process.stderr.isTTY = true
    const spinner = makeSpinner()

    emitActionLog({
      dryRun: false,
      failed: true,
      lines: ['Created "A"', 'Failed to import "A": boom'],
      log: undefined,
      spinner,
    })

    expect(spinner.persist).toHaveBeenCalledExactlyOnceWith('Failed to import "A": boom')
    expect(stderrWrite).not.toHaveBeenCalled()
  })

  it('on a TTY, does not surface successes', () => {
    process.stderr.isTTY = true
    const spinner = makeSpinner()

    emitActionLog({dryRun: false, failed: false, lines: ['Created "A"'], log: undefined, spinner})

    expect(spinner.persist).not.toHaveBeenCalled()
    expect(stderrWrite).not.toHaveBeenCalled()
  })

  it('on a non-TTY, writes every line to stderr', () => {
    process.stderr.isTTY = false

    emitActionLog({
      dryRun: false,
      failed: false,
      lines: ['Created "A"', 'done'],
      log: undefined,
      spinner: makeSpinner(),
    })

    expect(stderrWrite).toHaveBeenCalledWith('Created "A"\n')
    expect(stderrWrite).toHaveBeenCalledWith('done\n')
  })

  it('prefixes every line with the dry-run marker before file/TTY routing', () => {
    process.stderr.isTTY = false
    const log = makeLog()

    emitActionLog({dryRun: true, failed: false, lines: ['Created "A"'], log, spinner: makeSpinner()})

    expect(log.write).toHaveBeenCalledExactlyOnceWith(['[dry run] Created "A"'])
    expect(stderrWrite).toHaveBeenCalledWith('[dry run] Created "A"\n')
  })
})
