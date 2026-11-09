#!/usr/bin/env node

import {execute} from '@oclif/core'

// A downstream reader closing early (e.g. `| head`) shouldn't be treated as a crash.
process.stdout.on('error', (err) => {
  if (err.code === 'EPIPE') process.exit(0)
  throw err
})

await execute({dir: import.meta.url})
