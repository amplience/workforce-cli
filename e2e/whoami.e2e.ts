import {withTerminal} from '@microsoft/tui-test/test'
import {fileURLToPath} from 'node:url'
import {afterAll, beforeAll, describe, it} from 'vitest'

import {type FakeEnvironment, startFakeEnvironment} from './support/fake-environment.js'

const binPath = fileURLToPath(new URL('../bin/run.js', import.meta.url))

let environment: FakeEnvironment

beforeAll(async () => {
  environment = await startFakeEnvironment()
})

afterAll(async () => {
  await environment.stop()
})

describe('workforce whoami', () => {
  it('shows the user and hub for the default profile', async () => {
    await withTerminal({cols: 100, env: environment.env, rows: 30}, async (terminal) => {
      await terminal.submit(`node "${binPath}" whoami`)

      await terminal.getByText('Jane Doe').expect()
      await terminal.getByText('jane@example.com').expect()
      await terminal.getByText('Demo Hub').expect()
      await terminal.getByText('Acme Org').expect()

      await terminal.waitCommand()
      await terminal.expectExitCode(0)
    })
  })
})
