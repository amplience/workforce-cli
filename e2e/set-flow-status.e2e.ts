/**
 * Spec for `workforce flows enable` and `flows disable`, plus the regression checks on `flows duplicate`, `get`,
 * `export`, `delete` and `update`. Generated from the local, git-ignored QA script
 * e2e/test-scripts/set-flow-status.md (resolved in set-flow-status.resolved.md): the same steps and assertions the
 * qa-runner skill executed in a recorded terminal session.
 *
 * `flowA` lives on the profile's hub (`hub-1`), `flowB` on another hub (`hub-2`) reachable with the `hub-b` profile.
 */
import {withTerminal} from '@microsoft/tui-test/test'
import {fileURLToPath} from 'node:url'
import {afterAll, beforeAll, beforeEach, describe, it} from 'vitest'

import {rejectToken} from './mocks/auth.js'
import {createFlow, deleteFlow, getFlow, getFlowWithInvalidId, setFlowStatus, updateFlow} from './mocks/flows.js'
import {type FakeEnvironment, startFakeEnvironment} from './support/fake-environment.js'

const repoRoot = fileURLToPath(new URL('..', import.meta.url))

const mutationFields = 'curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"'
const mutationStatuses = 'curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=variables.input.status"'
const mutationTokens = 'curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=token"'

let environment: FakeEnvironment

const inTerminal = (callback: Parameters<typeof withTerminal>[1]) =>
  withTerminal({cols: 100, cwd: repoRoot, env: environment.env, rows: 30}, callback)

beforeAll(async () => {
  environment = await startFakeEnvironment()
})

beforeEach(async () => {
  await environment.reset()
})

afterAll(async () => {
  await environment.stop()
})

const setStatusCommands = [
  {command: 'enable', initial: 'DISABLED', past: 'Enabled', section: 1, target: 'ENABLED'},
  {command: 'disable', initial: 'ENABLED', past: 'Disabled', section: 2, target: 'DISABLED'},
] as const

