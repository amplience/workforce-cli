import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {GenericImportSummary} from '../../../types/import.js'

import {confirm, select} from '../../../lib/prompts.js'
import WebhooksImport from './import.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readFile: vi.fn(),
    stat: vi.fn(),
    writeFile: vi.fn(),
  }
})

vi.mock('../../../lib/prompts.js', () => ({
  confirm: vi.fn(),
  input: vi.fn(),
  select: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)
const writeFileMock = vi.mocked(writeFile)
const confirmMock = vi.mocked(confirm)
const selectMock = vi.mocked(select)
const originalRun = WebhooksImport.run.bind(WebhooksImport)

async function runWithLogFile(argv: string[]): Promise<GenericImportSummary> {
  const result = await originalRun([...argv, '--log-file', '/tmp/workforce-cli-webhooks-import.log'])
  return result
}

const existingLabel = 'Existing webhook'
const existingWebhookId = 'wh-existing'

type FetchCall = [string, {body: string}]

type WebhookNode = {
  cmsHub: {id: string}
  createdDate: string
  id: string
  label: string
  organization: {id: string}
  schema: string
  security: Record<string, unknown>
  updatedDate: string
  url: string
}

function makeRawWebhook(id: string, label: string, security: Record<string, unknown>): WebhookNode {
  return {
    cmsHub: {id: 'hub-123'},
    createdDate: '2026-01-01T00:00:00.000Z',
    id,
    label,
    organization: {id: 'org-1'},
    schema: '{"type":"object"}',
    security,
    updatedDate: '2026-01-02T00:00:00.000Z',
    url: 'https://hooks.example.com/wh',
  }
}

const noneSecurity = {__typename: 'WebhookListenerSecurityNone'}

const defaultExistingWebhooks: WebhookNode[] = [makeRawWebhook(existingWebhookId, existingLabel, noneSecurity)]

function mockFetch(existingWebhooks: WebhookNode[] = defaultExistingWebhooks): void {
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query} = JSON.parse(init.body) as {query: string}

    if (query.includes('ListWebhookListeners')) {
      return {
        json: async () => ({
          data: {
            node: {
              webhookListeners: {
                edges: existingWebhooks.map((node) => ({node})),
                pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
              },
            },
          },
        }),
        ok: true,
        status: 200,
        statusText: 'OK',
      }
    }

    if (query.includes('UpdateWebhookListener')) {
      return {
        json: async () => ({
          data: {updateWebhookListener: makeRawWebhook(existingWebhookId, existingLabel, noneSecurity)},
        }),
        ok: true,
        status: 200,
        statusText: 'OK',
      }
    }

    return {
      json: async () => ({data: {createWebhookListener: makeRawWebhook('wh-new', 'New webhook', noneSecurity)}}),
      ok: true,
      status: 200,
      statusText: 'OK',
    }
  })
  vi.stubGlobal('fetch', fetchMock)
}

const importFile = [
  JSON.stringify({label: 'New webhook', schema: '{"type":"object"}', security: {type: 'none'}}),
  JSON.stringify({label: existingLabel, schema: '{"type":"object"}', security: {type: 'none'}}),
].join('\n')

