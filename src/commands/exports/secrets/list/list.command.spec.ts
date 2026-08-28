import {captureOutput} from '@oclif/test'
import {readdir, readFile, stat} from 'node:fs/promises'
import {beforeEach, describe, expect, it, vi} from 'vitest'

import ExportsSecretsList from './list.command.js'

vi.mock('node:fs/promises', () => ({
  readdir: vi.fn(),
  readFile: vi.fn(),
  stat: vi.fn(),
}))

const readdirMock = vi.mocked(readdir)
const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)

describe('exports secrets list', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('errors when neither --file nor --dependencies is provided', async () => {
    const {error} = await captureOutput(async () => ExportsSecretsList.run([]))
    expect(error?.message).to.contain('Provide at least one of --file or --dependencies')
  })

  it('lists placeholders found in --file', async () => {
    statMock.mockResolvedValueOnce({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
    readFileMock.mockResolvedValueOnce('{{WORKFORCE_CLI:WEBHOOKS:My Webhook:SECRET}}')

    const {stdout} = await captureOutput(async () => ExportsSecretsList.run(['--file', './export.json']))
    expect(stdout).toMatchInlineSnapshot(`
      "
        ┌──────────────────────────────────────────────┐
        │                 Placeholder                  │
        ├──────────────────────────────────────────────┤
        │ {{WORKFORCE_CLI:WEBHOOKS:My Webhook:SECRET}} │
        └──────────────────────────────────────────────┘
      "
    `)
  })

  it('supports --json', async () => {
    statMock.mockResolvedValueOnce({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
    readFileMock.mockResolvedValueOnce('{{WORKFORCE_CLI:WEBHOOKS:My Webhook:SECRET}}')

    const {result} = await captureOutput(async () => ExportsSecretsList.run(['--file', './export.json', '--json']))
    expect(result).toEqual({secrets: ['{{WORKFORCE_CLI:WEBHOOKS:My Webhook:SECRET}}']})
  })

  it('scans --dependencies too', async () => {
    readdirMock.mockResolvedValueOnce(['webhooks.jsonl'] as unknown as Awaited<ReturnType<typeof readdir>>)
    readFileMock.mockResolvedValueOnce('{{WORKFORCE_CLI:WEBHOOKS:My Webhook:SECRET}}')

    const {result} = await captureOutput(async () =>
      ExportsSecretsList.run(['--dependencies', './export-dependencies', '--json']),
    )
    expect(result).toEqual({secrets: ['{{WORKFORCE_CLI:WEBHOOKS:My Webhook:SECRET}}']})
  })
})
