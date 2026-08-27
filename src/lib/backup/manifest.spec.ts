import {mkdtemp, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'

import type {BackupManifest} from './manifest.js'

import {MANIFEST_VERSION, readManifest, writeManifest} from './manifest.js'

describe('manifest', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'workforce-manifest-'))
  })

  afterEach(async () => {
    await rm(dir, {force: true, recursive: true})
  })

  it('round-trips through writeManifest/readManifest', async () => {
    const manifest: BackupManifest = {
      argv: ['flows', 'import', '--file', 'export.jsonl'],
      cliVersion: '1.2.3',
      commandId: 'flows import',
      counts: {created: 1, failed: 0, skipped: 0, updated: 2},
      createdAt: '2026-08-27T10:15:30.000Z',
      format: 'ndjson',
      hubId: 'hub-1',
      journal: 'journal.jsonl',
      profile: 'dev',
      restore: 'workforce flows import --file backup/flows.jsonl --with-dependencies --dependencies-dir backup',
      snapshots: {flow: 2},
      version: MANIFEST_VERSION,
    }

    await writeManifest(dir, manifest)

    await expect(readManifest(dir)).resolves.toEqual(manifest)
  })
})
