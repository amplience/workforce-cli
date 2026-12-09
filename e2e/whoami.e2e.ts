/**
 * Spec for `workforce whoami`. Generated from the local, git-ignored QA script e2e/test-scripts/whoami.md: the same
 * steps and assertions the qa-runner skill executed in a recorded terminal session.
 */
import {withTerminal} from '@microsoft/tui-test/test'
import {fileURLToPath} from 'node:url'
import {afterAll, beforeAll, beforeEach, describe, it} from 'vitest'

import {whoamiMocks} from './mocks/whoami.js'
import {type FakeEnvironment, startFakeEnvironment} from './support/fake-environment.js'

const repoRoot = fileURLToPath(new URL('..', import.meta.url))

let environment: FakeEnvironment

beforeAll(async () => {
  environment = await startFakeEnvironment()
})

beforeEach(async () => {
  await environment.reset()
})

afterAll(async () => {
  await environment.stop()
})

describe('workforce whoami', () => {
  it('shows the user and hub for the default profile', async () => {
    environment.use(...whoamiMocks())

    await withTerminal({cols: 100, cwd: repoRoot, env: environment.env, rows: 30}, async (terminal) => {
      await terminal.submit('node bin/run.js whoami')
      await terminal.waitCommand()

      await terminal.getByText('Jane Doe').expect()
      await terminal.getByText('jane@example.com').expect()
      await terminal.getByText('Demo Hub').expect()
      await terminal.getByText('Acme Org').expect()
      await terminal.expectExitCode(0)
    })
  })
})
