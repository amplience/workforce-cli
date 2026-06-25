import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

const setPassword = vi.fn()
const getPassword = vi.fn()
const deletePassword = vi.fn()

/**
 * Load a fresh copy of the keychain module with `@github/keytar` mocked as an
 * available native module backed by the shared vi.fn() spies.
 */
async function importWithKeytar(): Promise<typeof import('./keychain.js')> {
  vi.doMock('@github/keytar', () => ({deletePassword, getPassword, setPassword}))
  return import('./keychain.js')
}

/**
 * Load a fresh copy of the keychain module with `@github/keytar` failing to
 * load, simulating an unsupported platform or a missing native binding.
 */
async function importWithoutKeytar(): Promise<typeof import('./keychain.js')> {
  vi.doMock('@github/keytar', () => {
    throw new Error('Cannot find module')
  })
  return import('./keychain.js')
}

describe('keychain', () => {
  beforeEach(() => {
    vi.resetModules()
    setPassword.mockReset()
    getPassword.mockReset()
    deletePassword.mockReset()
  })

  afterEach(() => {
    vi.doUnmock('@github/keytar')
  })

  describe('when the native module is available', () => {
    it('reports the keychain as available', async () => {
      const keychain = await importWithKeytar()
      expect(await keychain.isKeychainAvailable()).toBe(true)
    })

    it('stores a token under the service and profile name', async () => {
      const keychain = await importWithKeytar()
      await keychain.setToken('dev', 'secret-token')
      expect(setPassword).toHaveBeenCalledWith(keychain.KEYCHAIN_SERVICE, 'dev', 'secret-token')
    })

    it('retrieves a stored token', async () => {
      getPassword.mockResolvedValue('secret-token')
      const keychain = await importWithKeytar()
      const token = await keychain.getToken('dev')
      expect(getPassword).toHaveBeenCalledWith(keychain.KEYCHAIN_SERVICE, 'dev')
      expect(token).toBe('secret-token')
    })

    it('returns null when no token is stored', async () => {
      getPassword.mockResolvedValue(null)
      const keychain = await importWithKeytar()
      expect(await keychain.getToken('dev')).toBeNull()
    })

    it('deletes a stored token', async () => {
      deletePassword.mockResolvedValue(true)
      const keychain = await importWithKeytar()
      const removed = await keychain.deleteToken('dev')
      expect(deletePassword).toHaveBeenCalledWith(keychain.KEYCHAIN_SERVICE, 'dev')
      expect(removed).toBe(true)
    })
  })

  describe('when the native module is unavailable', () => {
    it('reports the keychain as unavailable', async () => {
      const keychain = await importWithoutKeytar()
      expect(await keychain.isKeychainAvailable()).toBe(false)
    })

    it('throws a descriptive error when storing a token', async () => {
      const keychain = await importWithoutKeytar()
      await expect(keychain.setToken('dev', 'secret-token')).rejects.toThrow('OS keychain is not available')
    })

    it('throws a descriptive error when retrieving a token', async () => {
      const keychain = await importWithoutKeytar()
      await expect(keychain.getToken('dev')).rejects.toThrow('OS keychain is not available')
    })

    it('throws a descriptive error when deleting a token', async () => {
      const keychain = await importWithoutKeytar()
      await expect(keychain.deleteToken('dev')).rejects.toThrow('OS keychain is not available')
    })
  })
})
