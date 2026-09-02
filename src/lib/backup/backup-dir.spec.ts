import path from 'node:path'
import {describe, expect, it} from 'vitest'

import {buildBackupDir, getBackupRoot} from './backup-dir.js'

describe('backup-dir', () => {
  describe('getBackupRoot', () => {
    it('is under the home directory .amplience/workforce/backups path', () => {
      expect(getBackupRoot()).toMatch(/\.amplience[/\\]workforce[/\\]backups$/)
    })
  })

  describe('buildBackupDir', () => {
    it('nests a timestamped, command-scoped directory under the profile name', () => {
      const now = new Date('2026-08-27T10:15:30.123Z')

      const dir = buildBackupDir('/root', 'my-profile', 'flows import', now)

      expect(dir).toBe(path.join('/root', 'my-profile', '2026-08-27T10-15-30-123Z-flows-import'))
    })

    it('sanitises a profile name or command id that is not already a safe slug', () => {
      const now = new Date('2026-08-27T10:15:30.123Z')

      const dir = buildBackupDir('/root', 'Weird Profile!!', 'flows  import', now)

      expect(dir).toBe(path.join('/root', 'weird-profile', '2026-08-27T10-15-30-123Z-flows-import'))
    })

    it('falls back to a placeholder when a segment sanitises to nothing', () => {
      const now = new Date('2026-08-27T10:15:30.123Z')

      const dir = buildBackupDir('/root', '???', 'flows import', now)

      expect(dir).toBe(path.join('/root', 'unnamed', '2026-08-27T10-15-30-123Z-flows-import'))
    })
  })
})
