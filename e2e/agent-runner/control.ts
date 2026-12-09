/**
 * Agent layer: HTTP control endpoints for the mock environment.
 *
 * Tests configure the environment in code (`environment.use(...)`, `addProfile(...)`, `reset()`). A QA run
 * driven through the `tui-test` CLI cannot, because the environment is a separate background process
 * (`pnpm e2e:agent:env`). This exposes the same operations over `/__control/*` so the agent can call them with `curl`:
 *
 *   POST   /__control/use          {module, export, args}  register the handler(s) a factory in e2e/mocks returns
 *   POST   /__control/profiles     {name, token, hubId?, default?}
 *   DELETE /__control/profiles/<name>
 *   POST   /__control/reset        clear mocks and the log, restore the baseline profile
 *
 * The read-only `GET /__control/requests` (the request log) is served by the shared mock server itself, so specs
 * can use the same `curl` assertion. `use` calls the same factories the SDK tests import, so a QA run and the e2e
 * test generated from it use identical mocks. Only the loopback interface is served and only modules inside
 * e2e/mocks can be loaded.
 */
import path from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'

import type {FakeEnvironment} from '../support/fake-environment.js'
import type {ControlHandler} from '../support/mock-server.js'
import type {FakeProfile} from '../support/profiles.js'

type UseBody = {args?: unknown[]; export: string; module: string}
type ProfileBody = FakeProfile & {default?: boolean; name: string}

const mocksDirectory = fileURLToPath(new URL('../mocks', import.meta.url))

// Modules are limited to the mocks directory so the control endpoint cannot be used to load arbitrary code.
async function loadFactory(body: UseBody): Promise<(...args: unknown[]) => unknown> {
  const file = path.resolve(mocksDirectory, body.module)
  if (path.relative(mocksDirectory, file).startsWith('..')) {
    throw new Error(`Mock module "${body.module}" is outside ${mocksDirectory}`)
  }

  const loaded = (await import(pathToFileURL(file).href)) as Record<string, unknown>
  const factory = loaded[body.export]
  if (typeof factory !== 'function') {
    throw new TypeError(`"${body.export}" is not a function exported by ${body.module}`)
  }

  return factory as (...args: unknown[]) => unknown
}

export function createControlHandler(environment: FakeEnvironment): ControlHandler {
  return async ({body, method, path: route}) => {
    if (method === 'POST' && route === 'use') {
      const request = body as UseBody
      const factory = await loadFactory(request)
      const produced = factory(...(request.args ?? []))
      const handlers = (Array.isArray(produced) ? produced : [produced]) as Parameters<FakeEnvironment['use']>
      environment.use(...handlers)
      return {body: {registered: handlers.length}}
    }

    if (method === 'POST' && route === 'reset') {
      await environment.reset()
      return {}
    }

    if (method === 'POST' && route === 'profiles') {
      const {default: makeDefault, name, ...profile} = body as ProfileBody
      await environment.addProfile(name, profile, {default: makeDefault})
      return {}
    }

    if (method === 'DELETE' && route.startsWith('profiles/')) {
      await environment.removeProfile(decodeURIComponent(route.slice('profiles/'.length)))
      return {}
    }

    return undefined
  }
}