describe.each(setStatusCommands)('flows $command', ({command, initial, past, section, target}) => {
  const prompt = `Are you sure you want to ${command} flow "flowA"?`

  it(`${section}.1: answering y changes the flow status`, async () => {
    environment.use(getFlow({id: 'flowA', status: initial}))
    environment.use(setFlowStatus())

    await inTerminal(async (terminal) => {
      await terminal.submit(`node bin/run.js flows ${command} --id flowA`)
      await terminal.getByText(prompt).expect()
      await terminal.type('y')
      await terminal.keyboard.press('Enter')
      await terminal.waitCommand()
      await terminal.getByText(`${past} flow "flowA"`).expect()
      await terminal.expectExitCode(0)
      environment.use(getFlow({id: 'flowA', status: target}))
      await terminal.submit('node bin/run.js flows get --id flowA --json 2>/dev/null')
      await terminal.waitCommand()
      await terminal.getByText(`"status": "${target}"`).expect()
      await terminal.submit(mutationStatuses)
      await terminal.waitCommand()
      await terminal.getByText(`["${target}"]`).expect()
    })
  })

  it(`${section}.2: answering n aborts without a mutation`, async () => {
    environment.use(getFlow({id: 'flowA', status: initial}))
    environment.use(setFlowStatus())

    await inTerminal(async (terminal) => {
      await terminal.submit(`node bin/run.js flows ${command} --id flowA`)
      await terminal.getByText(prompt).expect()
      await terminal.type('n')
      await terminal.keyboard.press('Enter')
      await terminal.waitCommand()
      await terminal.getByText('Aborted').expect()
      await terminal.expectExitCode(130)
      await terminal.submit(mutationFields)
      await terminal.waitCommand()
      await terminal.getByText('[]').expect()
    })
  })

  it(`${section}.3: --force skips the prompt`, async () => {
    environment.use(getFlow({id: 'flowA', status: initial}))
    environment.use(setFlowStatus())

    await inTerminal(async (terminal) => {
      await terminal.submit(`node bin/run.js flows ${command} --id flowA --force`)
      await terminal.waitCommand()
      await terminal.getByText(`${past} flow "flowA"`).expect()
      await terminal.getByText('Are you sure').expect({not: true})
      await terminal.expectExitCode(0)
      await terminal.submit(mutationStatuses)
      await terminal.waitCommand()
      await terminal.getByText(`["${target}"]`).expect()
    })
  })

  it(`${section}.4: --force on a flow already in the target status still sends the change`, async () => {
    environment.use(getFlow({id: 'flowA', status: target}))
    environment.use(setFlowStatus())

    await inTerminal(async (terminal) => {
      await terminal.submit(`node bin/run.js flows ${command} --id flowA --force`)
      await terminal.waitCommand()
      await terminal.getByText(`${past} flow "flowA"`).expect()
      await terminal.expectExitCode(0)
      await terminal.submit(mutationFields)
      await terminal.waitCommand()
      await terminal.getByText('["setContentFlowStatus"]').expect()
    })
  })

  it(`${section}.5: --force --json prints only JSON on stdout`, async () => {
    environment.use(getFlow({id: 'flowA', status: initial}))
    environment.use(setFlowStatus())

    await inTerminal(async (terminal) => {
      await terminal.submit(`node bin/run.js flows ${command} --id flowA --force --json 2>/dev/null`)
      await terminal.waitCommand()
      await terminal.getByText('"id": "flowA"').expect()
      await terminal.getByText(`"status": "${target}"`).expect()
      await terminal.getByText(`${past} flow`).expect({not: true})
      await terminal.expectExitCode(0)
    })
  })

  it(`${section}.6: --id omitted on a TTY prompts for the Flow ID`, async () => {
    environment.use(getFlow({id: 'flowA', status: initial}))
    environment.use(setFlowStatus())

    await inTerminal(async (terminal) => {
      await terminal.submit(`node bin/run.js flows ${command}`)
      await terminal.getByText('Flow ID').expect()
      await terminal.type('flowA')
      await terminal.keyboard.press('Enter')
      await terminal.getByText(prompt).expect()
      await terminal.type('y')
      await terminal.keyboard.press('Enter')
      await terminal.waitCommand()
      await terminal.getByText(`${past} flow "flowA"`).expect()
      await terminal.expectExitCode(0)
    })
  })

  it(`${section}.7: --id omitted without a TTY errors and does not hang`, async () => {
    await inTerminal(async (terminal) => {
      await terminal.submit(`node bin/run.js flows ${command} 2>&1 | cat`)
      await terminal.waitCommand()
      await terminal.getByText('The --id flag is required').expect()
      await terminal.getByText('Flow ID').expect({not: true})
    })
  })

  it(`${section}.8: an unknown id is reported as not on the hub`, async () => {
    environment.use(getFlowWithInvalidId('bogus'))
    environment.use(setFlowStatus())

    await inTerminal(async (terminal) => {
      await terminal.submit(`node bin/run.js flows ${command} --id bogus`)
      await terminal.waitCommand()
      await terminal.getByText('Flow "bogus" does not exist on the hub assigned to profile "e2e"').expect()
      await terminal.expectExitCode(2)
      await terminal.submit(mutationFields)
      await terminal.waitCommand()
      await terminal.getByText('[]').expect()
    })
  })

  it(`${section}.9: a hub B flow while the profile is on hub A is reported as not on the hub`, async () => {
    await environment.addProfile('hub-b', {hubId: 'hub-2', token: 'token-b'})
    environment.use(getFlow({hubId: 'hub-2', id: 'flowB', status: initial}))
    environment.use(setFlowStatus())

    await inTerminal(async (terminal) => {
      await terminal.submit(`node bin/run.js flows ${command} --id flowB --force`)
      await terminal.waitCommand()
      await terminal.getByText('Flow "flowB" does not exist on the hub assigned to profile "e2e"').expect()
      await terminal.expectExitCode(2)
      await terminal.submit(mutationFields)
      await terminal.waitCommand()
      await terminal.getByText('[]').expect()
    })
  })

  it(`${section}.10: the API rejecting the update fails the command`, async () => {
    environment.use(getFlow({id: 'flowA', status: initial}))
    environment.use(setFlowStatus(false))

    await inTerminal(async (terminal) => {
      await terminal.submit(`node bin/run.js flows ${command} --id flowA --force`)
      await terminal.waitCommand()
      await terminal.getByText(`Failed to set flow "flowA" to ${target}`).expect()
      await terminal.expectExitCode(1)
    })
  })

  it(`${section}.11: a flow with a null cmsHub is treated as not on the hub`, async () => {
    environment.use(getFlow({cmsHub: null, id: 'flowA', status: initial}))
    environment.use(setFlowStatus())

    await inTerminal(async (terminal) => {
      await terminal.submit(`node bin/run.js flows ${command} --id flowA --force`)
      await terminal.waitCommand()
      await terminal.getByText('Flow "flowA" does not exist on the hub assigned to profile "e2e"').expect()
      await terminal.getByText('unexpected error').expect({not: true})
      await terminal.expectExitCode(2)
      await terminal.submit(mutationFields)
      await terminal.waitCommand()
      await terminal.getByText('[]').expect()
    })
  })

  it(`${section}.12: a bad or expired token gives a friendly error`, async () => {
    environment.use(getFlow({id: 'flowA', status: initial}))
    environment.use(setFlowStatus())
    environment.use(rejectToken('fake-token'))

    await inTerminal(async (terminal) => {
      await terminal.submit(`node bin/run.js flows ${command} --id flowA --force`)
      await terminal.waitCommand()
      await terminal.getByText('Authentication failed. Check your credentials with "workforce whoami".').expect()
      await terminal.getByText('file:///').expect({not: true})
      await terminal.getByText('node:internal').expect({not: true})
      await terminal.expectExitCode(1)
    })
  })

  it(`${section}.13: --profile works with the hub B flow`, async () => {
    await environment.addProfile('hub-b', {hubId: 'hub-2', token: 'token-b'})
    environment.use(getFlow({hubId: 'hub-2', id: 'flowB', status: initial}))
    environment.use(setFlowStatus())

    await inTerminal(async (terminal) => {
      await terminal.submit(`node bin/run.js flows ${command} --id flowB --force --profile hub-b`)
      await terminal.waitCommand()
      await terminal.getByText(`${past} flow "flowB"`).expect()
      await terminal.expectExitCode(0)
      await terminal.submit(mutationTokens)
      await terminal.waitCommand()
      await terminal.getByText('["token-b"]').expect()
    })
  })
})

