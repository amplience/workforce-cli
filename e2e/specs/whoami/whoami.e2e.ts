/** Spec for `workforce whoami`. */
import {fileURLToPath} from 'node:url'
import {afterAll, beforeAll, beforeEach, describe, it} from 'vitest'

import {type FakeEnvironment, startFakeEnvironment} from '../../support/fake-environment.js'
import {inRecordedTerminal} from '../../support/terminal.js'
import {whoamiMocks} from './whoami.mocks.js'

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url))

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

    await inRecordedTerminal({cols: 100, cwd: repoRoot, env: environment.env, rows: 30}, async (terminal) => {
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
