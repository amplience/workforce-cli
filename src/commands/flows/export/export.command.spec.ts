import {captureOutput} from '@oclif/test'
import {readdir, readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Flow} from '../../../types/flows.js'

import FlowsExport from './export.command.js'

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

type Page = {
  endCursor?: null | string
  flows: Flow[]
  hasNextPage?: boolean
}

function mockPages(pages: Page[]): void {
  const fetchMock = vi.fn()
  for (const page of pages) {
    fetchMock.mockResolvedValueOnce({
      json: async () => ({
        data: {
          node: {
            contentFlows: {
              edges: page.flows.map((flow) => ({node: flow})),
              pageInfo: {
                endCursor: page.endCursor ?? null,
                hasNextPage: page.hasNextPage ?? false,
                hasPreviousPage: false,
                startCursor: null,
              },
            },
          },
        },
      }),
      ok: true,
      status: 200,
      statusText: 'OK',
    })
  }

  vi.stubGlobal('fetch', fetchMock)
}

function makeFlow(id: string): Flow {
  return {
    createdDate: '2026-01-01T00:00:00.000Z',
    description: `Description ${id}`,
    flow: 'approval',
    id,
    label: `Flow ${id}`,
    lastRunDate: '2026-01-03T00:00:00.000Z',
    status: 'ACTIVE',
    updatedDate: '2026-01-02T00:00:00.000Z',
  }
}

function jsonResponse(body: unknown) {
  return {json: async () => body, ok: true, status: 200, statusText: 'OK'}
}

function mockSingleFlow(flow: Flow | null): void {
  const fetchMock = vi.fn(async () => jsonResponse({data: {node: flow}}))
  vi.stubGlobal('fetch', fetchMock)
}

function enoent(): NodeJS.ErrnoException {
  const error = new Error('ENOENT') as NodeJS.ErrnoException
  error.code = 'ENOENT'
  return error
}

/**
 * Stub `fetch` so the flows query returns `flows` and the brand-voices query
 * returns `brands`, letting the command resolve a brand dependency end to end.
 */
function mockFlowsAndBrands(flows: Flow[], brands: Array<{id: string; label: string}>): void {
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query} = JSON.parse(init.body) as {query: string}

    if (query.includes('ListContentFlows')) {
      return jsonResponse({
        data: {
          node: {
            contentFlows: {
              edges: flows.map((flow) => ({node: flow})),
              pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
            },
          },
        },
      })
    }

    if (query.includes('ListContentGenerationBrandVoices')) {
      return jsonResponse({
        data: {node: {contentGenerationBrandVoices: {edges: brands.map((brand) => ({node: brand}))}}},
      })
    }

    return jsonResponse({data: {}})
  })

  vi.stubGlobal('fetch', fetchMock)
}

