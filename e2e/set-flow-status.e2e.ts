/**
 * Spec for `flows enable`, `flows disable` and the flow commands that share `fetchContentFlow`. Generated from
 * the local, git-ignored e2e/test-scripts/set-flow-status.resolved.md: the same cases, steps and assertions the
 * qa-runner skill executed in a recorded terminal session against main.
 */
import type {TuiTest} from '@microsoft/tui-test'

import {withTerminal} from '@microsoft/tui-test/test'
import {fileURLToPath} from 'node:url'
import {afterAll, beforeAll, beforeEach, describe, it} from 'vitest'

import {rejectToken} from './mocks/auth.js'
import {
  createFlow,
  deleteFlow,
  getFlow,
  getFlowWithInvalidId,
  setFlowStatus,
  updateFlow,
} from './mocks/flows.js'
import {type FakeEnvironment, startFakeEnvironment} from './support/fake-environment.js'

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const MUTATIONS = 'curl -s "$FAKE_API_URL/__control/requests?type=mutation&select=field"'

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

function inTerminal(steps: (terminal: TuiTest) => Promise<void>): Promise<void> {
  return withTerminal({cols: 120, cwd: repoRoot, env: environment.env, rows: 30}, steps)
}

async function run(terminal: TuiTest, command: string): Promise<void> {
  await terminal.submit(command)
  await terminal.waitCommand()
}

