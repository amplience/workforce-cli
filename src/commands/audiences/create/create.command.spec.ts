import {captureOutput} from '@oclif/test'
import {readFile, stat, writeFile} from 'node:fs/promises'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {Audience} from '../../../types/audiences.js'

import {confirm, input} from '../../../lib/prompts.js'
import AudiencesCreate from './create.command.js'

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

const created: Audience = {
  ageRangeMax: 30,
  ageRangeMin: 18,
  description: null,
  gender: 'female',
  id: 'aud-new',
  label: 'Young adults',
}

function mockCreatedAudience(audience: Audience): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      json: async () => ({data: {createContentGenerationAudience: audience}}),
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

describe('audiences create', () => {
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
    const {error} = await captureOutput(async () =>
      AudiencesCreate.run(['--label', 'A', '--age-range-min', '18', '--age-range-max', '30', '--gender', 'female']),
    )
    expect(error?.message).to.contain('No default profile is set')
  })

  it('creates an audience from flags and sends the flag values as the input', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedAudience(created)

    await captureOutput(async () =>
      AudiencesCreate.run([
        '--label',
        'Young adults',
        '--age-range-min',
        '18',
        '--age-range-max',
        '30',
        '--gender',
        'female',
      ]),
    )

    expect(inputMock).not.toHaveBeenCalled()
    expect(requestInput()).to.deep.equal({
      ageRangeMax: 30,
      ageRangeMin: 18,
      cmsHubId: 'hub-123',
      gender: 'female',
      label: 'Young adults',
    })
  })

  it('includes description in the input when provided', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedAudience(created)

    await captureOutput(async () =>
      AudiencesCreate.run([
        '--label',
        'Young adults',
        '--age-range-min',
        '18',
        '--age-range-max',
        '30',
        '--gender',
        'female',
        '--description',
        'Fashion-forward',
      ]),
    )

    expect(requestInput()).to.include({description: 'Fashion-forward'})
  })

  it('creates an audience from a --file body', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedAudience(created)

    const file = JSON.stringify({
      ageRangeMax: 30,
      ageRangeMin: 18,
      description: 'From file',
      gender: 'female',
      label: 'Young adults',
    })

    await captureOutput(async () => AudiencesCreate.run(['--file', file]))

    expect(requestInput()).to.deep.equal({
      ageRangeMax: 30,
      ageRangeMin: 18,
      cmsHubId: 'hub-123',
      description: 'From file',
      gender: 'female',
      label: 'Young adults',
    })
  })

  it('errors when a --file body is missing the age range', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedAudience(created)

    const file = JSON.stringify({gender: 'female', label: 'Young adults'})

    const {error} = await captureOutput(async () => AudiencesCreate.run(['--file', file]))
    expect(error?.message).to.contain('"ageRangeMin" and "ageRangeMax" whole numbers')
  })

  it('prompts for required values when flags are omitted', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedAudience(created)

    inputMock
      .mockResolvedValueOnce('Young adults')
      .mockResolvedValueOnce('18')
      .mockResolvedValueOnce('30')
      .mockResolvedValueOnce('female')

    await captureOutput(async () => AudiencesCreate.run([]))

    expect(inputMock).toHaveBeenCalledTimes(4)
    expect(requestInput()).to.deep.equal({
      ageRangeMax: 30,
      ageRangeMin: 18,
      cmsHubId: 'hub-123',
      gender: 'female',
      label: 'Young adults',
    })
  })

  it('errors when a prompted age is not a whole number', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedAudience(created)

    inputMock.mockResolvedValueOnce('Young adults').mockResolvedValueOnce('not-a-number')

    const {error} = await captureOutput(async () => AudiencesCreate.run([]))
    expect(error?.message).to.contain('Min age must be a whole number')
  })

  it('aborts when the user declines the confirmation', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedAudience(created)
    confirmMock.mockResolvedValue(false)

    const {error} = await captureOutput(async () =>
      AudiencesCreate.run([
        '--label',
        'Young adults',
        '--age-range-min',
        '18',
        '--age-range-max',
        '30',
        '--gender',
        'female',
      ]),
    )

    expect(error?.message).to.contain('Aborted')
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('returns the created audience as JSON', async () => {
    storedProfiles = JSON.stringify({default: 'dev', profiles: {dev: {hubId: 'hub-123', token: 'abc123'}}})
    mockCreatedAudience(created)

    const {result} = await captureOutput<Audience>(async () =>
      AudiencesCreate.run([
        '--label',
        'Young adults',
        '--age-range-min',
        '18',
        '--age-range-max',
        '30',
        '--gender',
        'female',
        '--json',
      ]),
    )

    expect(result?.id).to.equal('aud-new')
  })
})
