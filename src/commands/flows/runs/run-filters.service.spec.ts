import {afterEach, describe, expect, it, vi} from 'vitest'

import {checkbox} from '../../../lib/prompts.js'
import {createStatusFlag, createStatusPrompt, parseStatuses} from './run-filters.service.js'

vi.mock('../../../lib/prompts.js', () => ({
  checkbox: vi.fn(),
}))

type ParseFn = (input: string) => Promise<string>

const parseFlag = createStatusFlag({prompts: false}).parse as unknown as ParseFn

describe('status filter', () => {
  describe('parseStatuses', () => {
    it('returns no statuses when the value is undefined or empty', () => {
      expect(parseStatuses()).to.deep.equal([])
      expect(parseStatuses('')).to.deep.equal([])
    })

    it('splits, trims, upper-cases and de-duplicates', () => {
      expect(parseStatuses('failed, Aborted,FAILED,')).to.deep.equal(['FAILED', 'ABORTED'])
    })

    it('throws for an unknown status', () => {
      expect(() => parseStatuses('FAILED,BOGUS')).toThrow('Invalid status "BOGUS". Expected one or more of: QUEUED')
    })
  })

  describe('createStatusFlag', () => {
    it('describes the prompt only when the command prompts', () => {
      expect(createStatusFlag({prompts: true}).description).to.contain('Prompts when omitted')
      expect(createStatusFlag({prompts: false}).description).to.contain('not filtered by status when omitted')
    })

    it('normalises the value when parsing', async () => {
      expect(await parseFlag('running,paused')).to.equal('RUNNING,PAUSED')
    })

    it('rejects unknown statuses when parsing', async () => {
      await expect(parseFlag('nope')).rejects.toThrow('Invalid status "nope"')
    })
  })

  describe('createStatusPrompt', () => {
    afterEach(() => {
      vi.clearAllMocks()
      Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: undefined})
    })

    it('offers every status and returns the selection as a comma-separated list', async () => {
      Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: true})
      vi.mocked(checkbox).mockResolvedValueOnce(['FAILED', 'EXPIRED'] as never)

      expect(await createStatusPrompt(false)()).to.equal('FAILED,EXPIRED')

      const config = vi.mocked(checkbox).mock.calls[0][0] as unknown as {choices: Array<{value: string}>}
      expect(config.choices.map((c) => c.value)).to.deep.equal([
        'QUEUED',
        'RUNNING',
        'PAUSED',
        'COMPLETE',
        'ABORTED',
        'EXPIRED',
        'FAILED',
      ])
    })

    it('returns undefined without prompting when stderr is not a terminal', async () => {
      expect(await createStatusPrompt(false)()).toBeUndefined()
      expect(checkbox).not.toHaveBeenCalled()
    })

    it('returns undefined without prompting when suppressed', async () => {
      Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: true})

      expect(await createStatusPrompt(true)()).toBeUndefined()
      expect(checkbox).not.toHaveBeenCalled()
    })
  })
})
