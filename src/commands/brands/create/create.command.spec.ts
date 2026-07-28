import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Brand} from '../../../types/brands.js'

import {confirm, input} from '../../../lib/prompts.js'
import BrandsCreate from './create.command.js'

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
}))

const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)
const writeFileMock = vi.mocked(writeFile)
const inputMock = vi.mocked(input)
const confirmMock = vi.mocked(confirm)

const created: Brand = {
  brandName: 'Acme',
  brandRuleExclusions: [],
  brandRuleSubstitutions: [],
  brandValues: [],
  id: 'brand-new',
  label: 'Acme Voice',
  locale: 'en_GB',
  tone: null,
}

function mockCreatedBrand(brand: Brand): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      json: async () => ({data: {createContentGenerationBrandVoice: brand}}),
      ok: true,
      status: 200,
      statusText: 'OK',
    })),
  )
}

function requestInput(): Record<string, unknown> {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>
  const [, init] = fetchMock.mock.calls[0] as [string, {body: string}]
  const {variables} = JSON.parse(init.body) as {variables: {input: Record<string, unknown>}}
  return variables.input
}

describe('brands create', () => {
  let originalColumns: string | undefined
  let storedProfiles: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()
    confirmMock.mockResolvedValue(true)
    statMock.mockRejectedValue(new Error('ENOENT'))

    originalColumns = process.env.COLUMNS
    process.env.COLUMNS = '200'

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
    process.env.COLUMNS = originalColumns
    vi.clearAllMocks()
    vi.unstubAllGlobals()
    storedProfiles = undefined
  })

  it('errors when no default profile is set', async () => {
    const {error} = await captureOutput(async () => BrandsCreate.run(['--label', 'A', '--locale', 'en_GB']))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('creates a brand from flags, sending empty list fields', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedBrand(created)

    await captureOutput(async () =>
      BrandsCreate.run(['--label', 'Acme Voice', '--locale', 'en_GB', '--brand-name', 'Acme']),
    )

    expect(inputMock).not.toHaveBeenCalled()
    expect(requestInput()).to.deep.equal({
      brandName: 'Acme',
      brandRuleExclusions: [],
      brandRuleSubstitutions: [],
      brandValues: [],
      cmsHubId: 'hub-123',
      label: 'Acme Voice',
      locale: 'en_GB',
    })
  })

  it('includes the tone id when provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedBrand(created)

    await captureOutput(async () =>
      BrandsCreate.run(['--label', 'Acme Voice', '--locale', 'en_GB', '--tone', 'tone-1']),
    )

    expect(requestInput()).to.include({tone: 'tone-1'})
  })

  it('creates a brand from a --file body, including its list fields and tone id', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedBrand(created)

    const file = JSON.stringify({
      brandName: 'Acme',
      brandRuleExclusions: ['cheap'],
      brandRuleSubstitutions: [{substitute: 'trainers', term: 'sneakers'}],
      brandValues: [{description: 'We are bold', label: 'Bold'}],
      label: 'Acme Voice',
      locale: 'en_GB',
      tone: {id: 'tone-1', label: 'Friendly'},
    })

    await captureOutput(async () => BrandsCreate.run(['--file', file]))

    expect(requestInput()).to.deep.equal({
      brandName: 'Acme',
      brandRuleExclusions: ['cheap'],
      brandRuleSubstitutions: [{substitute: 'trainers', term: 'sneakers'}],
      brandValues: [{description: 'We are bold', label: 'Bold'}],
      cmsHubId: 'hub-123',
      label: 'Acme Voice',
      locale: 'en_GB',
      tone: 'tone-1',
    })
  })

  it('errors when a --file body is missing label or locale', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedBrand(created)

    const {error} = await captureOutput(async () => BrandsCreate.run(['--file', JSON.stringify({label: 'X'})]))
    expect(error?.message).to.contain('"label" and "locale"')
  })

  it('prompts for label and locale when omitted', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedBrand(created)

    inputMock.mockResolvedValueOnce('Acme Voice').mockResolvedValueOnce('en_GB')

    await captureOutput(async () => BrandsCreate.run([]))

    expect(inputMock).toHaveBeenCalledTimes(2)
    expect(requestInput()).to.include({cmsHubId: 'hub-123', label: 'Acme Voice', locale: 'en_GB'})
  })

  it('aborts when the user declines the confirmation', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedBrand(created)
    confirmMock.mockResolvedValue(false)

    const {error} = await captureOutput(async () => BrandsCreate.run(['--label', 'Acme Voice', '--locale', 'en_GB']))

    expect(error?.message).to.contain('Aborted')
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('returns the created brand as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedBrand(created)

    const {result} = await captureOutput<Brand>(async () =>
      BrandsCreate.run(['--label', 'Acme Voice', '--locale', 'en_GB', '--json']),
    )

    expect(result?.id).to.equal('brand-new')
  })
})
