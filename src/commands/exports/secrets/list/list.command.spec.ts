import {captureOutput} from '@oclif/test'
import {readdir, readFile} from 'node:fs/promises'
import {beforeEach, describe, expect, it, vi} from 'vitest'

import ExportsSecretsList from './list.command.js'

vi.mock('node:fs/promises', () => ({
  readdir: vi.fn(),
  readFile: vi.fn(),
}))

const readdirMock = vi.mocked(readdir)
const readFileMock = vi.mocked(readFile)

describe('exports secrets list', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('errors when --dir is not provided', async () => {
    const {error} = await captureOutput(async () => ExportsSecretsList.run([]))
    expect(error?.message).to.contain('Missing required flag dir')
  })

  it('lists placeholders found in --dir', async () => {
    readdirMock.mockResolvedValueOnce(['webhooks.jsonl'] as unknown as Awaited<ReturnType<typeof readdir>>)
    readFileMock.mockResolvedValueOnce('{{WORKFORCE_CLI:WEBHOOKS:My Webhook:SECRET}}')

    const {stdout} = await captureOutput(async () => ExportsSecretsList.run(['--dir', './export']))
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
    readdirMock.mockResolvedValueOnce(['webhooks.jsonl'] as unknown as Awaited<ReturnType<typeof readdir>>)
    readFileMock.mockResolvedValueOnce('{{WORKFORCE_CLI:WEBHOOKS:My Webhook:SECRET}}')

    const {result} = await captureOutput(async () => ExportsSecretsList.run(['--dir', './export', '--json']))
    expect(result).toEqual({secrets: ['{{WORKFORCE_CLI:WEBHOOKS:My Webhook:SECRET}}']})
  })
})
