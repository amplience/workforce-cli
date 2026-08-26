import {captureOutput} from '@oclif/test'
import {readdir, readFile, stat} from 'node:fs/promises'
import {beforeEach, describe, expect, it, vi} from 'vitest'

import ExportsSecretsGenerate from './generate.command.js'

vi.mock('node:fs/promises', () => ({
  readdir: vi.fn(),
  readFile: vi.fn(),
  stat: vi.fn(),
}))

const readdirMock = vi.mocked(readdir)
const readFileMock = vi.mocked(readFile)
const statMock = vi.mocked(stat)

describe('exports secrets generate', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('errors when neither --file nor --dependencies is provided', async () => {
    const {error} = await captureOutput(async () => ExportsSecretsGenerate.run([]))
    expect(error?.message).to.contain('Provide at least one of --file or --dependencies')
  })

  it('outputs a stub secrets file for every placeholder found', async () => {
    statMock.mockResolvedValueOnce({isFile: () => true} as Awaited<ReturnType<typeof stat>>)
    readFileMock.mockResolvedValueOnce('{{WORKFORCE_CLI:WEBHOOKS:B:SECRET}}\n{{WORKFORCE_CLI:WEBHOOKS:A:SECRET}}')

    const {result, stdout} = await captureOutput(async () => ExportsSecretsGenerate.run(['--file', './export.json']))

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

    const {result} = await captureOutput(async () =>
      ExportsSecretsGenerate.run(['--dependencies', './export-dependencies']),
    )

    expect(result).toEqual({secrets: []})
  })
})
