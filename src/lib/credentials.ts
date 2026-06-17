import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {homedir} from 'node:os'
import path from 'node:path'

export type Profile = {
  token: string
}

export type CredentialsFile = {
  profiles: Record<string, Profile>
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
    return {profiles: parsed.profiles ?? {}}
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
 * List the names of all stored profiles, sorted alphabetically.
 */
export async function listProfiles(): Promise<string[]> {
  const credentials = await readCredentials()
  return Object.keys(credentials.profiles).sort()
}

/**
 * Add a new profile to the credentials file. Throws if a profile with the same
 * name already exists. The credentials directory and file are created with
 * restrictive permissions because they store a long-lived secret.
 */
export async function addProfile(name: string, profile: Profile): Promise<void> {
  const credentials = await readCredentials()

  if (Object.hasOwn(credentials.profiles, name)) {
    throw new Error(`Profile "${name}" already exists`)
  }

  credentials.profiles[name] = profile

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

  delete credentials.profiles[name]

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
