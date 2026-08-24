import {homedir} from 'node:os'
import path from 'node:path'
import {describe, expect, it} from 'vitest'

import {defaultBackupDir, hubBackupsDir} from './backup-dir.js'

describe('backup directories', () => {
  it('namespaces backups by hub under the user home directory', () => {
    expect(hubBackupsDir('hub-123')).toEqual(path.join(homedir(), '.amplience', 'workforce', 'backups', 'hub-123'))
  })

  it('never lets an opaque hub id escape or nest the path', () => {
    const hubId = Buffer.from('Hub:a/b+c').toString('base64')

    const dir = hubBackupsDir(hubId)

    expect(path.relative(path.join(homedir(), '.amplience', 'workforce', 'backups'), dir)).not.toContain(path.sep)
    expect(path.basename(dir)).toMatch(/^[\w-]+$/)
  })

  it('gives each run its own path-safe timestamped directory', () => {
    const dir = defaultBackupDir('hub-123', new Date('2026-08-24T11:22:33.000Z'))

    expect(path.basename(dir)).toEqual('2026-08-24T11-22-33.000Z')
  })
})