describe('flows enable', () => {
  it('1.1 prompts, then enables on y', async () => {
    environment.use(getFlow({id: 'disabledA', status: 'DISABLED'}))
    environment.use(setFlowStatus(true))

    await inTerminal(async (terminal) => {
      await terminal.submit('node bin/run.js flows enable --id disabledA')
      await terminal.getByText('Are you sure you want to enable flow "disabledA"?').expect()
      await terminal.type('y')
      await terminal.keyboard.press('Enter')
      await terminal.waitCommand()
      await terminal.getByText('Enabled flow "disabledA"').expect()
      await terminal.expectExitCode(0)
      environment.use(getFlow({id: 'disabledA', status: 'ENABLED'}))
      await run(terminal, 'node bin/run.js flows get --id disabledA')
      await terminal.getByText(String.raw`Status\s+│\s+ENABLED`, {regex: true}).expect()
      await run(terminal, MUTATIONS)
      await terminal.getByText('["setContentFlowStatus"]').expect()
    })
  })

  it('1.2 answering n aborts without a mutation', async () => {
    environment.use(getFlow({id: 'disabledA', status: 'DISABLED'}))
    environment.use(setFlowStatus(true))

    await inTerminal(async (terminal) => {
      await terminal.submit('node bin/run.js flows enable --id disabledA')
      await terminal.getByText('Are you sure you want to enable flow "disabledA"?').expect()
      await terminal.type('n')
      await terminal.keyboard.press('Enter')
      await terminal.waitCommand()
      await terminal.getByText('Aborted').expect()
      await terminal.expectExitCode(130)
      await run(terminal, MUTATIONS)
      await terminal.getByText('[]').expect()
    })
  })

  it('1.3 --force skips the prompt', async () => {
    environment.use(getFlow({id: 'disabledA', status: 'DISABLED'}))
    environment.use(setFlowStatus(true))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows enable --id disabledA --force')
      await terminal.getByText('Enabled flow "disabledA"').expect()
      await terminal.getByText('Are you sure').expect({not: true})
      await terminal.expectExitCode(0)
      await run(terminal, MUTATIONS)
      await terminal.getByText('["setContentFlowStatus"]').expect()
    })
  })

  it('1.4 --force on an already-enabled flow sends the change anyway', async () => {
    environment.use(getFlow({id: 'enabledA', status: 'ENABLED'}))
    environment.use(setFlowStatus(true))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows enable --id enabledA --force')
      await terminal.getByText('Enabled flow "enabledA"').expect()
      await terminal.expectExitCode(0)
      await run(terminal, MUTATIONS)
      await terminal.getByText('["setContentFlowStatus"]').expect()
    })
  })

  it('1.5 --force --json prints only the JSON result', async () => {
    environment.use(getFlow({id: 'disabledA', status: 'DISABLED'}))
    environment.use(setFlowStatus(true))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows enable --id disabledA --force --json 2>/dev/null')
      await terminal.getByText('"id": "disabledA"').expect()
      await terminal.getByText('"status": "ENABLED"').expect()
      await terminal.getByText('Enabled flow').expect({not: true})
      await terminal.getByText('┌').expect({not: true})
      await terminal.expectExitCode(0)
    })
  })

  it('1.6 --id omitted on a TTY prompts for the flow id', async () => {
    environment.use(getFlow({id: 'disabledA', status: 'DISABLED'}))
    environment.use(setFlowStatus(true))

    await inTerminal(async (terminal) => {
      await terminal.submit('node bin/run.js flows enable --force')
      await terminal.getByText('Flow ID').expect()
      await terminal.type('disabledA')
      await terminal.keyboard.press('Enter')
      await terminal.waitCommand()
      await terminal.getByText('Enabled flow "disabledA"').expect()
      await terminal.expectExitCode(0)
    })
  })

  it('1.7 --id omitted without a TTY errors instead of hanging', async () => {
    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows enable --force 2>&1 | cat')
      await terminal.getByText('The --id flag is required').expect()
    })
  })

  it('1.8 --id bogus does not exist on the hub', async () => {
    environment.use(getFlowWithInvalidId('bogus'))
    environment.use(setFlowStatus(true))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows enable --id bogus --force')
      await terminal.getByText('Flow "bogus" does not exist on the hub assigned to profile "e2e"').expect()
      await terminal.expectExitCode(2)
      await run(terminal, MUTATIONS)
      await terminal.getByText('[]').expect()
    })
  })

  it('1.9 a hub B flow id with a hub A profile looks the same as a missing one', async () => {
    environment.use(getFlow({hubId: 'hub-2', id: 'hubBFlow', status: 'DISABLED'}))
    environment.use(setFlowStatus(true))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows enable --id hubBFlow --force')
      await terminal.getByText('Flow "hubBFlow" does not exist on the hub assigned to profile "e2e"').expect()
      await terminal.expectExitCode(2)
      await run(terminal, MUTATIONS)
      await terminal.getByText('[]').expect()
    })
  })

  it('1.10 the API rejects the update', async () => {
    environment.use(getFlow({id: 'disabledA', status: 'DISABLED'}))
    environment.use(setFlowStatus(false))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows enable --id disabledA --force')
      await terminal.getByText('Failed to set flow "disabledA" to ENABLED').expect()
      await terminal.expectExitCode(1)
    })
  })

  it('1.11 a flow with a null cmsHub is treated as not on the hub', async () => {
    environment.use(getFlow({cmsHub: null, id: 'nullHub'}))
    environment.use(setFlowStatus(true))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows enable --id nullHub --force')
      await terminal.getByText('Flow "nullHub" does not exist on the hub assigned to profile "e2e"').expect()
      await terminal.getByText('TypeError').expect({not: true})
      await terminal.expectExitCode(2)
      await run(terminal, MUTATIONS)
      await terminal.getByText('[]').expect()
    })
  })

  it('1.12 a bad or expired token gives a friendly error', async () => {
    await environment.addProfile('expired', {hubId: 'hub-1', token: 'expired'})
    environment.use(getFlow({id: 'disabledA', status: 'DISABLED'}))
    environment.use(rejectToken('expired'))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows enable --id disabledA --force --profile expired')
      await terminal.getByText('Authentication failed').expect()
      await terminal.getByText(String.raw`\(.*:\d+:\d+\)`, {regex: true}).expect({not: true})
      await terminal.expectExitCode(1)
    })
  })

  it('1.13 --profile with a hub B flow works', async () => {
    await environment.addProfile('hub-b', {hubId: 'hub-2', token: 'token-b'})
    environment.use(getFlow({hubId: 'hub-2', id: 'hubBFlow', status: 'DISABLED'}))
    environment.use(setFlowStatus(true))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows enable --id hubBFlow --force --profile hub-b')
      await terminal.getByText('Enabled flow "hubBFlow"').expect()
      await terminal.expectExitCode(0)
      await run(terminal, MUTATIONS)
      await terminal.getByText('["setContentFlowStatus"]').expect()
    })
  })
})