describe('flows duplicate', () => {
  it('3.1: duplicates a hub A flow', async () => {
    environment.use(getFlow({flow: 'definitionA', id: 'flowA', status: 'DISABLED'}))
    environment.use(createFlow('flowCopy'))

    await inTerminal(async (terminal) => {
      // The description prompt appears because stderr is a TTY; Enter accepts the source description.
      await terminal.submit('node bin/run.js flows duplicate --id flowA --label X --force')
      await terminal.getByText('Description').expect()
      await terminal.keyboard.press('Enter')
      await terminal.waitCommand()
      await terminal.getByText('flowCopy').expect()
      await terminal.expectExitCode(0)
      await terminal.submit(
        'curl -s "$FAKE_API_URL/__control/requests?operation=CreateContentFlow&select=variables.flow"',
      )
      await terminal.waitCommand()
      await terminal.getByText('["definitionA"]').expect()
      await terminal.submit(
        'curl -s "$FAKE_API_URL/__control/requests?operation=CreateContentFlow&select=variables.cmsHubId"',
      )
      await terminal.waitCommand()
      await terminal.getByText('["hub-1"]').expect()
    })
  })

  it('3.2: rejects a hub B flow with a hub A profile', async () => {
    environment.use(getFlow({hubId: 'hub-2', id: 'flowB', status: 'DISABLED'}))
    environment.use(createFlow('flowCopy'))

    await inTerminal(async (terminal) => {
      await terminal.submit('node bin/run.js flows duplicate --id flowB --label X --force')
      await terminal.waitCommand()
      await terminal.getByText('does not belong to the hub of the selected profile').expect()
      await terminal.expectExitCode(2)
      await terminal.submit(mutationFields)
      await terminal.waitCommand()
      await terminal.getByText('[]').expect()
    })
  })

  it('3.3: reports an unknown id', async () => {
    environment.use(getFlowWithInvalidId('bogus'))
    environment.use(createFlow('flowCopy'))

    await inTerminal(async (terminal) => {
      await terminal.submit('node bin/run.js flows duplicate --id bogus --label X --force')
      await terminal.waitCommand()
      await terminal.getByText('No flow found with id "bogus"').expect()
      await terminal.expectExitCode(2)
      await terminal.submit(mutationFields)
      await terminal.waitCommand()
      await terminal.getByText('[]').expect()
    })
  })

  it('3.4: --json prints only the created flow JSON', async () => {
    environment.use(getFlow({flow: 'definitionA', id: 'flowA', status: 'DISABLED'}))
    environment.use(createFlow('flowCopy'))

    await inTerminal(async (terminal) => {
      await terminal.submit('node bin/run.js flows duplicate --id flowA --label X --force --json 2>/dev/null')
      await terminal.waitCommand()
      await terminal.getByText('"id": "flowCopy"').expect()
      await terminal.getByText('"label": "X"').expect()
      await terminal.expectExitCode(0)
    })
  })
})