describe('flows export', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    readFileMock.mockImplementation(async () => {
      if (storedProfiles === undefined) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return storedProfiles
    })

    writeFileMock.mockImplementation(async (_path, data) => {
      storedProfiles = data as string
    })
  })

  afterEach(() => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => FlowsExport.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when no hub is assigned to the default profile', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})

    const {error} = await captureOutput(async () => FlowsExport.run([]))
    expect(error?.message).to.contain('No hub is assigned')
  })

  it('paginates through all flows', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockPages([{endCursor: 'cursor-1', flows: [makeFlow('flow-1')], hasNextPage: true}, {flows: [makeFlow('flow-2')]}])

    const {result} = await captureOutput<Flow[]>(async () => FlowsExport.run([]))

    expect(result?.map((flow) => flow.id)).to.deep.equal(['flow-1', 'flow-2'])

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [, secondInit] = fetchMock.mock.calls[1] as [string, {body: string}]
    const {variables} = JSON.parse(secondInit.body) as {variables: Record<string, unknown>}
    expect(variables).to.include({after: 'cursor-1'})
  })

  it('outputs newline-delimited JSON by default', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockPages([{flows: [makeFlow('flow-1'), makeFlow('flow-2')]}])

    const {stdout} = await captureOutput(async () => FlowsExport.run([]))

    const lines = stdout.trimEnd().split('\n')
    expect(lines).to.have.length(2)
    expect((JSON.parse(lines[0]) as Flow).id).to.equal('flow-1')
    expect((JSON.parse(lines[1]) as Flow).id).to.equal('flow-2')
  })

  it('outputs a JSON array with --format json', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockPages([{flows: [makeFlow('flow-1'), makeFlow('flow-2')]}])

    const {stdout} = await captureOutput(async () => FlowsExport.run(['--format', 'json']))

    const parsed = JSON.parse(stdout) as Flow[]
    expect(parsed.map((flow) => flow.id)).to.deep.equal(['flow-1', 'flow-2'])
  })

  it('exports a single flow by id with --flow-id', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockSingleFlow(makeFlow('flow-1'))

    const {stdout} = await captureOutput(async () => FlowsExport.run(['--flow-id', 'flow-1']))

    expect((JSON.parse(stdout.trimEnd()) as Flow).id).to.equal('flow-1')

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('errors when no flow is found for --flow-id', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockSingleFlow(null)

    const {error} = await captureOutput(async () => FlowsExport.run(['--flow-id', 'missing-flow']))

    expect(error?.message).to.contain('No flow found with id "missing-flow"')
  })

  it('errors when --with-dependencies is set without --dependencies-outdir non-interactively', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const original = process.stderr.isTTY
    Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: false})

    try {
      const {error} = await captureOutput(async () => FlowsExport.run(['--with-dependencies']))
      expect(error?.message).to.contain('--dependencies-outdir flag is required')
    } finally {
      Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: original})
    }
  })

  it('errors when the dependencies output directory is not empty', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    readdirMock.mockResolvedValue(['existing.json'] as unknown as Awaited<ReturnType<typeof readdir>>)

    const {error} = await captureOutput(async () =>
      FlowsExport.run(['--with-dependencies', '--dependencies-outdir', './deps']),
    )

    expect(error?.message).to.contain('is not empty')
  })

  it('writes dependency files for referenced entities with --with-dependencies', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    readdirMock.mockRejectedValue(enoent())

    const brandId = Buffer.from('ContentGenerationBrandVoice:b1').toString('base64')
    const flow: Flow = {...makeFlow('flow-1'), flow: JSON.stringify({edges: [{inputs: {'amp:brandVoice': brandId}}]})}
    mockFlowsAndBrands([flow], [{id: brandId, label: 'Brand 1'}])

    const {stdout} = await captureOutput(async () =>
      FlowsExport.run(['--with-dependencies', '--dependencies-outdir', './deps']),
    )

    expect((JSON.parse(stdout.trimEnd().split('\n')[0]) as Flow).id).to.equal('flow-1')

    const brandWrite = writeFileMock.mock.calls.find(([path]) => String(path).endsWith('brands.jsonl'))
    expect(brandWrite).toBeDefined()
    expect(String(brandWrite?.[1])).to.contain(brandId)
  })

  it('warns and continues when a referenced dependency cannot be found', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    readdirMock.mockRejectedValue(enoent())

    const brandId = Buffer.from('ContentGenerationBrandVoice:missing').toString('base64')
    const flow: Flow = {...makeFlow('flow-1'), flow: JSON.stringify({edges: [{inputs: {'amp:brandVoice': brandId}}]})}
    // The brand is not returned by the hub, so it cannot be resolved.
    mockFlowsAndBrands([flow], [])

    const {error, stderr, stdout} = await captureOutput(async () =>
      FlowsExport.run(['--with-dependencies', '--dependencies-outdir', './deps']),
    )

    expect(error).toBeUndefined()
    expect((JSON.parse(stdout.trimEnd().split('\n')[0]) as Flow).id).to.equal('flow-1')
    expect(stderr).to.contain('Skipped brand dependency')
    expect(writeFileMock.mock.calls.some(([path]) => String(path).endsWith('brands.jsonl'))).toBe(false)
  })

  it('returns exported flows as JSON with --json', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockPages([{flows: [makeFlow('flow-1'), makeFlow('flow-2')]}])

    const {result} = await captureOutput<Flow[]>(async () => FlowsExport.run(['--json']))

    expect(result).toHaveLength(2)
    expect(result?.[0].id).to.equal('flow-1')
    expect(result?.[1].id).to.equal('flow-2')
  })

  it('returns a single flow as JSON with --json and --flow-id', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockSingleFlow(makeFlow('flow-1'))

    const {result} = await captureOutput<Flow[]>(async () => FlowsExport.run(['--flow-id', 'flow-1', '--json']))

    expect(result).toHaveLength(1)
    expect(result?.[0].id).to.equal('flow-1')
    expect(result?.[0].label).to.equal('Flow flow-1')
  })

  it('returns exported flows with dependencies as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    readdirMock.mockRejectedValue(enoent())

    const brandId = Buffer.from('ContentGenerationBrandVoice:b1').toString('base64')
    const flow: Flow = {...makeFlow('flow-1'), flow: JSON.stringify({edges: [{inputs: {'amp:brandVoice': brandId}}]})}
    mockFlowsAndBrands([flow], [{id: brandId, label: 'Brand 1'}])

    const {result} = await captureOutput<Flow[]>(async () =>
      FlowsExport.run(['--with-dependencies', '--dependencies-outdir', './deps', '--json']),
    )

    expect(result).toHaveLength(1)
    expect(result?.[0].id).to.equal('flow-1')
  })
})