describe('flows disable', () => {
  it('2.1 prompts with "disable", then disables on y', async () => {
    environment.use(getFlow({id: 'enabledA', status: 'ENABLED'}))
    environment.use(setFlowStatus(true))

    await inTerminal(async (terminal) => {
      await terminal.submit('node bin/run.js flows disable --id enabledA')
      await terminal.getByText('Are you sure you want to disable flow "enabledA"?').expect()
      await terminal.type('y')
      await terminal.keyboard.press('Enter')
      await terminal.waitCommand()
      await terminal.getByText('Disabled flow "enabledA"').expect()
      await terminal.expectExitCode(0)
      environment.use(getFlow({id: 'enabledA', status: 'DISABLED'}))
      await run(terminal, 'node bin/run.js flows get --id enabledA')
      await terminal.getByText(String.raw`Status\s+│\s+DISABLED`, {regex: true}).expect()
      await run(terminal, MUTATIONS)
      await terminal.getByText('["setContentFlowStatus"]').expect()
    })
  })

  it('2.2 answering n aborts without a mutation', async () => {
    environment.use(getFlow({id: 'enabledA', status: 'ENABLED'}))
    environment.use(setFlowStatus(true))

    await inTerminal(async (terminal) => {
      await terminal.submit('node bin/run.js flows disable --id enabledA')
      await terminal.getByText('Are you sure you want to disable flow "enabledA"?').expect()
      await terminal.type('n')
      await terminal.keyboard.press('Enter')
      await terminal.waitCommand()
      await terminal.getByText('Aborted').expect()
      await terminal.expectExitCode(130)
      await run(terminal, MUTATIONS)
      await terminal.getByText('[]').expect()
    })
  })

  it('2.3 --force skips the prompt', async () => {
    environment.use(getFlow({id: 'enabledA', status: 'ENABLED'}))
    environment.use(setFlowStatus(true))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows disable --id enabledA --force')
      await terminal.getByText('Disabled flow "enabledA"').expect()
      await terminal.getByText('Are you sure').expect({not: true})
      await terminal.expectExitCode(0)
      await run(terminal, MUTATIONS)
      await terminal.getByText('["setContentFlowStatus"]').expect()
    })
  })

  it('2.4 --force on an already-disabled flow sends the change anyway', async () => {
    environment.use(getFlow({id: 'disabledA', status: 'DISABLED'}))
    environment.use(setFlowStatus(true))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows disable --id disabledA --force')
      await terminal.getByText('Disabled flow "disabledA"').expect()
      await terminal.expectExitCode(0)
      await run(terminal, MUTATIONS)
      await terminal.getByText('["setContentFlowStatus"]').expect()
    })
  })

  it('2.5 --force --json prints only the JSON result', async () => {
    environment.use(getFlow({id: 'enabledA', status: 'ENABLED'}))
    environment.use(setFlowStatus(true))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows disable --id enabledA --force --json 2>/dev/null')
      await terminal.getByText('"id": "enabledA"').expect()
      await terminal.getByText('"status": "DISABLED"').expect()
      await terminal.getByText('Disabled flow').expect({not: true})
      await terminal.getByText('┌').expect({not: true})
      await terminal.expectExitCode(0)
    })
  })

  it('2.6 --id omitted on a TTY prompts for the flow id', async () => {
    environment.use(getFlow({id: 'enabledA', status: 'ENABLED'}))
    environment.use(setFlowStatus(true))

    await inTerminal(async (terminal) => {
      await terminal.submit('node bin/run.js flows disable --force')
      await terminal.getByText('Flow ID').expect()
      await terminal.type('enabledA')
      await terminal.keyboard.press('Enter')
      await terminal.waitCommand()
      await terminal.getByText('Disabled flow "enabledA"').expect()
      await terminal.expectExitCode(0)
    })
  })

  it('2.7 --id omitted without a TTY errors instead of hanging', async () => {
    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows disable --force 2>&1 | cat')
      await terminal.getByText('The --id flag is required').expect()
    })
  })

  it('2.8 --id bogus does not exist on the hub', async () => {
    environment.use(getFlowWithInvalidId('bogus'))
    environment.use(setFlowStatus(true))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows disable --id bogus --force')
      await terminal.getByText('Flow "bogus" does not exist on the hub assigned to profile "e2e"').expect()
      await terminal.expectExitCode(2)
      await run(terminal, MUTATIONS)
      await terminal.getByText('[]').expect()
    })
  })

  it('2.9 a hub B flow id with a hub A profile looks the same as a missing one', async () => {
    environment.use(getFlow({hubId: 'hub-2', id: 'hubBFlow', status: 'ENABLED'}))
    environment.use(setFlowStatus(true))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows disable --id hubBFlow --force')
      await terminal.getByText('Flow "hubBFlow" does not exist on the hub assigned to profile "e2e"').expect()
      await terminal.expectExitCode(2)
      await run(terminal, MUTATIONS)
      await terminal.getByText('[]').expect()
    })
  })

  it('2.10 the API rejects the update', async () => {
    environment.use(getFlow({id: 'enabledA', status: 'ENABLED'}))
    environment.use(setFlowStatus(false))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows disable --id enabledA --force')
      await terminal.getByText('Failed to set flow "enabledA" to DISABLED').expect()
      await terminal.expectExitCode(1)
    })
  })

  it('2.11 a flow with a null cmsHub is treated as not on the hub', async () => {
    environment.use(getFlow({cmsHub: null, id: 'nullHub', status: 'ENABLED'}))
    environment.use(setFlowStatus(true))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows disable --id nullHub --force')
      await terminal.getByText('Flow "nullHub" does not exist on the hub assigned to profile "e2e"').expect()
      await terminal.getByText('TypeError').expect({not: true})
      await terminal.expectExitCode(2)
      await run(terminal, MUTATIONS)
      await terminal.getByText('[]').expect()
    })
  })

  it('2.12 a bad or expired token gives a friendly error', async () => {
    await environment.addProfile('expired', {hubId: 'hub-1', token: 'expired'})
    environment.use(getFlow({id: 'enabledA', status: 'ENABLED'}))
    environment.use(rejectToken('expired'))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows disable --id enabledA --force --profile expired')
      await terminal.getByText('Authentication failed').expect()
      await terminal.getByText(String.raw`\(.*:\d+:\d+\)`, {regex: true}).expect({not: true})
      await terminal.expectExitCode(1)
    })
  })

  it('2.13 --profile with a hub B flow works', async () => {
    await environment.addProfile('hub-b', {hubId: 'hub-2', token: 'token-b'})
    environment.use(getFlow({hubId: 'hub-2', id: 'hubBFlow', status: 'ENABLED'}))
    environment.use(setFlowStatus(true))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows disable --id hubBFlow --force --profile hub-b')
      await terminal.getByText('Disabled flow "hubBFlow"').expect()
      await terminal.expectExitCode(0)
      await run(terminal, MUTATIONS)
      await terminal.getByText('["setContentFlowStatus"]').expect()
    })
  })
})

