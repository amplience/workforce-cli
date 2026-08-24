import {captureOutput} from '@oclif/test'
import {existsSync} from 'node:fs'
import {mkdir, mkdtemp, readdir, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {confirm} from '../../../lib/prompts.js'
import TonesImport from './import.command.js'

// Exercises the pre-import backup that every command inheriting from
// `ImportBaseCommand` gets, driven through the simplest importer. Unlike the
// other import specs this one uses the real filesystem, pointed at a temp HOME,
// so the backup directory, manifest and journal are asserted as written.
vi.mock('../../../lib/prompts.js', () => ({
  confirm: vi.fn(),
  input: vi.fn(),
}))

const existingToneId = Buffer.from('ContentGenerationTone:existing').toString('base64')
const hubId = 'hub-123'

type ToneNode = {description: string; id: string; label: string}

describe('tones import backup', () => {
  let home: string
  let originalHome: string | undefined
  let logFile: string
  let backupsRoot: string
  let tones: ToneNode[]
  let backupExistedAtMutation: boolean | undefined

  /** Responds to the tones list query and the update mutation, tracking when the mutation ran. */
  function mockFetch(): void {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: {body: string}) => {
        const {query} = JSON.parse(init.body) as {query: string}

        if (query.includes('UpdateContentGenerationTone')) {
          backupExistedAtMutation = existsSync(backupsRoot) && (await readdir(backupsRoot)).length > 0
          tones = tones.map((tone) =>
            tone.id === existingToneId ? {...tone, description: 'Updated description'} : tone,
          )
          return {
            json: async () => ({data: {updateContentGenerationTone: {id: existingToneId}}}),
            ok: true,
            status: 200,
          }
        }

        if (query.includes('GetContentGenerationTones')) {
          return {
            json: async () => ({
              data: {
                node: {
                  contentGenerationTones: {
                    edges: tones.map((node) => ({node})),
                    pageInfo: {endCursor: null, hasNextPage: false, hasPreviousPage: false},
                  },
                },
              },
            }),
            ok: true,
            status: 200,
          }
        }

        return {json: async () => ({data: {createContentGenerationTone: {id: 'tone-new'}}}), ok: true, status: 200}
      }),
    )
  }

  /** The single timestamped directory a run writes its backup to. */
  async function backupDir(): Promise<string> {
    const [entry] = await readdir(backupsRoot)
    return path.join(backupsRoot, entry)
  }

  beforeEach(async () => {
    vi.clearAllMocks()
    home = await mkdtemp(path.join(tmpdir(), 'workforce-cli-backup-'))
    originalHome = process.env.HOME
    process.env.HOME = home
    backupsRoot = path.join(home, '.amplience', 'workforce', 'backups', hubId)
    logFile = path.join(home, 'import.log')
    backupExistedAtMutation = undefined
    tones = [{description: 'Existing description', id: existingToneId, label: 'Existing tone'}]

    await mkdir(path.join(home, '.amplience', 'workforce'), {recursive: true})
    await writeFile(
      path.join(home, '.amplience', 'workforce', 'credentials.json'),
      JSON.stringify({default: 'dev', profiles: {dev: {hubId, token: 'abc123'}}}),
    )
    await writeFile(
      path.join(home, 'tones.jsonl'),
      JSON.stringify({description: 'Updated description', label: 'Existing tone'}),
    )

    vi.mocked(confirm).mockResolvedValue(true)
    mockFetch()
  })

  afterEach(async () => {
    vi.unstubAllGlobals()
    process.env.HOME = originalHome
    await rm(home, {force: true, recursive: true})
  })

  const run = (extra: string[] = []) =>
    captureOutput(async () =>
      TonesImport.run(['--file', path.join(home, 'tones.jsonl'), '--log-file', logFile, '--force', ...extra]),
    )

  it('writes the backup before any mutation is issued', async () => {
    await run()

    expect(backupExistedAtMutation).toBe(true)
  })

  it('captures the state entities were in before the import', async () => {
    await run()

    const contents = await readFile(path.join(await backupDir(), 'tones.jsonl'), 'utf8')
    expect(JSON.parse(contents)).toMatchObject({description: 'Existing description', id: existingToneId})
  })

  it('records a manifest describing the run', async () => {
    await run()

    const manifest = JSON.parse(await readFile(path.join(await backupDir(), 'manifest.json'), 'utf8'))
    expect(manifest).toMatchObject({counts: {tone: 1}, hubId, profile: 'dev', version: 1})
    expect(manifest.createdAt).toEqual(expect.any(String))
  })

  it('journals each operation and marks the run complete', async () => {
    await run()

    const lines = (await readFile(path.join(await backupDir(), 'operations.jsonl'), 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))

    expect(lines).toContainEqual(
      expect.objectContaining({action: 'updated', event: 'operation', kind: 'tone', targetId: existingToneId}),
    )
    expect(lines.at(-1)).toMatchObject({event: 'completed'})
  })

  it('aborts without mutating when the backup directory cannot be used', async () => {
    const occupied = path.join(home, 'occupied')
    await mkdir(occupied, {recursive: true})
    await writeFile(path.join(occupied, 'something.txt'), 'in use')

    const {error} = await run(['--backup-dir', occupied])

    expect(error?.message).toContain('is not empty')
    expect(backupExistedAtMutation).toBeUndefined()
  })

  it('takes no backup with --no-backup', async () => {
    await run(['--no-backup'])

    expect(existsSync(backupsRoot)).toBe(false)
  })

  it('takes no backup for a dry run', async () => {
    await run(['--dry-run'])

    expect(existsSync(backupsRoot)).toBe(false)
  })

  it('tells the user where the backup is and how to restore it', async () => {
    const {stderr} = await run()

    expect(stderr).toContain(await backupDir())
    expect(stderr).toContain('To restore it:')
  })
})
