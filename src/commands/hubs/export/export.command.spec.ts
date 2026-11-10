import {captureOutput} from '@oclif/test'
import {readdir, readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {HubExportSummary} from './export.command.js'

import HubsExport from './export.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readdir: vi.fn(),
    readFile: vi.fn(),
    writeFile: vi.fn(),
  }
})

const readdirMock = vi.mocked(readdir)
const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)

/** Mock fetch so only the flows list returns data; every other query is empty. */
function mockHubWithOneFlow(flow = '{}'): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: {body: string}) => {
      const {query} = JSON.parse(init.body) as {query: string}

      const data = query.includes('contentFlows')
        ? {node: {contentFlows: {edges: [{node: {flow, id: 'flow-1', label: 'Flow', status: 'ENABLED'}}]}}}
        : {}

      return {json: async () => ({data}), ok: true, status: 200, statusText: 'OK'}
    }),
  )
}

/** Mock fetch so every hub list is empty. */
function mockEmptyHub(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({json: async () => ({data: {}}), ok: true, status: 200, statusText: 'OK'})),
  )
}

describe('hubs export', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: false})
    readdirMock.mockRejectedValue(Object.assign(new Error('ENOENT'), {code: 'ENOENT'}))

    readFileMock.mockImplementation(async () => {
      if (storedProfiles === undefined) {
        throw Object.assign(new Error('ENOENT'), {code: 'ENOENT'})
      }

      return storedProfiles
    })

    writeFileMock.mockResolvedValue()
  })

  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  const withProfile = (): void => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
  }

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => HubsExport.run(['--output', './out']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when --output is missing and the terminal is non-interactive', async () => {
    withProfile()
    mockEmptyHub()

    const {error} = await captureOutput(async () => HubsExport.run([]))
    expect(error?.message).to.contain('The --output flag is required')
  })

  it('writes one file per non-empty entity type and returns a summary', async () => {
    withProfile()
    mockHubWithOneFlow()

    const {result} = await captureOutput<HubExportSummary>(async () => HubsExport.run(['--output', './out', '--json']))

    const flowWrite = writeFileMock.mock.calls.find(([path]) => String(path).endsWith('flows.jsonl'))
    expect(flowWrite, 'a flows.jsonl file should be written').to.not.equal(undefined)
    expect(String(flowWrite?.[1])).to.contain('flow-1')

    expect(result?.total).to.equal(1)
    expect(result?.outdir).to.equal('./out')
    expect(result?.files.map((file) => file.kind)).to.deep.equal(['flow'])
  })

  it('prunes unused virtualActions from exported flows', async () => {
    withProfile()
    mockHubWithOneFlow(
      JSON.stringify({
        actions: [{action: 'webhook-trigger', config: {'amp:webhookId': 'used-webhook'}}],
        virtualActions: [
          {
            baseAction: 'webhook-trigger-base',
            data: {webhookListeners: [{webhookId: 'used-webhook'}, {webhookId: 'unused-webhook'}]},
            name: 'webhook-trigger',
          },
        ],
      }),
    )

    await captureOutput(async () => HubsExport.run(['--output', './out']))

    const flowWrite = writeFileMock.mock.calls.find(([path]) => String(path).endsWith('flows.jsonl'))
    expect(String(flowWrite?.[1])).to.contain('used-webhook')
    expect(String(flowWrite?.[1])).to.not.contain('unused-webhook')
  })

  it('reports the entity and file counts to stderr', async () => {
    withProfile()
    mockHubWithOneFlow()

    const {stderr} = await captureOutput(async () => HubsExport.run(['--output', './out']))
    expect(stderr).to.contain('Wrote 1 entity across 1 file to ./out')
  })

  it('errors when the output directory already has contents', async () => {
    withProfile()
    mockEmptyHub()
    readdirMock.mockResolvedValue(['existing.txt'] as never)

    const {error} = await captureOutput(async () => HubsExport.run(['--output', './out']))
    expect(error?.message).to.contain('is not empty')
  })
})