describe('flows duplicate', () => {
  it('3.1 duplicating a hub A flow creates it in hub A with the same definition', async () => {
    environment.use(getFlow({flow: 'def-A', id: 'disabledA'}))
    environment.use(createFlow('new-flow-id'))

    await inTerminal(async (terminal) => {
      await terminal.submit('node bin/run.js flows duplicate --id disabledA --label X --force')
      await terminal.getByText('Description').expect()
      await terminal.keyboard.press('Enter')
      await terminal.waitCommand()
      await terminal.getByText('new-flow-id').expect()
      await terminal.getByText(String.raw`Label\s+│\s+X`, {regex: true}).expect()
      await terminal.expectExitCode(0)
      await run(terminal, 'curl -s "$FAKE_API_URL/__control/requests?operation=CreateContentFlow&select=variables.cmsHubId"')
      await terminal.getByText('["hub-1"]').expect()
      await run(terminal, 'curl -s "$FAKE_API_URL/__control/requests?operation=CreateContentFlow&select=variables.flow"')
      await terminal.getByText('["def-A"]').expect()
    })
  })

  it('3.2 a hub B flow id with a hub A profile is refused', async () => {
    environment.use(getFlow({hubId: 'hub-2', id: 'hubBFlow'}))
    environment.use(createFlow('new-flow-id'))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows duplicate --id hubBFlow --label X --force')
      await terminal.getByText('does not belong to the hub of the selected profile').expect()
      await terminal.expectExitCode(2)
      await run(terminal, MUTATIONS)
      await terminal.getByText('[]').expect()
    })
  })

  it('3.3 an unknown id is reported', async () => {
    environment.use(getFlow())

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows duplicate --id missing-id --label X --force')
      await terminal.getByText('No flow found with id "missing-id"').expect()
      await terminal.expectExitCode(2)
    })
  })

  it('3.4 --json prints only the created flow', async () => {
    environment.use(getFlow({id: 'disabledA'}))
    environment.use(createFlow('new-flow-id'))

    await inTerminal(async (terminal) => {
      await run(
        terminal,
        'node bin/run.js flows duplicate --id disabledA --label X --description Copy --force --json 2>/dev/null',
      )
      await terminal.getByText('"id": "new-flow-id"').expect()
      await terminal.getByText('"label": "X"').expect()
      await terminal.getByText('Are you sure').expect({not: true})
      await terminal.getByText('┌').expect({not: true})
      await terminal.expectExitCode(0)
    })
  })
})

