/**
 * Shared layer: the profiles the CLI under test sees, written to `<home>/.amplience/workforce/credentials.json`.
 *
 * The CLI re-reads that file on every run, so profiles can be added, removed or made default at any point
 * between commands. `reset()` restores the baseline (profile `e2e`, token `fake-token`, hub `hub-1`, default),
 * which is what the whoami spec and QA script rely on.
 */
import {mkdir, writeFile} from 'node:fs/promises'
import path from 'node:path'

export type FakeProfile = {
  hubId?: string
  token: string
  webhooks?: Record<string, {id: string; limitPerHour: number; secret?: string}>
}

export type ProfileStore = {
  add: (name: string, profile: FakeProfile, options?: {default?: boolean}) => Promise<void>
  remove: (name: string) => Promise<void>
  /** Restores the baseline profiles. */
  reset: () => Promise<void>
  setDefault: (name: string) => Promise<void>
}

export type ProfileBaseline = {
  default?: string
  profiles: Record<string, FakeProfile>
}

export const BASELINE_PROFILES: ProfileBaseline = {
  default: 'e2e',
  profiles: {e2e: {hubId: 'hub-1', token: 'fake-token'}},
}

export function createProfileStore(home: string, baseline: ProfileBaseline = BASELINE_PROFILES): ProfileStore {
  const credentialsFile = path.join(home, '.amplience', 'workforce', 'credentials.json')
  let state: ProfileBaseline = structuredClone(baseline)

  async function persist(): Promise<void> {
    await mkdir(path.dirname(credentialsFile), {recursive: true})
    await writeFile(credentialsFile, JSON.stringify(state))
  }

  function requireProfile(name: string): void {
    if (!(name in state.profiles)) {
      throw new Error(`Unknown profile "${name}"`)
    }
  }

  return {
    async add(name, profile, options = {}) {
      state.profiles[name] = profile
      if (options.default) state.default = name
      await persist()
    },
    async remove(name) {
      requireProfile(name)
      delete state.profiles[name]
      if (state.default === name) state.default = undefined
      await persist()
    },
    async reset() {
      state = structuredClone(baseline)
      await persist()
    },
    async setDefault(name) {
      requireProfile(name)
      state.default = name
      await persist()
    },
  }
}
