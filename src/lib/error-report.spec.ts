import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'

import {formatErrorReport, getErrorLogPath, redactArgv, writeErrorReport} from './error-report.js'
import {ApiError} from './graphql.js'

describe('error-report', () => {
  describe('getErrorLogPath', () => {
    it('points at the logs directory under the workforce config dir', () => {
      expect(getErrorLogPath()).toMatch(/[/\\]\.amplience[/\\]workforce[/\\]logs[/\\]error\.log$/)
    })
  })

  describe('redactArgv', () => {
    it('redacts the value following a --token flag', () => {
      expect(redactArgv(['--name', 'dev', '--token', 'super-secret'])).toEqual([
        '--name',
        'dev',
        '--token',
        '[REDACTED]',
      ])
    })

    it('redacts the value of a --token=value flag', () => {
      expect(redactArgv(['--token=super-secret', '--name', 'dev'])).toEqual(['--token=[REDACTED]', '--name', 'dev'])
    })

    it('redacts the value following the -t short flag', () => {
      expect(redactArgv(['-t', 'super-secret'])).toEqual(['-t', '[REDACTED]'])
    })

    it('leaves non-secret flags untouched', () => {
      expect(redactArgv(['--id', 'abc123', '--json'])).toEqual(['--id', 'abc123', '--json'])
    })
  })

  describe('formatErrorReport', () => {
    it('includes context, redacted argv, and the stack trace', () => {
      const error = new Error('boom')
      error.stack = 'Error: boom\n    at somewhere'

      const report = formatErrorReport({
        argv: ['--token', 'super-secret'],
        commandId: 'flows get',
        error,
        version: '1.2.3',
      })

      expect(report).toContain('Command:      flows get')
      expect(report).toContain('CLI version:  1.2.3')
      expect(report).toContain('--token [REDACTED]')
      expect(report).not.toContain('super-secret')
      expect(report).toContain('Error:        boom')
      expect(report).toContain('at somewhere')
    })

    it('includes ApiError type and status code', () => {
      const report = formatErrorReport({
        error: new ApiError('Failed to fetch flows: 500 Internal Server Error', 'http', 500),
      })

      expect(report).toContain('API error type: http')
      expect(report).toContain('API status:     500')
    })

    it('includes GQL operation name and variables', () => {
      const error = new ApiError('Failed to fetch flows: Missing permission', 'graphql', 403)
      error.query = 'query FetchFlows($hubId: ID!) { flows(hubId: $hubId) { id } }'
      error.variables = {hubId: 'hub-123'}

      const report = formatErrorReport({error})

      expect(report).toContain('GQL operation:  FetchFlows')
      expect(report).toContain('GQL variables:  {"hubId":"hub-123"}')
    })

    it('redacts secret variable values', () => {
      const error = new ApiError('Failed to authenticate', 'graphql', 403)
      error.query = 'mutation Login($token: String!) { login(token: $token) }'
      error.variables = {hubId: 'hub-123', token: 'super-secret'}

      const report = formatErrorReport({error})

      expect(report).not.toContain('super-secret')
      expect(report).toContain('"token":"[REDACTED]"')
      expect(report).toContain('"hubId":"hub-123"')
    })

    it('labels anonymous operations without an operation name', () => {
      const error = new ApiError('Failed to fetch', 'graphql', 403)
      error.query = '{ flows { id } }'
      error.variables = {}

      const report = formatErrorReport({error})

      expect(report).toContain('GQL operation:  (anonymous)')
    })

    it('scrubs Bearer tokens from the message and stack', () => {
      const error = new Error('request failed with Authorization: Bearer abc.def.ghi')
      error.stack = 'Error: Bearer abc.def.ghi\n    at x'

      const report = formatErrorReport({error})

      expect(report).not.toContain('abc.def.ghi')
      expect(report).toContain('Bearer [REDACTED]')
    })
  })

  describe('writeErrorReport', () => {
    let dir: string
    let logPath: string

    beforeEach(() => {
      dir = mkdtempSync(path.join(tmpdir(), 'workforce-error-report-'))
      logPath = path.join(dir, 'logs', 'error.log')
    })

    afterEach(() => {
      rmSync(dir, {force: true, recursive: true})
    })

    it('creates the log file and returns its path', () => {
      const result = writeErrorReport({error: new Error('boom'), logPath})

      expect(result).toBe(logPath)
      expect(readFileSync(logPath, 'utf8')).toContain('Error:        boom')
    })

    it('appends subsequent reports to the same file', () => {
      writeErrorReport({error: new Error('first'), logPath})
      writeErrorReport({error: new Error('second'), logPath})

      const contents = readFileSync(logPath, 'utf8')
      expect(contents).toContain('first')
      expect(contents).toContain('second')
    })

    it('rotates the log to error.log.1 once it exceeds the size cap', () => {
      writeErrorReport({error: new Error('old'), logPath})
      // Grow the file beyond the 1MB cap so the next write rotates it.
      writeFileSync(logPath, 'x'.repeat(1_000_001))

      writeErrorReport({error: new Error('new'), logPath})

      expect(readFileSync(`${logPath}.1`, 'utf8')).toHaveLength(1_000_001)
      expect(readFileSync(logPath, 'utf8')).toContain('new')
    })
  })
})