describe('webhooks import', () => {
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(WebhooksImport, 'run').mockImplementation(runWithLogFile as typeof WebhooksImport.run)
    confirmMock.mockResolvedValue(true)

    statMock.mockImplementation(async () => ({isFile: () => true}) as Awaited<ReturnType<typeof stat>>)

    vi.stubEnv('COLUMNS', '200')

    readFileMock.mockImplementation(async (filePath) => {
      if (!String(filePath).endsWith('credentials.json')) {
        return importFile
      }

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
    vi.unstubAllEnvs()
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => WebhooksImport.run(['--file', './export.jsonl', '--force']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('creates new webhooks and updates existing ones matched by label', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch()

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      WebhooksImport.run(['--file', './export.jsonl', '--force']),
    )

    expect(result?.counts.created).to.equal(1)
    expect(result?.counts.updated).to.equal(1)
    expect(result?.counts.skipped).to.equal(0)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const bodies = (fetchMock.mock.calls as FetchCall[]).map(([, init]) => init.body)
    expect(bodies.some((body) => body.includes('UpdateWebhookListener'))).toBe(true)
    expect(bodies.some((body) => body.includes('CreateWebhookListener'))).toBe(true)
  })

  it('updates existing webhooks matched by label', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch()

    await captureOutput(async () => WebhooksImport.run(['--file', './export.jsonl', '--force']))

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const calls = fetchMock.mock.calls as FetchCall[]
    const updateCall = calls.find(([, init]) => init.body.includes('UpdateWebhookListener'))

    expect(updateCall).toBeDefined()
    const {variables} = JSON.parse(updateCall![1].body) as {variables: {id: string; label: string}}
    // Matched by label, so the existing webhook's id is used for the update.
    expect(variables.id).to.equal(existingWebhookId)
    expect(variables.label).to.equal(existingLabel)
  })

  it('makes no mutations in dry-run mode', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch()

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      WebhooksImport.run(['--file', './export.jsonl', '--dry-run']),
    )
    expect(result?.dryRun).to.equal(true)
    expect(result?.counts.created).to.equal(1)
    expect(result?.counts.updated).to.equal(1)
    expect(confirmMock).not.toHaveBeenCalled()

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const bodies = (fetchMock.mock.calls as FetchCall[]).map(([, init]) => init.body)
    expect(bodies.some((body) => body.includes('CreateWebhookListener'))).toBe(false)
    expect(bodies.some((body) => body.includes('UpdateWebhookListener'))).toBe(false)
  })

  it('ignores all webhooks sharing a label when it appears more than once in the import file', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch([])

    const duplicateFile = [
      JSON.stringify({id: 'wh-a', label: 'Duplicate webhook', schema: '{"type":"object"}', security: {type: 'none'}}),
      JSON.stringify({id: 'wh-b', label: 'Duplicate webhook', schema: '{"type":"object"}', security: {type: 'none'}}),
    ].join('\n')

    readFileMock.mockImplementation(async (filePath) => {
      if (!String(filePath).endsWith('credentials.json')) {
        return duplicateFile
      }

      return storedProfiles as string
    })

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      WebhooksImport.run(['--file', './export.jsonl', '--dry-run']),
    )

    expect(result?.dryRun).to.equal(true)
    expect(result?.counts.created).to.equal(0)
    expect(result?.counts.updated).to.equal(0)
    expect(result?.counts.skipped).to.equal(2)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const bodies = (fetchMock.mock.calls as FetchCall[]).map(([, init]) => init.body)
    expect(bodies.some((body) => body.includes('CreateWebhookListener'))).toBe(false)
    expect(bodies.some((body) => body.includes('UpdateWebhookListener'))).toBe(false)
  })

  it('ignores a webhook whose label appears more than once in the live data', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch([
      makeRawWebhook('wh-1', 'Duplicate webhook', noneSecurity),
      makeRawWebhook('wh-2', 'Duplicate webhook', noneSecurity),
    ])

    readFileMock.mockImplementation(async (filePath) => {
      if (!String(filePath).endsWith('credentials.json')) {
        return JSON.stringify({label: 'Duplicate webhook', schema: '{"type":"object"}', security: {type: 'none'}})
      }

      return storedProfiles as string
    })

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      WebhooksImport.run(['--file', './export.jsonl', '--force']),
    )

    expect(result?.counts.created).to.equal(0)
    expect(result?.counts.updated).to.equal(0)
    expect(result?.counts.skipped).to.equal(1)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const bodies = (fetchMock.mock.calls as FetchCall[]).map(([, init]) => init.body)
    expect(bodies.some((body) => body.includes('CreateWebhookListener'))).toBe(false)
    expect(bodies.some((body) => body.includes('UpdateWebhookListener'))).toBe(false)
  })

  it('warns when a placeholder is left unresolved without --secrets-file', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch([])

    readFileMock.mockImplementation(async (filePath) => {
      if (!String(filePath).endsWith('credentials.json')) {
        return JSON.stringify({
          label: 'New secured webhook',
          schema: '{"type":"object"}',
          security: {
            algorithm: 'SHA256',
            encoding: 'HEX',
            header: 'X-Signature',
            secret: '{{WORKFORCE_CLI:WEBHOOKS:New secured webhook:SECRET}}',
            type: 'hmac',
          },
        })
      }

      return storedProfiles as string
    })

    const {stderr} = await captureOutput(async () => WebhooksImport.run(['--file', './export.jsonl', '--dry-run']))

    expect(stderr).to.contain('[dry-run] Secret {{WORKFORCE_CLI:WEBHOOKS:New secured')
    expect(stderr).to.contain('was not replaced by --secrets-file')
  })

  it('replaces a secret placeholder using --secrets-file before importing', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch([])

    readFileMock.mockImplementation(async (filePath) => {
      const p = String(filePath)
      if (p.endsWith('credentials.json')) {
        return storedProfiles as string
      }

      if (p.endsWith('secrets.json')) {
        return JSON.stringify({
          secrets: [{from: '{{WORKFORCE_CLI:WEBHOOKS:New secured webhook:SECRET}}', to: 'real-secret'}],
        })
      }

      return JSON.stringify({
        label: 'New secured webhook',
        schema: '{"type":"object"}',
        security: {
          algorithm: 'SHA256',
          encoding: 'HEX',
          header: 'X-Signature',
          secret: '{{WORKFORCE_CLI:WEBHOOKS:New secured webhook:SECRET}}',
          type: 'hmac',
        },
      })
    })

    const {result, stderr} = await captureOutput<GenericImportSummary>(async () =>
      WebhooksImport.run(['--file', './export.jsonl', '--secrets-file', './secrets.json', '--force']),
    )

    expect(result?.counts.created).to.equal(1)
    expect(result?.counts.skipped).to.equal(0)
    expect(stderr).not.to.contain('was not replaced by --secrets-file')

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const calls = fetchMock.mock.calls as FetchCall[]
    const createCall = calls.find(([, init]) => init.body.includes('CreateWebhookListener'))
    expect(createCall![1].body).to.contain('real-secret')
  })

  it('errors when the file contains no webhooks', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch()
    readFileMock.mockImplementation(async (filePath) => {
      if (!String(filePath).endsWith('credentials.json')) {
        return '[]'
      }

      return storedProfiles as string
    })

    const {error} = await captureOutput(async () => WebhooksImport.run(['--file', './export.json', '--force']))
    expect(error?.message).to.contain('No webhooks found')
  })

  it('refuses to create a webhook with an HMAC secret export placeholder', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch([])

    readFileMock.mockImplementation(async (filePath) => {
      if (!String(filePath).endsWith('credentials.json')) {
        return JSON.stringify({
          label: 'New secured webhook',
          schema: '{"type":"object"}',
          security: {
            algorithm: 'SHA256',
            encoding: 'HEX',
            header: 'X-Signature',
            secret: '{{WORKFORCE_CLI:WEBHOOKS:New secured webhook:SECRET}}',
            type: 'hmac',
          },
        })
      }

      return storedProfiles as string
    })

    const {result, stderr, stdout} = await captureOutput<GenericImportSummary>(async () =>
      WebhooksImport.run(['--file', './export.jsonl', '--dry-run']),
    )

    expect(result?.dryRun).to.equal(true)
    expect(result?.counts.created).to.equal(0)
    expect(result?.counts.skipped).to.equal(1)
    expect(stderr).to.contain(
      '[dry-run] Skipped webhook "New secured webhook" (Missing or placeholder HMAC secret in the import data)',
    )
    expect(stdout).to.contain('Import summary (dry run)')
    expect(stdout).to.match(/│ webhooks\s+│ 0 created, 0 updated, 1 skipped, 0 failed\s+│/)
    expect(stdout).to.contain('[dry-run] Entities skipped with problems:')
    expect(stdout).to.match(/│ webhook\s+│[^\n]*\n\s*│ New secured webhook\s+│ [^\n]+│/)
    const skippedOutcome = result?.outcomes.find((outcome) => outcome.action === 'skipped')
    expect(skippedOutcome?.reason).to.contain('Missing or placeholder HMAC secret in the import data')

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const bodies = (fetchMock.mock.calls as FetchCall[]).map(([, init]) => init.body)
    expect(bodies.some((body) => body.includes('CreateWebhookListener'))).toBe(false)
  })

  it('asks before importing when a webhook will be skipped, and imports nothing when cancelled', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockFetch([])
    selectMock.mockResolvedValueOnce('display').mockResolvedValueOnce('cancel')

    readFileMock.mockImplementation(async (filePath) => {
      if (!String(filePath).endsWith('credentials.json')) {
        return JSON.stringify({
          label: 'New secured webhook',
          schema: '{"type":"object"}',
          security: {
            algorithm: 'SHA256',
            encoding: 'HEX',
            header: 'X-Signature',
            secret: '{{WORKFORCE_CLI:WEBHOOKS:New secured webhook:SECRET}}',
            type: 'hmac',
          },
        })
      }

      return storedProfiles as string
    })

    const {error, stdout} = await captureOutput(async () => WebhooksImport.run(['--file', './export.jsonl']))

    expect(selectMock.mock.calls[0]?.[0].message).to.equal('1 entity will be skipped because of problems:')
    expect(stdout).to.contain('Entities that will be skipped:')
    expect(stdout).to.contain('New secured webhook')
    expect(error?.oclif?.exit).to.equal(130)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const bodies = (fetchMock.mock.calls as FetchCall[]).map(([, init]) => init.body)
    expect(bodies.some((body) => body.includes('CreateWebhookListener'))).toBe(false)
  })

  it('skips an existing webhook with a still-placeholder HMAC secret', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    const hmacSecurity = {
      __typename: 'WebhookListenerSecurityHMAC',
      algorithm: 'SHA256',
      digestPrefix: null,
      encoding: 'HEX',
      header: 'X-Signature',
    }
    mockFetch([makeRawWebhook(existingWebhookId, existingLabel, hmacSecurity)])

    readFileMock.mockImplementation(async (filePath) => {
      if (!String(filePath).endsWith('credentials.json')) {
        return JSON.stringify({
          label: existingLabel,
          schema: '{"type":"object"}',
          security: {
            algorithm: 'SHA256',
            encoding: 'HEX',
            header: 'X-Signature',
            secret: `{{WORKFORCE_CLI:WEBHOOKS:${existingLabel}:SECRET}}`,
            type: 'hmac',
          },
        })
      }

      return storedProfiles as string
    })

    const {result} = await captureOutput<GenericImportSummary>(async () =>
      WebhooksImport.run(['--file', './export.jsonl', '--force']),
    )

    expect(result?.counts.updated).to.equal(0)
    expect(result?.counts.skipped).to.equal(1)
    expect(result?.counts.failed).to.equal(0)

    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
    const calls = fetchMock.mock.calls as FetchCall[]
    const updateCall = calls.find(([, init]) => init.body.includes('UpdateWebhookListener'))
    expect(updateCall).toBeUndefined()
  })
})