describe('commands using fetchContentFlow', () => {
  const flowFields = [
    '"id": "flowA"',
    '"label": "Product descriptions"',
    '"description": "Generates product descriptions"',
    '"status": "DISABLED"',
    '"createdDate"',
    '"updatedDate"',
    '"lastRunDate": null',
    '"cmsHub"',
    '"id": "hub-1"',
  ]

  it('4.get: flows get returns every field including cmsHub', async () => {
    environment.use(getFlow({id: 'flowA', status: 'DISABLED'}))

    await inTerminal(async (terminal) => {
      await terminal.submit('node bin/run.js flows get --id flowA --json 2>/dev/null')
      await terminal.waitCommand()
      for (const field of flowFields) {
        await terminal.getByText(field).expect()
      }

      await terminal.expectExitCode(0)
    })
  })

  it('4.get-missing: flows get reports an unknown id', async () => {
    environment.use(getFlowWithInvalidId())

    await inTerminal(async (terminal) => {
      await terminal.submit('node bin/run.js flows get --id bogus')
      await terminal.waitCommand()
      await terminal.getByText('No flow found with id "bogus"').expect()
      await terminal.expectExitCode(2)
    })
  })

  it('4.get-hubB: flows get returns a hub B flow while the profile is on hub A', async () => {
    environment.use(getFlow({hubId: 'hub-2', id: 'flowB', status: 'DISABLED'}))

    await inTerminal(async (terminal) => {
      await terminal.submit('node bin/run.js flows get --id flowB --json 2>/dev/null')
      await terminal.waitCommand()
      await terminal.getByText('"id": "flowB"').expect()
      await terminal.getByText('"id": "hub-2"').expect()
      await terminal.expectExitCode(0)
    })
  })

  it('4.export: flows export --flow-id returns every field including cmsHub', async () => {
    environment.use(getFlow({id: 'flowA', status: 'DISABLED'}))

    await inTerminal(async (terminal) => {
      await terminal.submit('node bin/run.js flows export --flow-id flowA --json 2>/dev/null')
      await terminal.waitCommand()
      for (const field of flowFields) {
        await terminal.getByText(field).expect()
      }

      await terminal.expectExitCode(0)
    })
  })

  it('4.export-missing: flows export --flow-id reports an unknown id', async () => {
    environment.use(getFlowWithInvalidId())

    await inTerminal(async (terminal) => {
      await terminal.submit('node bin/run.js flows export --flow-id bogus')
      await terminal.waitCommand()
      await terminal.getByText('No flow found with id "bogus"').expect()
      await terminal.expectExitCode(2)
    })
  })

  it('4.export-hubB: flows export --flow-id returns a hub B flow while the profile is on hub A', async () => {
    environment.use(getFlow({hubId: 'hub-2', id: 'flowB', status: 'DISABLED'}))

    await inTerminal(async (terminal) => {
      await terminal.submit('node bin/run.js flows export --flow-id flowB --json 2>/dev/null')
      await terminal.waitCommand()
      await terminal.getByText('"id": "flowB"').expect()
      await terminal.getByText('"id": "hub-2"').expect()
      await terminal.expectExitCode(0)
    })
  })

  it('4.delete: flows delete still passes the hub check', async () => {
    environment.use(getFlow({id: 'flowA', status: 'DISABLED'}))
    environment.use(deleteFlow())

    await inTerminal(async (terminal) => {
      await terminal.submit('node bin/run.js flows delete --id flowA --force')
      await terminal.waitCommand()
      await terminal.getByText('Deleted flow "flowA"').expect()
      await terminal.expectExitCode(0)
      await terminal.submit(mutationFields)
      await terminal.waitCommand()
      await terminal.getByText('["deleteContentFlow"]').expect()
    })
  })

  it('4.delete-missing: flows delete reports an unknown id', async () => {
    environment.use(getFlowWithInvalidId())

    await inTerminal(async (terminal) => {
      await terminal.submit('node bin/run.js flows delete --id bogus --force')
      await terminal.waitCommand()
      await terminal.getByText('Flow "bogus" does not exist on the hub assigned to profile "e2e"').expect()
      await terminal.expectExitCode(2)
    })
  })

  it('4.update: flows update still passes the hub check', async () => {
    environment.use(getFlow({id: 'flowA', status: 'DISABLED'}))
    environment.use(updateFlow({id: 'flowA', status: 'DISABLED'}))

    await inTerminal(async (terminal) => {
      await terminal.submit('node bin/run.js flows update --id flowA --label New --force')
      await terminal.waitCommand()
      await terminal.expectExitCode(0)
      await terminal.submit(
        'curl -s "$FAKE_API_URL/__control/requests?operation=UpdateContentFlow&select=variables.label"',
      )
      await terminal.waitCommand()
      await terminal.getByText('["New"]').expect()
    })
  })

  it('4.update-missing: flows update reports an unknown id', async () => {
    environment.use(getFlowWithInvalidId())

    await inTerminal(async (terminal) => {
      await terminal.submit('node bin/run.js flows update --id bogus --label New --force')
      await terminal.waitCommand()
      await terminal.getByText('Flow "bogus" does not exist on the hub assigned to profile "e2e"').expect()
      await terminal.expectExitCode(2)
    })
  })
})
