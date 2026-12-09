/**
 * Shared layer: the complete environment the CLI under test runs in, used by SDK tests and the agent runner alike.
 *
 * `startFakeEnvironment()` starts the mock GraphQL server (./mock-server.ts) and creates a throwaway home
 * directory holding `credentials.json` (./profiles.ts). It returns `env` (`GRAPHQL_ENDPOINT`, `FAKE_API_URL`,
 * `HOME`, `USERPROFILE`) to pass to the terminal, plus the operations a spec needs: `use` (register mocks),
 * `requests` (what the CLI sent), `addProfile`/`removeProfile`/`setDefaultProfile`, `reset` and `stop`.
 *
 * It has no data of its own; mocks come from e2e/mocks. The optional `control` option lets the agent runner
 * (e2e/agent-runner) serve the same operations over HTTP without this file depending on it.
 */
import type {RequestHandler} from 'msw'

import {mkdtemp, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'

import {type ControlHandler, type LoggedRequest, type RequestFilter, startMockServer} from './mock-server.js'
import {BASELINE_PROFILES, createProfileStore, type FakeProfile, type ProfileBaseline} from './profiles.js'

export type FakeEnvironmentOptions = {
  /** Serves `/__control/*` requests, given the environment they operate on. Used by the agent runner. */
  control?: (environment: FakeEnvironment) => ControlHandler
  /** Port for the mock API. Defaults to any free port. */
  port?: number
  /** Replaces the baseline profile (`e2e` on `hub-1`, token `fake-token`). */
  profiles?: ProfileBaseline
}

export type FakeEnvironment = {
  addProfile: (name: string, profile: FakeProfile, options?: {default?: boolean}) => Promise<void>
  /** Environment variables that point the CLI at the mock API and the throwaway home directory. */
  env: Record<string, string>
  home: string
  removeProfile: (name: string) => Promise<void>
  requests: (filter?: RequestFilter) => LoggedRequest[]
  /** Drops every mock, clears the request log and restores the baseline profiles. */
  reset: () => Promise<void>
  setDefaultProfile: (name: string) => Promise<void>
  stop: () => Promise<void>
  /** Registers mocks ahead of any already registered, so the latest registration wins. */
  use: (...handlers: RequestHandler[]) => void
}

export async function startFakeEnvironment(options: FakeEnvironmentOptions = {}): Promise<FakeEnvironment> {
  const baseline = options.profiles ?? BASELINE_PROFILES

  // The CLI reads credentials from the home directory, so point it at a throwaway one.
  const home = await mkdtemp(path.join(tmpdir(), 'workforce-cli-e2e-'))
  const profiles = createProfileStore(home, baseline)
  await profiles.reset()

  // The control handler operates on the finished environment, so bind it once that exists.
  let control: ControlHandler = async () => undefined
  const server = await startMockServer({control: (request) => control(request), port: options.port})

  const environment: FakeEnvironment = {
    addProfile: profiles.add,
    env: {
      FAKE_API_URL: server.url,
      GRAPHQL_ENDPOINT: `${server.url}/graphql`,
      HOME: home,
      USERPROFILE: home,
    },
    home,
    removeProfile: profiles.remove,
    requests: server.requests,
    async reset() {
      server.reset()
      await profiles.reset()
    },
    setDefaultProfile: profiles.setDefault,
    async stop() {
      await server.stop()
      await rm(home, {force: true, recursive: true})
    },
    use: server.use,
  }

  if (options.control) {
    control = options.control(environment)
  }

  return environment
}
