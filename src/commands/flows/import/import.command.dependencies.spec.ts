import {captureOutput} from '@oclif/test'
import {readFileSync} from 'node:fs'
import {mkdtemp, readdir, readFile, rm, stat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {confirm, select} from '../../../lib/prompts.js'
import FlowsImport from './import.command.js'

// Split out of import.command.spec.ts: dependency resolution and backup/log behaviour each make several
// real GraphQL calls, and the rate limiter singleton they share (see import.command.spec.ts) would
// otherwise push this file's cumulative request count over the burst budget together with the
// create/update/status tests, pacing these tests by ~1s/request for no functional reason.
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readdir: vi.fn(),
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

const confirmMock = vi.mocked(confirm)
const selectMock = vi.mocked(select)
const readFileMock = vi.mocked(readFile)
const readdirMock = vi.mocked(readdir)
const statMock = vi.mocked(stat)

const existingFlowId = 'flow-existing'

function unresolvedPrompt(): string | undefined {
  return selectMock.mock.calls[0]?.[0].message
}

function mutations(fetchMock: ReturnType<typeof vi.fn>): unknown[] {
  return fetchMock.mock.calls.filter(([, init]) => /mutation/i.test(JSON.parse((init as {body: string}).body).query))
}

/** Responds to the flow list query and the create/update mutations. */
function mockFetch(
  options: {
    existingAudiences?: Array<Record<string, unknown>>
    existingWebhooks?: Array<Record<string, unknown>>
  } = {},
): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (_url: string, init: {body: string}) => {
    const {query} = JSON.parse(init.body) as {query: string}

    if (query.includes('ListWebhookListeners')) {
      return {
        json: async () => ({
          data: {
            node: {
              webhookListeners: {
                edges: (options.existingWebhooks ?? []).map((node) => ({node})),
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

    if (query.includes('ListContentFlows')) {
      return {
        json: async () => ({
          data: {
            node: {
              contentFlows: {
                edges: [
                  {
                    node: {
                      createdDate: '2026-01-01T00:00:00.000Z',
                      description: 'Existing description',
                      flow: '{"nodes":[]}',
                      id: existingFlowId,
                      label: 'Existing label',
                      lastRunDate: null,
                      status: 'ACTIVE',
                      updatedDate: '2026-01-01T00:00:00.000Z',
                    },
                  },
                ],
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

    // The pre-import backup snapshots the existing flow by id before it is overwritten.
    if (query.includes('GetContentFlow')) {
      return {
        json: async () => ({
          data: {
            node: {
              createdDate: '2026-01-01T00:00:00.000Z',
              description: 'Existing description',
              flow: '{"nodes":[]}',
              id: existingFlowId,
              label: 'Existing label',
              lastRunDate: null,
              status: 'ACTIVE',
              updatedDate: '2026-01-01T00:00:00.000Z',
            },
          },
        }),
        ok: true,
        status: 200,
        statusText: 'OK',
      }
    }

    if (query.includes('UpdateContentFlow')) {
      return {
        json: async () => ({data: {updateContentFlow: {id: existingFlowId}}}),
        ok: true,
        status: 200,
        statusText: 'OK',
      }
    }

    if (query.includes('ListContentGenerationAudiences')) {
      return {
        json: async () => ({
          data: {
            node: {
              contentGenerationAudiences: {
                edges: (options.existingAudiences ?? []).map((node) => ({node})),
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

    if (query.includes('CreateContentGenerationAudience')) {
      return {
        json: async () => ({
          data: {
            createContentGenerationAudience: {
              ageRangeMax: 34,
              ageRangeMin: 18,
              gender: 'all',
              id: 'audience-new',
              label: 'New audience',
            },
          },
        }),
        ok: true,
        status: 200,
        statusText: 'OK',
      }
    }

    return {json: async () => ({data: {createContentFlow: {id: 'flow-new'}}}), ok: true, status: 200, statusText: 'OK'}
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

// Two flows: one whose label matches an existing hub flow (updated) and one new (created).
function makeJsonl(): string {
  return [
    {description: 'Existing description', flow: '{"nodes":[]}', id: 'src-existing', label: 'Existing label'},
    {description: 'New description', flow: '{"nodes":[]}', id: 'src-new', label: 'New label'},
  ]
    .map((flow) => JSON.stringify(flow))
    .join('\n')
}

describe('flows import - dependencies and backups', () => {
  let storedProfiles: string | undefined
  let importFileContent: string
  let logDir: string

  beforeEach(async () => {
    vi.clearAllMocks()
    vi.stubEnv('COLUMNS', '200')
    importFileContent = makeJsonl()
    logDir = await mkdtemp(path.join(tmpdir(), 'flows-import-'))

    readFileMock.mockImplementation(async (path) => {
      const requested = String(path)
      if (requested.endsWith('credentials.json')) {
        if (storedProfiles === undefined) {
          const error = new Error('ENOENT') as Error & {code: string}
          error.code = 'ENOENT'
          throw error
        }

        return storedProfiles
      }

      if (requested.endsWith('export.jsonl')) {
        return importFileContent
      }

      // --dependencies-dir defaults to an empty directory unless a test serves its own files.
      const error = new Error('ENOENT') as Error & {code: string}
      error.code = 'ENOENT'
      throw error
    })

    statMock.mockResolvedValue({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
    // Backup snapshotting lists the backup root - keep it off the real filesystem.
    readdirMock.mockResolvedValue([])
  })

  afterEach(async () => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
    await rm(logDir, {force: true, recursive: true})
  })

  const setProfile = (): void => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
  }

  it('skips the flow for a dependency absent from the dependency files, even with --with-dependencies', async () => {
    setProfile()
    mockFetch()
    const audienceId = Buffer.from('ContentGenerationAudience:missing').toString('base64')
    importFileContent = JSON.stringify({
      description: 'New description',
      flow: JSON.stringify({audience: audienceId}),
      id: 'src-new',
      label: 'New label',
    })

    readFileMock.mockImplementation(async (filePath) => {
      const requested = String(filePath)
      if (requested.endsWith('credentials.json')) {
        return storedProfiles as string
      }

      if (requested.includes('deps')) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return importFileContent
    })

    const {error, stdout} = await captureOutput(async () =>
      FlowsImport.run([
        '--file',
        './export.jsonl',
        '--with-dependencies',
        '--dependencies-dir',
        './deps',
        '--force',
        '--log-file',
        path.join(logDir, 'import.log'),
      ]),
    )

    expect(error).to.equal(undefined)
    expect(stdout).to.contain('Entities skipped with problems:')
    expect(stdout).to.match(/│ flow\s+│[^\n]*\n\s*│ New label\s+│ [^\n]+│/)
  })

  it('does not create the flow when an audience reference is unresolved', async () => {
    setProfile()
    const fetchMock = mockFetch()
    const audienceId = Buffer.from('ContentGenerationAudience:missing').toString('base64')
    importFileContent = JSON.stringify({
      description: 'New description',
      flow: JSON.stringify({audience: audienceId}),
      id: 'src-new',
      label: 'New label',
    })

    readFileMock.mockImplementation(async (filePath) => {
      const requested = String(filePath)
      if (requested.endsWith('credentials.json')) {
        return storedProfiles as string
      }

      if (requested.includes('deps')) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return importFileContent
    })

    const {error, stderr, stdout} = await captureOutput(async () =>
      FlowsImport.run([
        '--file',
        './export.jsonl',
        '--with-dependencies',
        '--dependencies-dir',
        './deps',
        '--force',
        '--log-file',
        path.join(logDir, 'import.log'),
      ]),
    )

    expect(stderr).to.contain(
      `Skipped flow "New label" (has unresolved dependencies - audience "${audienceId}" (not found in the dependency files))`,
    )
    expect(error).to.equal(undefined)
    expect(stdout).to.contain('Entities skipped with problems:')
    expect(stdout).to.match(/│ flow\s+│[^\n]*\n\s*│ New label\s+│/)
    const created = fetchMock.mock.calls.filter(([, init]) =>
      JSON.parse((init as {body: string}).body).query.includes('CreateContentFlow'),
    )
    expect(created).to.have.length(0)
  })

  describe('unresolved dependencies prompt', () => {
    beforeEach(() => {
      confirmMock.mockResolvedValue(true)
    })

    const audienceId = Buffer.from('ContentGenerationAudience:missing').toString('base64')
    const arrangeMissingAudience = (): ReturnType<typeof vi.fn> => {
      setProfile()
      const fetchMock = mockFetch()
      importFileContent = JSON.stringify({
        description: 'New description',
        flow: JSON.stringify({audience: audienceId}),
        id: 'src-new',
        label: 'New label',
      })

      readFileMock.mockImplementation(async (filePath) => {
        const requested = String(filePath)
        if (requested.endsWith('credentials.json')) {
          return storedProfiles as string
        }

        if (requested.includes('deps')) {
          const error = new Error('ENOENT') as Error & {code: string}
          error.code = 'ENOENT'
          throw error
        }

        return importFileContent
      })

      return fetchMock
    }

    it('asks before importing and does not mutate anything when declined, with --with-dependencies', async () => {
      const fetchMock = arrangeMissingAudience()
      selectMock.mockResolvedValue('cancel')

      const {error, stderr} = await captureOutput(async () =>
        FlowsImport.run([
          '--file',
          './export.jsonl',
          '--with-dependencies',
          '--dependencies-dir',
          './deps',
          '--log-file',
          path.join(logDir, 'import.log'),
        ]),
      )

      expect(unresolvedPrompt()).to.equal('1 entity will be skipped because of problems:')
      expect(error?.oclif?.exit).to.equal(130)
      expect(stderr).to.contain('Aborted')
      expect(mutations(fetchMock)).to.have.length(0)
    })

    it('continues, skipping the blocked flow, when importing resolved entities only is chosen', async () => {
      const fetchMock = arrangeMissingAudience()
      selectMock.mockResolvedValue('import')

      const {error, stdout} = await captureOutput(async () =>
        FlowsImport.run([
          '--file',
          './export.jsonl',
          '--with-dependencies',
          '--dependencies-dir',
          './deps',
          '--log-file',
          path.join(logDir, 'import.log'),
        ]),
      )

      expect(error).to.equal(undefined)
      expect(unresolvedPrompt()).to.be.a('string')
      expect(stdout).to.not.contain('Entities that will be skipped:')
      expect(mutations(fetchMock)).to.have.length(0)
    })

    it('asks after the read-only resolve stages and before importing the flow without --with-dependencies', async () => {
      const fetchMock = arrangeMissingAudience()
      selectMock.mockResolvedValue('cancel')

      const {error} = await captureOutput(async () =>
        FlowsImport.run([
          '--file',
          './export.jsonl',
          '--dependencies-dir',
          './deps',
          '--log-file',
          path.join(logDir, 'import.log'),
        ]),
      )

      expect(unresolvedPrompt()).to.equal('1 entity will be skipped because of problems:')
      expect(error?.oclif?.exit).to.equal(130)
      expect(mutations(fetchMock)).to.have.length(0)
    })

    it('includes a flow with invalid JSON in the prompt without --with-dependencies', async () => {
      const fetchMock = arrangeMissingAudience()
      importFileContent = JSON.stringify({description: 'Bad', flow: '{not json', id: 'src-bad', label: 'Bad flow'})
      selectMock.mockResolvedValueOnce('display').mockResolvedValueOnce('cancel')

      const {error, stdout} = await captureOutput(async () =>
        FlowsImport.run([
          '--file',
          './export.jsonl',
          '--dependencies-dir',
          './deps',
          '--log-file',
          path.join(logDir, 'import.log'),
        ]),
      )

      expect(unresolvedPrompt()).to.equal('1 entity will be skipped because of problems:')
      expect(stdout).to.contain('Entities that will be skipped:')
      expect(stdout).to.contain('Bad flow')
      expect(stdout).to.contain('not valid')
      expect(error?.oclif?.exit).to.equal(130)
      expect(mutations(fetchMock)).to.have.length(0)
    })

    it('does not ask under --dry-run', async () => {
      arrangeMissingAudience()

      await captureOutput(async () =>
        FlowsImport.run([
          '--file',
          './export.jsonl',
          '--with-dependencies',
          '--dependencies-dir',
          './deps',
          '--dry-run',
          '--log-file',
          path.join(logDir, 'import.log'),
        ]),
      )

      expect(unresolvedPrompt()).to.equal(undefined)
    })

    it('does not ask or show the pre-import table under --force', async () => {
      arrangeMissingAudience()

      const {stdout} = await captureOutput(async () =>
        FlowsImport.run([
          '--file',
          './export.jsonl',
          '--with-dependencies',
          '--dependencies-dir',
          './deps',
          '--force',
          '--log-file',
          path.join(logDir, 'import.log'),
        ]),
      )

      expect(unresolvedPrompt()).to.equal(undefined)
      expect(stdout).to.not.contain('Entities that will be skipped')
      expect(stdout).to.contain('Entities skipped with problems:')
    })
  })

  it('resolves a referenced audience by label against the target hub without --with-dependencies', async () => {
    setProfile()
    const fetchMock = mockFetch({
      existingAudiences: [{ageRangeMax: 34, ageRangeMin: 18, gender: 'all', id: 'audience-1', label: 'New audience'}],
    })
    const audienceId = Buffer.from('ContentGenerationAudience:src').toString('base64')
    importFileContent = JSON.stringify({
      description: 'New description',
      flow: JSON.stringify({audience: audienceId}),
      id: 'src-new',
      label: 'New label',
    })

    readFileMock.mockImplementation(async (filePath) => {
      const requested = String(filePath)
      if (requested.endsWith('credentials.json')) {
        return storedProfiles as string
      }

      if (requested.endsWith('audiences.jsonl')) {
        return JSON.stringify({
          ageRangeMax: 34,
          ageRangeMin: 18,
          gender: 'all',
          id: audienceId,
          label: 'New audience',
        })
      }

      if (requested.includes('deps')) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return importFileContent
    })

    await captureOutput(async () =>
      FlowsImport.run([
        '--file',
        './export.jsonl',
        '--dependencies-dir',
        './deps',
        '--force',
        '--log-file',
        path.join(logDir, 'import.log'),
      ]),
    )

    expect(
      fetchMock.mock.calls.some(([, init]) =>
        (init as {body: string}).body.includes('CreateContentGenerationAudience'),
      ),
    ).toEqual(false)
    const [, createRequest] = fetchMock.mock.calls.find(([, init]) =>
      JSON.parse((init as {body: string}).body).query.includes('CreateContentFlow'),
    ) as [unknown, {body: string}]
    const {variables} = JSON.parse(createRequest.body) as {variables: {flow: string}}
    expect(JSON.parse(variables.flow)).toEqual({audience: 'audience-1'})
  })

  it('resolves a referenced webhook by label even when its exported HMAC secret is still a placeholder', async () => {
    setProfile()
    const webhookId = Buffer.from('WebhookListener:src').toString('base64')
    const targetWebhookId = Buffer.from('WebhookListener:target').toString('base64')
    const fetchMock = mockFetch({
      existingWebhooks: [
        {
          cmsHub: {id: 'hub-123'},
          createdDate: '2026-01-01T00:00:00.000Z',
          id: targetWebhookId,
          label: 'My webhook',
          organization: {id: 'org-1'},
          schema: '{"type":"object"}',
          security: {
            __typename: 'WebhookListenerSecurityHMAC',
            algorithm: 'SHA256',
            digestPrefix: null,
            encoding: 'HEX',
            header: 'X-Signature',
          },
          updatedDate: '2026-01-02T00:00:00.000Z',
          url: 'https://hooks.example.com/wh',
        },
      ],
    })
    importFileContent = JSON.stringify({
      description: 'New description',
      flow: JSON.stringify({webhook: webhookId}),
      id: 'src-new',
      label: 'Webhook Triggered Flow',
    })

    readFileMock.mockImplementation(async (filePath) => {
      const requested = String(filePath)
      if (requested.endsWith('credentials.json')) {
        return storedProfiles as string
      }

      if (requested.endsWith('webhooks.jsonl')) {
        return JSON.stringify({
          id: webhookId,
          label: 'My webhook',
          schema: '{"type":"object"}',
          security: {
            algorithm: 'SHA256',
            encoding: 'HEX',
            header: 'X-Signature',
            secret: '{{WORKFORCE_CLI:WEBHOOKS:My webhook:SECRET}}',
            type: 'hmac',
          },
        })
      }

      if (requested.includes('deps')) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return importFileContent
    })

    const {error} = await captureOutput(async () =>
      FlowsImport.run([
        '--file',
        './export.jsonl',
        '--dependencies-dir',
        './deps',
        '--force',
        '--log-file',
        path.join(logDir, 'import.log'),
      ]),
    )

    expect(error).toBeUndefined()
    // Resolve-only: the webhook is looked up by label, never created or updated on the target hub.
    expect(
      fetchMock.mock.calls.some(([, init]) => {
        const {body} = init as {body: string}
        return body.includes('CreateWebhookListener') || body.includes('UpdateWebhookListener')
      }),
    ).toEqual(false)

    const [, createRequest] = fetchMock.mock.calls.find(([, init]) =>
      JSON.parse((init as {body: string}).body).query.includes('CreateContentFlow'),
    ) as [unknown, {body: string}]
    const {variables} = JSON.parse(createRequest.body) as {variables: {flow: string}}
    expect(JSON.parse(variables.flow)).toEqual({webhook: targetWebhookId})
  })

  it('skips the flow when a referenced webhook still has a placeholder secret, with --with-dependencies', async () => {
    setProfile()
    const webhookId = Buffer.from('WebhookListener:src').toString('base64')
    const fetchMock = mockFetch()
    importFileContent = JSON.stringify({
      description: 'New description',
      flow: JSON.stringify({webhook: webhookId}),
      id: 'src-new',
      label: 'Webhook Triggered Flow',
    })

    readFileMock.mockImplementation(async (filePath) => {
      const requested = String(filePath)
      if (requested.endsWith('credentials.json')) {
        return storedProfiles as string
      }

      if (requested.endsWith('webhooks.jsonl')) {
        return JSON.stringify({
          id: webhookId,
          label: 'My webhook',
          schema: '{"type":"object"}',
          security: {
            algorithm: 'SHA256',
            encoding: 'HEX',
            header: 'X-Signature',
            secret: '{{WORKFORCE_CLI:WEBHOOKS:My webhook:SECRET}}',
            type: 'hmac',
          },
        })
      }

      if (requested.includes('deps')) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return importFileContent
    })

    const {error, stdout} = await captureOutput(async () =>
      FlowsImport.run([
        '--file',
        './export.jsonl',
        '--with-dependencies',
        '--dependencies-dir',
        './deps',
        '--force',
        '--log-file',
        path.join(logDir, 'import.log'),
      ]),
    )

    expect(error).toBeUndefined()
    expect(stdout).to.contain('Missing or placeholder HMAC secret')
    expect(
      fetchMock.mock.calls.some(([, init]) => {
        const {query} = JSON.parse((init as {body: string}).body) as {query: string}
        return query.includes('CreateContentFlow') || query.includes('CreateWebhookListener')
      }),
    ).toEqual(false)
  })

  it('skips the flow when a referenced extension instance still has a placeholder secret, with --with-dependencies', async () => {
    setProfile()
    const instanceId = Buffer.from('ExtensionInstance:src').toString('base64')
    const fetchMock = mockFetch()
    importFileContent = JSON.stringify({
      description: 'New description',
      flow: JSON.stringify({instance: instanceId}),
      id: 'src-new',
      label: 'Instance Flow',
    })

    readFileMock.mockImplementation(async (filePath) => {
      const requested = String(filePath)
      if (requested.endsWith('credentials.json')) {
        return storedProfiles as string
      }

      if (requested.endsWith('extension-instances.jsonl')) {
        return JSON.stringify({
          env: {API_KEY: '{{WORKFORCE_CLI:EXTENSIONS:Ext:v1:My instance:API_KEY}}'},
          extension: {id: 'ext-1'},
          extensionRelease: {id: 'rel-1'},
          id: instanceId,
          label: 'My instance',
        })
      }

      if (requested.includes('deps')) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return importFileContent
    })

    const {error, stdout} = await captureOutput(async () =>
      FlowsImport.run([
        '--file',
        './export.jsonl',
        '--with-dependencies',
        '--dependencies-dir',
        './deps',
        '--force',
        '--log-file',
        path.join(logDir, 'import.log'),
      ]),
    )

    expect(error).toBeUndefined()
    expect(stdout).to.contain('Placeholder secret in env')
    expect(
      fetchMock.mock.calls.some(([, init]) => {
        const {query} = JSON.parse((init as {body: string}).body) as {query: string}
        return query.includes('CreateContentFlow') || query.includes('CreateExtensionInstance')
      }),
    ).toEqual(false)
  })

  it('skips the flow when a referenced audience has no match on the target hub without --with-dependencies', async () => {
    setProfile()
    mockFetch()
    const audienceId = Buffer.from('ContentGenerationAudience:src').toString('base64')
    importFileContent = JSON.stringify({
      description: 'New description',
      flow: JSON.stringify({audience: audienceId}),
      id: 'src-new',
      label: 'New label',
    })

    readFileMock.mockImplementation(async (filePath) => {
      const requested = String(filePath)
      if (requested.endsWith('credentials.json')) {
        return storedProfiles as string
      }

      if (requested.endsWith('audiences.jsonl')) {
        return JSON.stringify({
          ageRangeMax: 34,
          ageRangeMin: 18,
          gender: 'all',
          id: audienceId,
          label: 'New audience',
        })
      }

      if (requested.includes('deps')) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return importFileContent
    })

    const {error, stdout} = await captureOutput(async () =>
      FlowsImport.run([
        '--file',
        './export.jsonl',
        '--dependencies-dir',
        './deps',
        '--force',
        '--log-file',
        path.join(logDir, 'import.log'),
      ]),
    )

    expect(error).to.equal(undefined)
    expect(stdout).to.contain('Entities skipped with problems:')
  })

  it('logs flow outcomes to a single --log-file', async () => {
    setProfile()
    mockFetch()

    // A real audience global id, referenced by one of the imported flows so it
    // survives dependency pruning and is imported.
    const audienceId = Buffer.from('ContentGenerationAudience:src').toString('base64')

    importFileContent = [
      {description: 'Existing description', flow: '{"nodes":[]}', id: 'src-existing', label: 'Existing label'},
      {description: 'New description', flow: JSON.stringify({audience: audienceId}), id: 'src-new', label: 'New label'},
    ]
      .map((flow) => JSON.stringify(flow))
      .join('\n')

    const audienceJsonl = JSON.stringify({
      ageRangeMax: 34,
      ageRangeMin: 18,
      gender: 'all',
      id: audienceId,
      label: 'New audience',
    })

    readFileMock.mockImplementation(async (filePath) => {
      const requested = String(filePath)

      if (requested.endsWith('credentials.json')) {
        return storedProfiles as string
      }

      if (requested.endsWith('audiences.jsonl')) {
        return audienceJsonl
      }

      if (requested.includes('deps')) {
        const error = new Error('ENOENT') as Error & {code: string}
        error.code = 'ENOENT'
        throw error
      }

      return importFileContent
    })

    const logFile = path.join(logDir, 'run.log')

    const {stdout} = await captureOutput(async () =>
      FlowsImport.run([
        '--file',
        './export.jsonl',
        '--with-dependencies',
        '--dependencies-dir',
        './deps',
        '--log-file',
        logFile,
        '--force',
        '--no-backup',
      ]),
    )

    const contents = readFileSync(logFile, 'utf8')
    expect(contents).toContain('import 2 flow(s) and their dependencies from "./export.jsonl"')
    expect(stdout).toMatchInlineSnapshot(`
      "

        ┌────────────────┬───────────────────────────────────────────┐
        │ Import summary │                                           │
        ├────────────────┼───────────────────────────────────────────┤
        │ audience       │ 1 created, 0 updated, 0 skipped, 0 failed │
        ├────────────────┼───────────────────────────────────────────┤
        │ flows          │ 1 created, 1 updated, 0 skipped, 0 failed │
        └────────────────┴───────────────────────────────────────────┘
      "
    `)
    expect(contents).toContain('Updated flow "Existing label"')
    expect(contents).toContain('Created flow "New label"')
  })

  it('backs up the flow it overwrites and reports the backup location, by default', async () => {
    setProfile()
    mockFetch()

    const {stdout} = await captureOutput(async () =>
      FlowsImport.run([
        '--file',
        './export.jsonl',
        '--dependencies-dir',
        './deps',
        '--force',
        '--log-file',
        path.join(logDir, 'import.log'),
      ]),
    )

    expect(stdout).toContain('Overwritten entities have been backed up to')
  })

  it('skips the backup entirely with --no-backup', async () => {
    setProfile()
    mockFetch()

    const {stdout} = await captureOutput(async () =>
      FlowsImport.run([
        '--file',
        './export.jsonl',
        '--dependencies-dir',
        './deps',
        '--force',
        '--no-backup',
        '--log-file',
        path.join(logDir, 'import.log'),
      ]),
    )

    expect(stdout).not.toContain('Backed up entities')
  })

  it('takes no backup during a --dry-run preview', async () => {
    setProfile()
    mockFetch()

    const {stdout} = await captureOutput(async () =>
      FlowsImport.run([
        '--file',
        './export.jsonl',
        '--dependencies-dir',
        './deps',
        '--dry-run',
        '--log-file',
        path.join(logDir, 'import.log'),
      ]),
    )

    expect(stdout).not.toContain('Backed up entities')
  })
})
