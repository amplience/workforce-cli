/**
 * Agent layer: starts the mock environment as a long-running process for `tui-test` CLI sessions (`pnpm e2e:agent:env`).
 *
 * The qa-runner skill runs it in the background and reads the `KEY=VALUE` lines it prints (`FAKE_API_URL`,
 * `GRAPHQL_ENDPOINT`, `HOME`, `USERPROFILE`) to pass to `tui-test open --env`. It starts with no mocks; the agent
 * adds mocks and profiles over the control endpoints (see ./control.ts). Stopping the process (Ctrl+C or
 * SIGTERM) shuts the server down and deletes the throwaway home directory.
 *
 * Tests do not use this file: they call `startFakeEnvironment()` directly.
 */
import {parseArgs} from 'node:util'

import {startFakeEnvironment} from '../support/fake-environment.js'
import {createControlHandler} from './control.js'

const {values} = parseArgs({options: {port: {type: 'string'}}})

const environment = await startFakeEnvironment({
  control: createControlHandler,
  ...(values.port && {port: Number(values.port)}),
})

for (const [key, value] of Object.entries(environment.env)) {
  process.stdout.write(`${key}=${value}\n`)
}

async function shutdown() {
  await environment.stop()
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
