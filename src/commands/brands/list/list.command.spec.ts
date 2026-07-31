import {captureOutput} from '@oclif/test'
import {readFile, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Brand} from '../../../types/brands.js'

import BrandsList from './list.command.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readFile: vi.fn(),
    writeFile: vi.fn(),
  }
})

const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)

function mockBrands(brands: Brand[]): void {
  const fetchMock = vi.fn(async () => ({
    json: async () => ({
      data: {
        node: {
          contentGenerationBrandVoices: {
            edges: brands.map((node) => ({node})),
          },
        },
      },
    }),
    ok: true,
    status: 200,
    statusText: 'OK',
  }))
  vi.stubGlobal('fetch', fetchMock)
}

const brandWithTone: Brand = {
  brandName: 'Acme',
  brandRuleExclusions: ['cheap'],
  brandRuleSubstitutions: [{substitute: 'trainers', term: 'sneakers'}],
  brandValues: [{description: 'We are bold', label: 'Bold'}],
  id: 'brand-1',
  label: 'Acme Voice',
  locale: 'en_GB',
  tone: {id: 'tone-1', label: 'Friendly'},
}

const brandNoTone: Brand = {
  brandName: null,
  brandRuleExclusions: [],
  brandRuleSubstitutions: [],
  brandValues: [],
  id: 'brand-2',
  label: 'Minimal Voice',
  locale: 'en_US',
  tone: null,
}

describe('brands list', () => {
  let originalColumns: string | undefined
  let storedProfiles: string | undefined

  beforeEach(() => {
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
    const {error} = await captureOutput(async () => BrandsList.run([]))
    expect(error?.message).to.contain('No default profile is set')
  })

  it('errors when no hub is assigned to the default profile', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc123'}}})

    const {error} = await captureOutput(async () => BrandsList.run([]))
    expect(error?.message).to.contain('No hub is assigned')
  })

  it('lists brands in a table', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockBrands([brandWithTone, brandNoTone])

    const {stdout} = await captureOutput(async () => BrandsList.run([]))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌────────────────────────────┬────────────────────────┬────────────────────┬──────────┬────────────────────┐
        │             ID             │         Label          │     Brand name     │  Locale  │        Tone        │
        ├────────────────────────────┼────────────────────────┼────────────────────┼──────────┼────────────────────┤
        │ brand-1                    │ Acme Voice             │ Acme               │ en_GB    │ Friendly           │
        ├────────────────────────────┼────────────────────────┼────────────────────┼──────────┼────────────────────┤
        │ brand-2                    │ Minimal Voice          │                    │ en_US    │                    │
        └────────────────────────────┴────────────────────────┴────────────────────┴──────────┴────────────────────┘
      "
    `)
  })

  it('shows a message when there are no brands', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockBrands([])

    const {stdout} = await captureOutput(async () => BrandsList.run([]))
    expect(stdout).toMatchInlineSnapshot(`
      "No brands found.
      "
    `)
  })

  it('returns the brands as JSON, including nested arrays', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockBrands([brandWithTone])

    const {result} = await captureOutput<Brand[]>(async () => BrandsList.run(['--json']))

    expect(result).to.deep.equal([brandWithTone])
  })
})
