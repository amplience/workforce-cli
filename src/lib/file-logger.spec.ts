import {mkdtemp, readFile, rm} from 'node:fs/promises'
import {homedir, tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'

import {FileLogger, getDefaultLogFilePath} from './file-logger.js'

describe('FileLogger', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'file-logger-'))
  })

  afterEach(async () => {
    await rm(dir, {force: true, recursive: true})
  })

  describe('getDefaultLogFilePath', () => {
    it('builds a log path in the home directory from a profile name and spaced command id', () => {
      expect(getDefaultLogFilePath('dev', 'extensions instances import')).toBe(
        path.join(homedir(), '.amplience', 'workforce', 'logs', 'dev', 'extensions-instances-import.log'),
      )
    })

    it('builds a log path from a colon-separated command id', () => {
      expect(getDefaultLogFilePath('dev', 'hubs:clean')).toBe(
        path.join(homedir(), '.amplience', 'workforce', 'logs', 'dev', 'hubs-clean.log'),
      )
    })
  })

  it('returns undefined when no log file is given', () => {
    expect(FileLogger.open(undefined, 'header')).toBeUndefined()
  })

  it('writes a header and timestamped, levelled lines', async () => {
    const file = path.join(dir, 'out.log')
    const log = FileLogger.open(file, 'import 2 items')
    if (log === undefined) {
      throw new Error('expected a log')
    }

    log.write(['Created extension "A" (ext-1)'], 'info')
    log.write(['Failed to import instance "B": boom'], 'error')
    await log.close()

    const lines = (await readFile(file, 'utf8')).trim().split('\n')
    expect(lines[0]).toMatch(/^# .+ — import 2 items$/)
    expect(lines[1]).toMatch(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z \[INFO] {2}Created extension "A" \(ext-1\)$/)
    expect(lines[2]).toMatch(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z \[ERROR] Failed to import instance "B": boom$/)
  })

  it('appends across successive opens of the same file', async () => {
    const file = path.join(dir, 'append.log')

    const first = FileLogger.open(file, 'run 1')
    if (first === undefined) {
      throw new Error('expected a log')
    }

    first.write(['line one'])
    await first.close()

    const second = FileLogger.open(file, 'run 2')
    if (second === undefined) {
      throw new Error('expected a log')
    }

    second.write(['line two'])
    await second.close()

    const contents = await readFile(file, 'utf8')
    expect(contents).toContain('run 1')
    expect(contents).toContain('run 2')
    expect(contents).toContain('line one')
    expect(contents).toContain('line two')
  })
})
