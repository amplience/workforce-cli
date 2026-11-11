#!/usr/bin/env -S node --loader ts-node/esm --disable-warning=ExperimentalWarning --disable-warning=DEP0180

import {execute} from '@oclif/core'

// A downstream reader closing early (e.g. `| head`) shouldn't be treated as a crash.
process.stdout.on('error', (err) => {
  if (err.code === 'EPIPE') process.exit(0)
  throw err
})

await execute({development: true, dir: import.meta.url})
