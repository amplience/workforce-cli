import {captureOutput} from '@oclif/test'
import {readFileSync} from 'node:fs'
import {mkdtemp, readFile, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {AllStagesImportSummary} from '../../../types/import.js'

import {confirm, select} from '../../../lib/prompts.js'
import HubsImport from './import.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {...actual, readFile: vi.fn()}
})

vi.mock('../../../lib/prompts.js', () => ({
  confirm: vi.fn(),
  input: vi.fn(),
  select: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const confirmMock = vi.mocked(confirm)
const selectMock = vi.mocked(select)

function unresolvedPrompt(): string | undefined {
  return selectMock.mock.calls[0]?.[0].message
}

function enoent(): NodeJS.ErrnoException {
  return Object.assign(new Error('ENOENT: no such file'), {code: 'ENOENT'})
}

function fetchCallsMatching(substring: string): unknown[] {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
  return fetchMock.mock.calls.filter(([, init]) => (init as {body: string}).body.includes(substring))
}

/** Responds to the tone and audience list/create GraphQL operations used by the two entity kinds under test. */
function mockFetch(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: {body: string}) => {
      const {query} = JSON.parse(init.body) as {query: string}

      let data: unknown
      if (query.includes('ListContentGenerationBrandVoices')) {
        data = {node: {contentGenerationBrandVoices: {edges: []}}}
      } else if (query.includes('GetContentGenerationTones')) {
        data = {
          node: {
            contentGenerationTones: {
              edges: [],
              pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
            },
          },
        }
      } else if (query.includes('CreateContentGenerationTone')) {
        data = {createContentGenerationTone: {description: 'Warm', id: 'tone-new', label: 'Friendly'}}
      } else if (query.includes('ListContentGenerationAudiences')) {
        data = {
          node: {
            contentGenerationAudiences: {
              edges: [],
              pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false, startCursor: null},
            },
          },
        }
      } else if (query.includes('CreateContentGenerationAudience')) {
        data = {
          createContentGenerationAudience: {
            ageRangeMax: 34,
            ageRangeMin: 18,
            gender: 'all',
            id: 'aud-new',
            label: 'Young Adults',
          },
        }
      } else {
        data = {}
      }

      return {json: async () => ({data}), ok: true, status: 200, statusText: 'OK'}
    }),
  )
}

const backupOf = (hubId: string): string => JSON.stringify({hubId, profile: 'prod'})

