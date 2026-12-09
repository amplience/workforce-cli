import {parseArgs} from 'node:util'

import {startFakeEnvironment} from './fake-environment.js'

// Keeps the fake environment alive so manual `tui-test` sessions can use it.
// Prints one KEY=VALUE line per variable, ready to pass as `tui-test --env`.
const {values} = parseArgs({options: {'no-hub': {type: 'boolean'}, port: {type: 'string'}}})

const environment = await startFakeEnvironment({
  ...(values['no-hub'] && {hub: null}),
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
