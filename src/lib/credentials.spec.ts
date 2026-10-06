import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {homedir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {
  addProfile,
  addProfileWebhook,
  type CredentialsFile,
  getCredentialsPath,
  getDefaultProfile,
  getProfile,
  isValidProfileName,
  listProfiles,
  PROFILE_NAME_PATTERN,
  profileExists,
  readCredentials,
  removeProfile,
  removeProfileWebhook,
  setDefaultProfile,
  setProfileHub,
} from './credentials.js'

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
const mkdirMock = vi.mocked(mkdir)

const expectedPath = path.join(homedir(), '.amplience', 'workforce', 'credentials.json')

function enoent(): Error & {code: string} {
  const error = new Error('ENOENT') as Error & {code: string}
  error.code = 'ENOENT'
  return error
}

/**
 * Make readFile resolve with the given credentials file contents.
 */
function stubStoredCredentials(credentials: CredentialsFile): void {
  readFileMock.mockResolvedValue(`${JSON.stringify(credentials, null, 2)}\n`)
}

/**
 * Make readFile reject with an ENOENT error, simulating a missing file.
 */
function stubMissingFile(): void {
  readFileMock.mockRejectedValue(enoent())
}

/**
 * Parse the credentials object that was passed to the most recent writeFile
 * call, so assertions can be made without re-reading via the module utilities.
 */
function lastWrittenCredentials(): CredentialsFile {
  expect(writeFileMock).toHaveBeenCalled()
  const lastCall = writeFileMock.mock.calls.at(-1)!
  return JSON.parse(lastCall[1] as string) as CredentialsFile
}

describe('credentials', () => {
  beforeEach(() => {
    readFileMock.mockReset()
    writeFileMock.mockReset()
    mkdirMock.mockReset()
    // eslint-disable-next-line unicorn/no-useless-undefined
    mkdirMock.mockResolvedValue(undefined)
    // eslint-disable-next-line unicorn/no-useless-undefined
    writeFileMock.mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  describe('isValidProfileName', () => {
    it('accepts lowercase kebab-case slugs', () => {
      expect(isValidProfileName('dev')).toBe(true)
      expect(isValidProfileName('staging-eu')).toBe(true)
      expect(isValidProfileName('a1-b2-c3')).toBe(true)
    })

    it('rejects names with uppercase, spaces, or invalid separators', () => {
      expect(isValidProfileName('Dev')).toBe(false)
      expect(isValidProfileName('staging eu')).toBe(false)
      expect(isValidProfileName('-leading')).toBe(false)
      expect(isValidProfileName('trailing-')).toBe(false)
      expect(isValidProfileName('double--hyphen')).toBe(false)
      expect(isValidProfileName('')).toBe(false)
      expect(isValidProfileName('under_score')).toBe(false)
    })

    it('uses PROFILE_NAME_PATTERN', () => {
      expect(PROFILE_NAME_PATTERN.test('dev')).toBe(true)
      expect(PROFILE_NAME_PATTERN.test('Dev')).toBe(false)
    })
  })

  describe('getCredentialsPath', () => {
    it('returns the credentials file path under the home directory', () => {
      expect(getCredentialsPath()).toBe(expectedPath)
    })
  })

  describe('readCredentials', () => {
    it('reads and parses the credentials file', async () => {
      readFileMock.mockResolvedValue(JSON.stringify({default: 'dev', profiles: {dev: {token: 'abc'}}}))

      const credentials = await readCredentials()

      expect(readFileMock).toHaveBeenCalledWith(expectedPath, 'utf8')
      expect(credentials).toEqual({default: 'dev', profiles: {dev: {token: 'abc'}}})
    })

    it('defaults profiles to an empty object when absent', async () => {
      readFileMock.mockResolvedValue(JSON.stringify({default: 'dev'}))

      const credentials = await readCredentials()

      expect(credentials).toEqual({default: 'dev', profiles: {}})
    })

    it('returns empty credentials when the file does not exist', async () => {
      readFileMock.mockRejectedValue(enoent())

      const credentials = await readCredentials()

      expect(credentials).toEqual({profiles: {}})
    })

    it('rethrows errors that are not ENOENT', async () => {
      const error = new Error('permission denied') as Error & {code: string}
      error.code = 'EACCES'
      readFileMock.mockRejectedValue(error)

      await expect(readCredentials()).rejects.toThrow('permission denied')
    })
  })

  describe('profileExists', () => {
    it('returns true when the profile is present', async () => {
      stubStoredCredentials({profiles: {dev: {token: 'abc'}}})

      expect(await profileExists('dev')).toBe(true)
    })

    it('returns false when the profile is absent', async () => {
      stubStoredCredentials({profiles: {dev: {token: 'abc'}}})

      expect(await profileExists('prod')).toBe(false)
    })

    it('returns false when the file does not exist', async () => {
      stubMissingFile()

      expect(await profileExists('dev')).toBe(false)
    })
  })

  describe('getProfile', () => {
    it('returns the matching profile', async () => {
      stubStoredCredentials({profiles: {dev: {hubId: 'hub-1', token: 'abc'}}})

      expect(await getProfile('dev')).toEqual({hubId: 'hub-1', token: 'abc'})
    })

    it('returns undefined when the profile is absent', async () => {
      stubStoredCredentials({profiles: {dev: {token: 'abc'}}})

      expect(await getProfile('prod')).toBeUndefined()
    })
  })

  describe('listProfiles', () => {
    it('returns profile names sorted alphabetically', async () => {
      stubStoredCredentials({profiles: {alpha: {token: 'a'}, beta: {token: 'b'}, gamma: {token: 'g'}}})

      expect(await listProfiles()).toEqual(['alpha', 'beta', 'gamma'])
    })

    it('returns an empty array when there are no profiles', async () => {
      stubMissingFile()

      expect(await listProfiles()).toEqual([])
    })
  })

  describe('getDefaultProfile', () => {
    it('returns the default when it refers to an existing profile', async () => {
      stubStoredCredentials({default: 'dev', profiles: {dev: {token: 'abc'}}})

      expect(await getDefaultProfile()).toBe('dev')
    })

    it('returns undefined when no default is set', async () => {
      stubStoredCredentials({profiles: {dev: {token: 'abc'}}})

      expect(await getDefaultProfile()).toBeUndefined()
    })

    it('returns undefined when the default refers to a missing profile', async () => {
      stubStoredCredentials({default: 'prod', profiles: {dev: {token: 'abc'}}})

      expect(await getDefaultProfile()).toBeUndefined()
    })
  })

  describe('setDefaultProfile', () => {
    it('writes the default profile to the credentials file', async () => {
      stubStoredCredentials({profiles: {dev: {token: 'abc'}, prod: {token: 'xyz'}}})

      await setDefaultProfile('prod')

      const written = lastWrittenCredentials()
      expect(written.default).toBe('prod')
      expect(written.profiles).toEqual({dev: {token: 'abc'}, prod: {token: 'xyz'}})
    })

    it('throws when the profile does not exist', async () => {
      stubStoredCredentials({profiles: {dev: {token: 'abc'}}})

      await expect(setDefaultProfile('prod')).rejects.toThrow('Profile "prod" does not exist')
      expect(writeFileMock).not.toHaveBeenCalled()
    })
  })

  describe('setProfileHub', () => {
    it('assigns the hub id to the profile and persists it', async () => {
      stubStoredCredentials({profiles: {dev: {token: 'abc'}}})

      await setProfileHub('dev', 'hub-42')

      const written = lastWrittenCredentials()
      expect(written.profiles.dev).toEqual({hubId: 'hub-42', token: 'abc'})
    })

    it('throws when the profile does not exist', async () => {
      stubStoredCredentials({profiles: {dev: {token: 'abc'}}})

      await expect(setProfileHub('prod', 'hub-42')).rejects.toThrow('Profile "prod" does not exist')
      expect(writeFileMock).not.toHaveBeenCalled()
    })
  })

  describe('profile webhooks', () => {
    it('adds a webhook while preserving the profile fields', async () => {
      stubStoredCredentials({default: 'dev', profiles: {dev: {hubId: 'hub-1', token: 'abc'}}})

      await addProfileWebhook('dev', 'orders', {
        id: 'webhook-1',
        limitPerHour: 100,
        maxConcurrency: 10,
        secret: 'secret',
      })

      const written = lastWrittenCredentials()
      expect(written).toEqual({
        default: 'dev',
        profiles: {
          dev: {
            hubId: 'hub-1',
            token: 'abc',
            webhooks: {orders: {id: 'webhook-1', limitPerHour: 100, maxConcurrency: 10, secret: 'secret'}},
          },
        },
      })
    })

    it('rejects a duplicate webhook name', async () => {
      stubStoredCredentials({
        profiles: {dev: {token: 'abc', webhooks: {orders: {id: 'webhook-1', limitPerHour: 100, maxConcurrency: 10}}}},
      })

      await expect(
        addProfileWebhook('dev', 'orders', {id: 'webhook-2', limitPerHour: 50, maxConcurrency: 5}),
      ).rejects.toThrow('Webhook "orders" already exists on profile "dev"')
      expect(writeFileMock).not.toHaveBeenCalled()
    })

    it('removes a webhook from a profile', async () => {
      stubStoredCredentials({
        profiles: {dev: {token: 'abc', webhooks: {orders: {id: 'webhook-1', limitPerHour: 100, maxConcurrency: 10}}}},
      })

      await removeProfileWebhook('dev', 'orders')

      expect(lastWrittenCredentials().profiles.dev).toEqual({token: 'abc', webhooks: {}})
    })

    it('rejects removing a missing webhook', async () => {
      stubStoredCredentials({profiles: {dev: {token: 'abc'}}})

      await expect(removeProfileWebhook('dev', 'orders')).rejects.toThrow(
        'Webhook "orders" does not exist on profile "dev"',
      )
      expect(writeFileMock).not.toHaveBeenCalled()
    })
  })

  describe('addProfile', () => {
    it('adds a profile and sets it as default when it is the first one', async () => {
      stubMissingFile()

      await addProfile('dev', {token: 'abc'})

      const written = lastWrittenCredentials()
      expect(written.default).toBe('dev')
      expect(written.profiles).toEqual({dev: {token: 'abc'}})
    })

    it('adds a profile without changing the default when others exist', async () => {
      stubStoredCredentials({default: 'dev', profiles: {dev: {token: 'abc'}}})

      await addProfile('prod', {hubId: 'hub-9', token: 'xyz'})

      const written = lastWrittenCredentials()
      expect(written.default).toBe('dev')
      expect(written.profiles).toEqual({dev: {token: 'abc'}, prod: {hubId: 'hub-9', token: 'xyz'}})
    })

    it('creates the credentials directory with restrictive permissions', async () => {
      stubMissingFile()

      await addProfile('dev', {token: 'abc'})

      expect(mkdirMock).toHaveBeenCalledWith(path.dirname(expectedPath), {mode: 0o700, recursive: true})
      expect(writeFileMock).toHaveBeenCalledWith(expectedPath, expect.any(String), {mode: 0o600})
    })

    it('throws when a profile with the same name already exists', async () => {
      stubStoredCredentials({profiles: {dev: {token: 'abc'}}})

      await expect(addProfile('dev', {token: 'new'})).rejects.toThrow('Profile "dev" already exists')
      expect(writeFileMock).not.toHaveBeenCalled()
    })
  })

  describe('removeProfile', () => {
    it('removes the profile from the credentials file', async () => {
      stubStoredCredentials({profiles: {dev: {token: 'abc'}, prod: {token: 'xyz'}}})

      await removeProfile('dev')

      const written = lastWrittenCredentials()
      expect(written.profiles).toEqual({prod: {token: 'xyz'}})
    })

    it('clears the default when the removed profile was the default', async () => {
      stubStoredCredentials({default: 'dev', profiles: {dev: {token: 'abc'}, prod: {token: 'xyz'}}})

      await removeProfile('dev')

      const written = lastWrittenCredentials()
      expect(written.default).toBeUndefined()
      expect(written.profiles).toEqual({prod: {token: 'xyz'}})
    })

    it('leaves the default untouched when removing a different profile', async () => {
      stubStoredCredentials({default: 'prod', profiles: {dev: {token: 'abc'}, prod: {token: 'xyz'}}})

      await removeProfile('dev')

      const written = lastWrittenCredentials()
      expect(written.default).toBe('prod')
      expect(written.profiles).toEqual({prod: {token: 'xyz'}})
    })

    it('throws when the profile does not exist', async () => {
      stubStoredCredentials({profiles: {dev: {token: 'abc'}}})

      await expect(removeProfile('prod')).rejects.toThrow('Profile "prod" does not exist')
      expect(writeFileMock).not.toHaveBeenCalled()
    })
  })
})
