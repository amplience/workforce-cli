import {captureOutput} from '@oclif/test'
import {readdir, readFile} from 'node:fs/promises'
import {beforeEach, describe, expect, it, vi} from 'vitest'

import ExportsSecretsGenerate from './generate.command.js'

vi.mock('node:fs/promises', () => ({
  readdir: vi.fn(),
  readFile: vi.fn(),
}))

const readdirMock = vi.mocked(readdir)
const readFileMock = vi.mocked(readFile)

describe('exports secrets generate', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('errors when --dir is not provided', async () => {
    const {error} = await captureOutput(async () => ExportsSecretsGenerate.run([]))
    expect(error?.message).to.contain('Missing required flag dir')
  })

  it('outputs a stub secrets file for every placeholder found', async () => {
    readdirMock.mockResolvedValueOnce(['export.jsonl'] as unknown as Awaited<ReturnType<typeof readdir>>)
    readFileMock.mockResolvedValueOnce('{{WORKFORCE_CLI:WEBHOOKS:B:SECRET}}\n{{WORKFORCE_CLI:WEBHOOKS:A:SECRET}}')

    const {result, stdout} = await captureOutput(async () => ExportsSecretsGenerate.run(['--dir', './export']))

    expect(result).toEqual({
      secrets: [
        {from: '{{WORKFORCE_CLI:WEBHOOKS:A:SECRET}}', to: ''},
        {from: '{{WORKFORCE_CLI:WEBHOOKS:B:SECRET}}', to: ''},
      ],
    })
    expect(stdout).toMatchInlineSnapshot(`
      "{
        "secrets": [
          {
            "from": "{{WORKFORCE_CLI:WEBHOOKS:A:SECRET}}",
            "to": ""
          },
          {
            "from": "{{WORKFORCE_CLI:WEBHOOKS:B:SECRET}}",
            "to": ""
          }
        ]
      }
      "
    `)
  })

  it('outputs an empty stub when no placeholders are found', async () => {
    readdirMock.mockResolvedValueOnce([] as unknown as Awaited<ReturnType<typeof readdir>>)

    const {result} = await captureOutput(async () => ExportsSecretsGenerate.run(['--dir', './export']))

    expect(result).toEqual({secrets: []})
  })
})
