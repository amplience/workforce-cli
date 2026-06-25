import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {homedir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {
  addProfile,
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
  setDefaultProfile,
  setProfileHub,
} from './credentials.js'
import {deleteToken, getToken, setToken} from './keychain.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    mkdir: vi.fn(),
    readFile: vi.fn(),
    writeFile: vi.fn(),
  }
})

vi.mock('./keychain.js', () => ({
  deleteToken: vi.fn(),
  getToken: vi.fn(),
  setToken: vi.fn(),
}))

const readFileMock = vi.mocked(readFile)
const writeFileMock = vi.mocked(writeFile)
const mkdirMock = vi.mocked(mkdir)
const getTokenMock = vi.mocked(getToken)
const setTokenMock = vi.mocked(setToken)
const deleteTokenMock = vi.mocked(deleteToken)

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
    getTokenMock.mockReset()
    setTokenMock.mockReset()
    deleteTokenMock.mockReset()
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

    it('resolves a keychain-backed token from the OS keychain', async () => {
      stubStoredCredentials({profiles: {dev: {hubId: 'hub-1', tokenStorage: 'keychain'}}})
      getTokenMock.mockResolvedValue('secret')

      expect(await getProfile('dev')).toEqual({hubId: 'hub-1', token: 'secret'})
      expect(getTokenMock).toHaveBeenCalledWith('dev')
    })

    it('throws when a keychain-backed token is missing from the keychain', async () => {
      stubStoredCredentials({profiles: {dev: {tokenStorage: 'keychain'}}})
      getTokenMock.mockResolvedValue(null)

      await expect(getProfile('dev')).rejects.toThrow('No token is stored in the OS keychain for profile "dev".')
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

    it('stores the token in the keychain and omits it from the file when useKeychain is set', async () => {
      stubMissingFile()

      await addProfile('dev', {token: 'abc', useKeychain: true})

      expect(setTokenMock).toHaveBeenCalledWith('dev', 'abc')
      const written = lastWrittenCredentials()
      expect(written.profiles).toEqual({dev: {tokenStorage: 'keychain'}})
    })

    it('includes the hub for a keychain-backed profile', async () => {
      stubStoredCredentials({default: 'dev', profiles: {dev: {token: 'abc'}}})

      await addProfile('prod', {hubId: 'hub-9', token: 'xyz', useKeychain: true})

      const written = lastWrittenCredentials()
      expect(written.profiles.prod).toEqual({hubId: 'hub-9', tokenStorage: 'keychain'})
    })

    it('does not write the profile when storing the token in the keychain fails', async () => {
      stubMissingFile()
      setTokenMock.mockRejectedValue(new Error('keychain locked'))

      await expect(addProfile('dev', {token: 'abc', useKeychain: true})).rejects.toThrow('keychain locked')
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

    it('deletes the keychain entry for a keychain-backed profile', async () => {
      stubStoredCredentials({profiles: {dev: {tokenStorage: 'keychain'}, prod: {token: 'xyz'}}})

      await removeProfile('dev')

      expect(deleteTokenMock).toHaveBeenCalledWith('dev')
      const written = lastWrittenCredentials()
      expect(written.profiles).toEqual({prod: {token: 'xyz'}})
    })

    it('does not touch the keychain for a file-backed profile', async () => {
      stubStoredCredentials({profiles: {dev: {token: 'abc'}}})

      await removeProfile('dev')

      expect(deleteTokenMock).not.toHaveBeenCalled()
    })

    it('still removes the profile when keychain cleanup fails', async () => {
      stubStoredCredentials({profiles: {dev: {tokenStorage: 'keychain'}}})
      deleteTokenMock.mockRejectedValue(new Error('keychain locked'))

      await removeProfile('dev')

      const written = lastWrittenCredentials()
      expect(written.profiles).toEqual({})
    })
  })
})