describe('flow commands sharing fetchContentFlow', () => {
  const fullFlow = {
    description: 'Generates product descriptions',
    id: 'disabledA',
    label: 'Product descriptions',
    status: 'DISABLED',
  } as const

  it('4.1 flows get --json returns every field, including cmsHub', async () => {
    environment.use(getFlow(fullFlow))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows get --id disabledA --json 2>/dev/null')
      await terminal.getByText('"id": "disabledA"').expect()
      await terminal.getByText('"label": "Product descriptions"').expect()
      await terminal.getByText('"description": "Generates product descriptions"').expect()
      await terminal.getByText('"status": "DISABLED"').expect()
      await terminal.getByText('"flow":').expect()
      await terminal.getByText('"createdDate":').expect()
      await terminal.getByText('"updatedDate":').expect()
      await terminal.getByText('"lastRunDate":').expect()
      await terminal.getByText('"cmsHub": {').expect()
      await terminal.expectExitCode(0)
    })
  })

  it('4.2 flows get for a missing id gives the usual error', async () => {
    environment.use(getFlow())

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows get --id missing-id')
      await terminal.getByText('No flow found with id "missing-id"').expect()
      await terminal.expectExitCode(2)
    })
  })

  it('4.3 flows export returns every field, including cmsHub', async () => {
    environment.use(getFlow(fullFlow))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows export --flow-id disabledA --format json 2>/dev/null')
      await terminal.getByText('"id": "disabledA"').expect()
      await terminal.getByText('"label": "Product descriptions"').expect()
      await terminal.getByText('"description": "Generates product descriptions"').expect()
      await terminal.getByText('"status": "DISABLED"').expect()
      await terminal.getByText('"flow":').expect()
      await terminal.getByText('"createdDate":').expect()
      await terminal.getByText('"updatedDate":').expect()
      await terminal.getByText('"lastRunDate":').expect()
      await terminal.getByText('"cmsHub": {').expect()
      await terminal.expectExitCode(0)
    })
  })

  it('4.4 flows export --flow-id for a missing id gives the usual error', async () => {
    environment.use(getFlow())

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows export --flow-id missing-id')
      await terminal.getByText('No flow found with id "missing-id"').expect()
      await terminal.expectExitCode(2)
    })
  })

  it('4.5 flows delete still deletes a flow', async () => {
    environment.use(getFlow({id: 'disabledA', status: 'DISABLED'}))
    environment.use(deleteFlow(true))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows delete --id disabledA --force')
      await terminal.getByText('Deleted flow "disabledA"').expect()
      await terminal.expectExitCode(0)
      await run(terminal, MUTATIONS)
      await terminal.getByText('["deleteContentFlow"]').expect()
    })
  })

  it('4.6 flows delete for a missing id gives the usual error', async () => {
    environment.use(getFlow())
    environment.use(deleteFlow(true))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows delete --id missing-id --force')
      await terminal.getByText('Flow "missing-id" does not exist on the hub assigned to profile "e2e"').expect()
      await terminal.expectExitCode(2)
      await run(terminal, MUTATIONS)
      await terminal.getByText('[]').expect()
    })
  })

  it('4.7 flows update still updates a flow', async () => {
    environment.use(getFlow({id: 'disabledA'}))
    environment.use(updateFlow({id: 'disabledA'}))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows update --id disabledA --label New --force --json 2>/dev/null')
      await terminal.getByText('"id": "disabledA"').expect()
      await terminal.getByText('"label": "New"').expect()
      await terminal.expectExitCode(0)
      await run(terminal, MUTATIONS)
      await terminal.getByText('["updateContentFlow"]').expect()
    })
  })

  it('4.8 flows update for a missing id gives the usual error', async () => {
    environment.use(getFlow())
    environment.use(updateFlow({id: 'missing-id'}))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows update --id missing-id --label New --force')
      await terminal.getByText('Flow "missing-id" does not exist on the hub assigned to profile "e2e"').expect()
      await terminal.expectExitCode(2)
      await run(terminal, MUTATIONS)
      await terminal.getByText('[]').expect()
    })
  })

  it('4.9 flows get returns a flow from another hub', async () => {
    environment.use(getFlow({hubId: 'hub-2', id: 'hubBFlow'}))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows get --id hubBFlow --json 2>/dev/null')
      await terminal.getByText('"id": "hubBFlow"').expect()
      await terminal.getByText('"id": "hub-2"').expect()
      await terminal.expectExitCode(0)
    })
  })

  it('4.10 flows export --flow-id returns a flow from another hub', async () => {
    environment.use(getFlow({hubId: 'hub-2', id: 'hubBFlow'}))

    await inTerminal(async (terminal) => {
      await run(terminal, 'node bin/run.js flows export --flow-id hubBFlow --format json 2>/dev/null')
      await terminal.getByText('"id": "hubBFlow"').expect()
      await terminal.getByText('"id": "hub-2"').expect()
      await terminal.expectExitCode(0)
    })
  })
})