describe('hubs import', () => {
  let storedProfiles: string | undefined
  let toneFile: string | undefined
  let audienceFile: string | undefined
  let brandFile: string | undefined
  let webhookFile: string | undefined
  let instanceFile: string | undefined
  let manifestFile: string | undefined
  let logDir: string

  beforeEach(async () => {
    vi.clearAllMocks()
    vi.stubEnv('COLUMNS', '200')
    confirmMock.mockResolvedValue(true)
    logDir = await mkdtemp(path.join(tmpdir(), 'hubs-import-'))

    readFileMock.mockImplementation(async (filePath) => {
      const p = String(filePath)
      if (p.endsWith('credentials.json')) {
        if (storedProfiles === undefined) throw enoent()
        return storedProfiles
      }

      if (p.endsWith('tones.jsonl')) {
        if (toneFile === undefined) throw enoent()
        return toneFile
      }

      if (p.endsWith('audiences.jsonl')) {
        if (audienceFile === undefined) throw enoent()
        return audienceFile
      }

      if (p.endsWith('brands.jsonl')) {
        if (brandFile === undefined) throw enoent()
        return brandFile
      }

      if (p.endsWith('webhooks.jsonl')) {
        if (webhookFile === undefined) throw enoent()
        return webhookFile
      }

      if (p.endsWith('extension-instances.jsonl')) {
        if (instanceFile === undefined) throw enoent()
        return instanceFile
      }

      if (p.endsWith('manifest.json')) {
        if (manifestFile === undefined) throw enoent()
        return manifestFile
      }

      throw enoent()
    })
  })

  afterEach(async () => {
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
    toneFile = undefined
    audienceFile = undefined
    brandFile = undefined
    webhookFile = undefined
    instanceFile = undefined
    manifestFile = undefined
    await rm(logDir, {force: true, recursive: true})
  })

  const withProfile = (): void => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
  }

  const logFile = (): string => path.join(logDir, 'import.log')

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => HubsImport.run(['--dir', './backup', '--log-file', logFile()]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when --dir is missing and the terminal is non-interactive', async () => {
    withProfile()
    mockFetch()

    const {error} = await captureOutput(async () => HubsImport.run(['--log-file', logFile()]))
    expect(error?.message).to.contain('The --dir flag is required')
  })

  it('errors when the directory contains no recognized entity files', async () => {
    withProfile()
    mockFetch()

    const {error} = await captureOutput(async () =>
      HubsImport.run(['--dir', './backup', '--force', '--log-file', logFile()]),
    )
    expect(error?.message).to.contain('No entities found in ./backup')
  })

  it('imports entities across multiple kinds and returns a summary', async () => {
    withProfile()
    mockFetch()
    toneFile = JSON.stringify({description: 'Warm', label: 'Friendly'})
    audienceFile = JSON.stringify({ageRangeMax: 34, ageRangeMin: 18, gender: 'all', label: 'Young Adults'})

    const {result} = await captureOutput<AllStagesImportSummary>(async () =>
      HubsImport.run(['--dir', './backup', '--force', '--log-file', logFile(), '--json']),
    )

    expect(result?.total).to.equal(2)
    expect(result?.counts.tone?.created).to.equal(1)
    expect(result?.counts.audience?.created).to.equal(1)
  })

  it('does not mutate anything in a dry run', async () => {
    withProfile()
    mockFetch()
    toneFile = JSON.stringify({description: 'Warm', label: 'Friendly'})

    const {result} = await captureOutput<AllStagesImportSummary>(async () =>
      HubsImport.run(['--dir', './backup', '--dry-run', '--log-file', logFile(), '--json']),
    )

    expect(result?.dryRun).to.equal(true)
    expect(result?.counts.tone?.created).to.equal(1)
    expect(fetchCallsMatching('CreateContentGenerationTone')).to.have.length(0)
  })

  it('aborts without importing when the confirmation is declined', async () => {
    withProfile()
    mockFetch()
    toneFile = JSON.stringify({description: 'Warm', label: 'Friendly'})
    confirmMock.mockResolvedValue(false)

    const {error, stderr} = await captureOutput(async () =>
      HubsImport.run(['--dir', './backup', '--log-file', logFile()]),
    )

    expect(stderr).to.contain('Aborted')
    expect(error?.oclif?.exit).to.equal(130)
    expect(fetchCallsMatching('CreateContentGenerationTone')).to.have.length(0)
  })

  describe('placeholder secrets', () => {
    it('skips a webhook with a placeholder HMAC secret and imports the rest', async () => {
      withProfile()
      mockFetch()
      toneFile = JSON.stringify({description: 'Warm', label: 'Friendly'})
      webhookFile = JSON.stringify({
        label: 'Hooked',
        schema: 'https://example.com/schema.json',
        security: {
          algorithm: 'SHA256',
          encoding: 'HEX',
          header: 'x-sig',
          secret: '{{WORKFORCE_CLI:WEBHOOKS:Hooked:secret}}',
          type: 'hmac',
        },
      })

      const {error, result, stderr} = await captureOutput<AllStagesImportSummary>(async () =>
        HubsImport.run(['--dir', './backup', '--force', '--log-file', logFile(), '--json']),
      )

      expect(error).to.equal(undefined)
      expect(result?.counts.webhook?.skipped).to.equal(1)
      expect(result?.counts.tone?.created).to.equal(1)
      expect(stderr).to.contain('Missing or placeholder HMAC secret')
      expect(fetchCallsMatching('CreateWebhookListener')).to.have.length(0)
    })

    it('skips an extension instance whose env has a placeholder secret and imports the rest', async () => {
      withProfile()
      mockFetch()
      toneFile = JSON.stringify({description: 'Warm', label: 'Friendly'})
      instanceFile = JSON.stringify({
        env: {API_KEY: '{{WORKFORCE_CLI:EXTENSIONS:My Extension:v1.0.0:Instance:API_KEY}}'},
        extension: {id: 'ext-1', label: 'My Extension'},
        extensionRelease: {id: 'rel-1', label: 'v1.0.0'},
        label: 'Instance',
      })

      const {error, result, stderr} = await captureOutput<AllStagesImportSummary>(async () =>
        HubsImport.run(['--dir', './backup', '--force', '--log-file', logFile(), '--json']),
      )

      expect(error).to.equal(undefined)
      expect(result?.counts['extension-instance']?.skipped).to.equal(1)
      expect(result?.counts.tone?.created).to.equal(1)
      expect(stderr).to.contain('Placeholder secret in env')
      expect(fetchCallsMatching('CreateExtensionInstance')).to.have.length(0)
    })
  })

  describe('restoring a backup', () => {
    it('errors without importing when the backup was taken from another hub', async () => {
      withProfile()
      mockFetch()
      toneFile = JSON.stringify({description: 'Warm', label: 'Friendly'})
      manifestFile = backupOf('hub-other')

      const {error} = await captureOutput(async () =>
        HubsImport.run(['--dir', './backup', '--force', '--log-file', logFile()]),
      )

      expect(error?.message).to.contain(
        './backup is a backup of hub "hub-other" (profile "prod"), but profile "dev" is assigned to hub "hub-123"',
      )
      expect(globalThis.fetch).not.toHaveBeenCalled()
    })

    it('imports a backup taken from the profile hub', async () => {
      withProfile()
      mockFetch()
      toneFile = JSON.stringify({description: 'Warm', label: 'Friendly'})
      manifestFile = backupOf('hub-123')

      const {result} = await captureOutput<AllStagesImportSummary>(async () =>
        HubsImport.run(['--dir', './backup', '--force', '--log-file', logFile(), '--json']),
      )

      expect(result?.counts.tone?.created).to.equal(1)
    })
  })

  describe('unresolved dependencies', () => {
    const missingToneId = Buffer.from('ContentGenerationTone:missing').toString('base64')
    const brand = {
      brandName: 'Acme',
      brandRuleExclusions: [],
      brandRuleSubstitutions: [],
      brandValues: [],
      id: 'brand-src',
      label: 'Acme Voice',
      locale: 'en_GB',
      tone: {id: missingToneId},
    }

    it('skips the entity, imports the rest and lists what was skipped', async () => {
      withProfile()
      mockFetch()
      toneFile = JSON.stringify({description: 'Warm', id: 'tone-src', label: 'Friendly'})
      brandFile = JSON.stringify(brand)

      const {error, stderr, stdout} = await captureOutput(async () =>
        HubsImport.run(['--dir', './backup', '--force', '--log-file', logFile()]),
      )

      const message = `Skipped brand "Acme Voice" (has unresolved dependencies - tone "${missingToneId}" (not found in the dependency files))`
      expect(stderr).to.contain(message)
      expect(error).to.equal(undefined)
      expect(stdout).to.contain('Entities skipped with problems:')
      expect(stdout).to.match(/│ brand\s+│[^\n]*\n\s*│ Acme Voice\s+│ [^\n]+│/)
      expect(fetchCallsMatching('CreateContentGenerationTone')).to.have.length(1)
      expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(0)

      const log = readFileSync(logFile(), 'utf8')
      expect(log).to.contain(message)
    })

    it('asks before importing anything, naming how many entities are skipped', async () => {
      withProfile()
      mockFetch()
      selectMock.mockResolvedValue('import')
      toneFile = JSON.stringify({description: 'Warm', id: 'tone-src', label: 'Friendly'})
      brandFile = JSON.stringify(brand)

      const {error, stdout} = await captureOutput(async () =>
        HubsImport.run(['--dir', './backup', '--log-file', logFile()]),
      )

      expect(error).to.equal(undefined)
      expect(unresolvedPrompt()).to.equal('1 entity will be skipped because of problems:')
      expect(selectMock.mock.calls[0][0].choices).toEqual([
        {name: 'Display skipped entities', value: 'display'},
        {name: 'Import the remaining entities only', value: 'import'},
        {name: 'Cancel import', value: 'cancel'},
      ])
      expect(stdout).to.not.contain('Entities that will be skipped:')
      expect(fetchCallsMatching('CreateContentGenerationTone')).to.have.length(1)
      expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(0)
    })

    it('aborts before any entity is imported when the import is cancelled', async () => {
      withProfile()
      mockFetch()
      toneFile = JSON.stringify({description: 'Warm', id: 'tone-src', label: 'Friendly'})
      brandFile = JSON.stringify(brand)
      selectMock.mockResolvedValue('cancel')

      const {error, stderr} = await captureOutput(async () =>
        HubsImport.run(['--dir', './backup', '--log-file', logFile()]),
      )

      expect(error?.oclif?.exit).to.equal(130)
      expect(stderr).to.contain('Aborted')
      expect(fetchCallsMatching('CreateContentGenerationTone')).to.have.length(0)
      expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(0)
    })

    it('shows the skipped entities on request, then asks again without that option', async () => {
      withProfile()
      mockFetch()
      toneFile = JSON.stringify({description: 'Warm', id: 'tone-src', label: 'Friendly'})
      brandFile = JSON.stringify(brand)
      selectMock.mockResolvedValueOnce('display').mockResolvedValueOnce('import')

      const {error, stdout} = await captureOutput(async () =>
        HubsImport.run(['--dir', './backup', '--log-file', logFile()]),
      )

      expect(error).to.equal(undefined)
      expect(selectMock).toHaveBeenCalledTimes(2)
      expect(selectMock.mock.calls[1][0].choices).toEqual([
        {name: 'Import the remaining entities only', value: 'import'},
        {name: 'Cancel import', value: 'cancel'},
      ])
      expect(stdout).to.contain('Entities that will be skipped:')
      expect(stdout).to.match(/│ brand\s+│[^\n]*\n\s*│ Acme Voice\s+│ [^\n]+│/)
      expect(fetchCallsMatching('CreateContentGenerationTone')).to.have.length(1)
      expect(fetchCallsMatching('createContentGenerationBrandVoice')).to.have.length(0)
    })

    it('can be cancelled after displaying the unresolved dependencies', async () => {
      withProfile()
      mockFetch()
      toneFile = JSON.stringify({description: 'Warm', id: 'tone-src', label: 'Friendly'})
      brandFile = JSON.stringify(brand)
      selectMock.mockResolvedValueOnce('display').mockResolvedValueOnce('cancel')

      const {error} = await captureOutput(async () => HubsImport.run(['--dir', './backup', '--log-file', logFile()]))

      expect(error?.oclif?.exit).to.equal(130)
      expect(fetchCallsMatching('CreateContentGenerationTone')).to.have.length(0)
    })

    it('does not prompt when every dependency resolves', async () => {
      withProfile()
      mockFetch()
      toneFile = JSON.stringify({description: 'Warm', id: 'tone-src', label: 'Friendly'})

      await captureOutput(async () => HubsImport.run(['--dir', './backup', '--log-file', logFile()]))

      expect(unresolvedPrompt()).to.equal(undefined)
    })

    it('does not prompt under --dry-run', async () => {
      withProfile()
      mockFetch()
      brandFile = JSON.stringify(brand)

      const {stdout} = await captureOutput(async () =>
        HubsImport.run(['--dir', './backup', '--dry-run', '--log-file', logFile()]),
      )

      expect(unresolvedPrompt()).to.equal(undefined)
      expect(stdout).to.not.contain('Entities that will be skipped')
      expect(stdout).to.contain('[dry-run] Entities skipped with problems:')
    })

    it('reports the same skip under --dry-run without failing', async () => {
      withProfile()
      mockFetch()
      brandFile = JSON.stringify(brand)

      const {error, result, stdout} = await captureOutput<AllStagesImportSummary>(async () =>
        HubsImport.run(['--dir', './backup', '--dry-run', '--log-file', logFile()]),
      )

      expect(error).to.equal(undefined)
      expect(stdout).to.contain('[dry-run] Entities skipped with problems:')
      expect(result?.counts.brand?.skipped).to.equal(1)
    })
  })
})
