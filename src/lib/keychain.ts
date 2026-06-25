/**
 * The service name under which all workforce-cli secrets are stored in the OS
 * keychain. Each profile's token is stored as a separate account under this
 * service (account = profile name).
 */
export const KEYCHAIN_SERVICE = 'workforce-cli'

/**
 * The subset of the `@github/keytar` API that this CLI uses. `@github/keytar` is
 * a native module declared as an optional dependency, so it may be absent or
 * fail to load on unsupported platforms.
 */
type Keytar = {
  deletePassword(service: string, account: string): Promise<boolean>
  getPassword(service: string, account: string): Promise<null | string>
  setPassword(service: string, account: string, password: string): Promise<void>
}

let keytarModule: Keytar | null | undefined

/**
 * Lazily and safely load the optional `@github/keytar` native module. Returns
 * `null` when the module is not installed or fails to load (e.g. an unsupported
 * platform or a missing `libsecret` on Linux). The result is cached so the
 * import is only attempted once per process.
 */
async function loadKeytar(): Promise<Keytar | null> {
  if (keytarModule !== undefined) {
    return keytarModule
  }

  try {
    const imported = (await import('@github/keytar')) as Partial<Keytar> & {default?: Keytar}
    // `@github/keytar` is a CommonJS module: under ESM interop its functions are
    // exposed both as named exports and on `default`. Prefer the named exports
    // and fall back to `default` for environments that only provide the latter.
    keytarModule = typeof imported.setPassword === 'function' ? (imported as Keytar) : (imported.default ?? null)
  } catch {
    keytarModule = null
  }

  return keytarModule
}

/**
 * Whether the OS keychain is available for storing secrets on this machine.
 */
export async function isKeychainAvailable(): Promise<boolean> {
  return (await loadKeytar()) !== null
}

/**
 * Load the keychain module or throw a descriptive error when it is unavailable.
 */
async function requireKeytar(): Promise<Keytar> {
  const keytar = await loadKeytar()

  if (keytar === null) {
    throw new Error('The OS keychain is not available on this system.')
  }

  return keytar
}

/**
 * Store a profile's token in the OS keychain, replacing any existing entry.
 * Throws if the keychain is unavailable.
 */
export async function setToken(profileName: string, token: string): Promise<void> {
  const keytar = await requireKeytar()
  await keytar.setPassword(KEYCHAIN_SERVICE, profileName, token)
}

/**
 * Retrieve a profile's token from the OS keychain, or `null` if no entry exists.
 * Throws if the keychain is unavailable.
 */
export async function getToken(profileName: string): Promise<null | string> {
  const keytar = await requireKeytar()
  return keytar.getPassword(KEYCHAIN_SERVICE, profileName)
}

/**
 * Delete a profile's token from the OS keychain. Returns `true` if an entry was
 * removed, or `false` if none existed. Throws if the keychain is unavailable.
 */
export async function deleteToken(profileName: string): Promise<boolean> {
  const keytar = await requireKeytar()
  return keytar.deletePassword(KEYCHAIN_SERVICE, profileName)
}
