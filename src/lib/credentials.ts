import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {homedir} from 'node:os'
import path from 'node:path'

import {deleteToken, getToken, setToken} from './keychain.js'

/**
 * Where a profile's token is stored. `file` keeps the token in the credentials
 * file (the default and original behaviour); `keychain` keeps it in the OS
 * keychain and omits it from the file.
 */
export type TokenStorage = 'file' | 'keychain'

/**
 * A profile as persisted in the credentials file. The token is only present for
 * file-backed profiles; keychain-backed profiles store the secret in the OS
 * keychain instead. A missing `tokenStorage` means `file` for backward
 * compatibility with profiles created before keychain support existed.
 */
export type StoredProfile = {
  hubId?: string
  token?: string
  tokenStorage?: TokenStorage
}

/**
 * A profile with its token resolved from wherever it is stored. This is the
 * shape commands consume, so `token` is always present.
 */
export type Profile = {
  hubId?: string
  token: string
}

/**
 * Options for creating a new profile.
 */
export type AddProfileOptions = {
  hubId?: string
  token: string
  useKeychain?: boolean
}

export type CredentialsFile = {
  default?: string
  profiles: Record<string, StoredProfile>
}

const CREDENTIALS_DIR = path.join('.amplience', 'workforce')
const CREDENTIALS_FILE = 'credentials.json'

/**
 * Profile names must be kebab-case slugs: lowercase letters and numbers
 * separated by single hyphens (e.g. `dev`, `staging-eu`). This keeps names
 * human readable while remaining safe to pass around programmatically.
 */
export const PROFILE_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/**
 * Whether the given name is a valid profile name (kebab-case slug).
 */
export function isValidProfileName(name: string): boolean {
  return PROFILE_NAME_PATTERN.test(name)
}

/**
 * Absolute path to the credentials file in the user's home directory.
 */
export function getCredentialsPath(): string {
  return path.join(homedir(), CREDENTIALS_DIR, CREDENTIALS_FILE)
}

/**
 * Read and parse the credentials file. Returns an empty credentials object if
 * the file does not yet exist.
 */
export async function readCredentials(): Promise<CredentialsFile> {
  try {
    const contents = await readFile(getCredentialsPath(), 'utf8')
    const parsed = JSON.parse(contents) as Partial<CredentialsFile>
    return {default: parsed.default, profiles: parsed.profiles ?? {}}
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return {profiles: {}}
    }

    throw error
  }
}

/**
 * Whether a profile with the given name already exists.
 */
export async function profileExists(name: string): Promise<boolean> {
  const credentials = await readCredentials()
  return Object.hasOwn(credentials.profiles, name)
}

/**
 * Read a single profile by name with its token resolved, or `undefined` if it
 * does not exist. For keychain-backed profiles the token is fetched from the OS
 * keychain; throws a descriptive error if it cannot be retrieved.
 */
export async function getProfile(name: string): Promise<Profile | undefined> {
  const credentials = await readCredentials()
  const stored = credentials.profiles[name]

  if (stored === undefined) {
    return undefined
  }

  if (stored.tokenStorage === 'keychain') {
    let token: null | string
    try {
      token = await getToken(name)
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      throw new Error(`Could not read the token for profile "${name}" from the OS keychain: ${reason}`)
    }

    if (token === null) {
      throw new Error(`No token is stored in the OS keychain for profile "${name}".`)
    }

    return {hubId: stored.hubId, token}
  }

  return {hubId: stored.hubId, token: stored.token ?? ''}
}

/**
 * List the names of all stored profiles, sorted alphabetically.
 */
export async function listProfiles(): Promise<string[]> {
  const credentials = await readCredentials()
  return Object.keys(credentials.profiles).sort()
}

/**
 * Name of the default profile, or `undefined` if no default is set or the
 * stored default no longer refers to an existing profile.
 */
export async function getDefaultProfile(): Promise<string | undefined> {
  const credentials = await readCredentials()
  if (credentials.default !== undefined && Object.hasOwn(credentials.profiles, credentials.default)) {
    return credentials.default
  }

  return undefined
}

/**
 * Set the default profile used when a command does not specify one. Throws if no
 * profile with the given name exists.
 */
export async function setDefaultProfile(name: string): Promise<void> {
  const credentials = await readCredentials()

  if (!Object.hasOwn(credentials.profiles, name)) {
    throw new Error(`Profile "${name}" does not exist`)
  }

  credentials.default = name

  await writeCredentials(credentials)
}

/**
 * Assign an Amplience hub to an existing profile. Throws if no profile with the
 * given name exists.
 */
export async function setProfileHub(name: string, hubId: string): Promise<void> {
  const credentials = await readCredentials()

  if (!Object.hasOwn(credentials.profiles, name)) {
    throw new Error(`Profile "${name}" does not exist`)
  }

  credentials.profiles[name].hubId = hubId

  await writeCredentials(credentials)
}

/**
 * Add a new profile to the credentials file. Throws if a profile with the same
 * name already exists. The credentials directory and file are created with
 * restrictive permissions because they may store a long-lived secret.
 *
 * When `useKeychain` is set the token is written to the OS keychain and omitted
 * from the credentials file. If storing the token in the keychain fails, the
 * profile is not written so no orphaned entry is left behind.
 */
export async function addProfile(name: string, options: AddProfileOptions): Promise<void> {
  const credentials = await readCredentials()

  if (Object.hasOwn(credentials.profiles, name)) {
    throw new Error(`Profile "${name}" already exists`)
  }

  const {hubId, token, useKeychain} = options

  let stored: StoredProfile
  if (useKeychain) {
    await setToken(name, token)
    stored = hubId === undefined ? {tokenStorage: 'keychain'} : {hubId, tokenStorage: 'keychain'}
  } else {
    stored = hubId === undefined ? {token} : {hubId, token}
  }

  const isFirstProfile = Object.keys(credentials.profiles).length === 0

  credentials.profiles[name] = stored

  if (isFirstProfile) {
    credentials.default = name
  }

  await writeCredentials(credentials)
}

/**
 * Remove a profile from the credentials file. Throws if no profile with the
 * given name exists.
 */
export async function removeProfile(name: string): Promise<void> {
  const credentials = await readCredentials()

  if (!Object.hasOwn(credentials.profiles, name)) {
    throw new Error(`Profile "${name}" does not exist`)
  }

  const stored = credentials.profiles[name]

  if (stored.tokenStorage === 'keychain') {
    // Best-effort cleanup: never block removal of the profile because the
    // keychain entry could not be deleted.
    try {
      await deleteToken(name)
    } catch {
      // ignore keychain cleanup failures
    }
  }

  delete credentials.profiles[name]

  if (credentials.default === name) {
    delete credentials.default
  }

  await writeCredentials(credentials)
}

/**
 * Persist the credentials file with restrictive permissions because it stores a
 * long-lived secret.
 */
async function writeCredentials(credentials: CredentialsFile): Promise<void> {
  const filePath = getCredentialsPath()
  await mkdir(path.dirname(filePath), {mode: 0o700, recursive: true})
  await writeFile(filePath, `${JSON.stringify(credentials, null, 2)}\n`, {mode: 0o600})
}
