import {Flags} from '@oclif/core'
import {captureOutput} from '@oclif/test'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import * as credentials from '../lib/credentials.js'
import {input} from '../lib/prompts.js'
import {BaseCommandWithProfile} from './base-command-with-profile.js'

// Mock the terminal-reattachment primitives so the reattach branch can be
// asserted without touching a real controlling terminal (which would globally
// hijack `process.stdin` for the rest of the run).
const {destroyMock, openSyncMock, readStreamMock} = vi.hoisted(() => {
  const destroy = vi.fn()
  return {
    destroyMock: destroy,
    openSyncMock: vi.fn(),
    // Invoked with `new`, so it must be a constructable function (an arrow
    // function cannot be used as a constructor). Returning an object makes that
    // object the constructed instance.
    // eslint-disable-next-line prefer-arrow-callback
    readStreamMock: vi.fn(function () {
      return {destroy}
    }),
  }
})

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  return {...actual, openSync: openSyncMock}
})

vi.mock('node:tty', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:tty')>()
  return {
    ...actual,
    default: {...actual, ReadStream: readStreamMock},
    ReadStream: readStreamMock,
  }
})

const {inputMock} = vi.hoisted(() => ({
  inputMock: vi.fn<() => Promise<string>>(),
}))

vi.mock('../lib/prompts.js', () => ({
  input: inputMock,
}))

// A command that reads a value from stdin (via the `-` sentinel) which forces
// the base command to drain stdin and then reattach the controlling terminal.
class StdinCommand extends BaseCommandWithProfile<typeof StdinCommand> {
  static flags = {
    value: Flags.string(),
  }

  async run(): Promise<void> {
    const result = await this.resolveFlagFile('value')
    this.log(JSON.stringify(result))
  }
}

// A command that resolves a prompted flag BEFORE the stdin flag. This verifies
// that maybePreReadStdin() in init() makes flag resolution order irrelevant.
class MultiInputCommand extends BaseCommandWithProfile<typeof MultiInputCommand> {
  static flags = {
    file: Flags.string(),
    name: Flags.string(),
  }

  async run(): Promise<void> {
    // Intentionally prompts for name FIRST, then reads stdin for file.
    const nameResult = await this.resolveFlagValue('name', {
      prompt: () => input({message: 'Name'}),
    })
    const fileResult = await this.resolveFlagFile('file')
    this.log(JSON.stringify({file: fileResult, name: nameResult}))
  }
}

class MultiValueCommand extends BaseCommandWithProfile<typeof MultiValueCommand> {
  static flags = {
    input: Flags.string({multiple: true}),
  }

  async run(): Promise<void> {
    this.log(JSON.stringify(await this.resolveStdin()))
  }
}

/**
 * A minimal non-TTY stdin replacement that yields the given piped data once,
 * mirroring how a real piped `process.stdin` is consumed to EOF.
 */
function fakeStdin(data: string): NodeJS.ReadStream {
  return {
    isTTY: false,
    setEncoding: vi.fn(),
    async *[Symbol.asyncIterator]() {
      yield data
    },
  } as unknown as NodeJS.ReadStream
}

describe('BaseCommandWithProfile', () => {
  const originalPlatform = process.platform
  const originalStdinDescriptor = Object.getOwnPropertyDescriptor(process, 'stdin')
  const originalStderrIsTTY = process.stderr.isTTY

  function setPlatform(platform: NodeJS.Platform): void {
    Object.defineProperty(process, 'platform', {configurable: true, value: platform})
  }

  function setStdin(stream: NodeJS.ReadStream): void {
    Object.defineProperty(process, 'stdin', {configurable: true, get: () => stream})
  }

  beforeEach(() => {
    vi.clearAllMocks()
    openSyncMock.mockReturnValue(3)
    vi.spyOn(credentials, 'getDefaultProfile').mockResolvedValue('test-profile')
    vi.spyOn(credentials, 'getProfile').mockResolvedValue({hubId: 'test-hub-id', token: 'test-token'})

    setPlatform(originalPlatform)
    process.stderr.isTTY = originalStderrIsTTY
  })

  afterEach(() => {
    // Restore the globals that individual tests mutate so later specs are
    // unaffected (a leaked reattached stdin would break other tests).
    setPlatform(originalPlatform)
    process.stderr.isTTY = originalStderrIsTTY
    if (originalStdinDescriptor) {
      Object.defineProperty(process, 'stdin', originalStdinDescriptor)
    }
  })

  describe('terminal reattachment', () => {
    it('reads piped stdin and returns it as the flag value', async () => {
      process.stderr.isTTY = false
      setStdin(fakeStdin('piped contents'))

      const {stdout} = await captureOutput(async () => StdinCommand.run(['--value', '-']))
      expect(JSON.parse(stdout)).toEqual({source: 'stdin', value: 'piped contents'})
    })

    it('does not reattach a terminal when stderr is not a TTY', async () => {
      process.stderr.isTTY = false
      setStdin(fakeStdin('piped contents'))

      await captureOutput(async () => StdinCommand.run(['--value', '-']))

      expect(openSyncMock).not.toHaveBeenCalled()
      expect(readStreamMock).not.toHaveBeenCalled()
    })

    it('reattaches the POSIX controlling terminal (/dev/tty) after draining stdin', async () => {
      setPlatform('linux')
      process.stderr.isTTY = true
      setStdin(fakeStdin('piped contents'))

      await captureOutput(async () => StdinCommand.run(['--value', '-']))

      expect(openSyncMock).toHaveBeenCalledWith('/dev/tty', 'r')
      expect(readStreamMock).toHaveBeenCalledWith(3)
      // The controlling terminal is closed in finally() so it can't keep the
      // event loop alive.
      expect(destroyMock).toHaveBeenCalledOnce()
    })

    it('reattaches the Windows console input (CONIN$) after draining stdin', async () => {
      setPlatform('win32')
      process.stderr.isTTY = true
      setStdin(fakeStdin('piped contents'))

      await captureOutput(async () => StdinCommand.run(['--value', '-']))

      expect(openSyncMock).toHaveBeenCalledWith(String.raw`\\.\CONIN$`, 'r')
      expect(readStreamMock).toHaveBeenCalledWith(3)
      expect(destroyMock).toHaveBeenCalledOnce()
    })

    it('points process.stdin at the reattached terminal stream', async () => {
      setPlatform('win32')
      process.stderr.isTTY = true
      setStdin(fakeStdin('piped contents'))

      await captureOutput(async () => StdinCommand.run(['--value', '-']))

      const reattached = readStreamMock.mock.results[0].value
      expect(process.stdin).toBe(reattached)
    })

    it('leaves stdin untouched when the controlling terminal cannot be opened', async () => {
      setPlatform('win32')
      process.stderr.isTTY = true
      const stdin = fakeStdin('piped contents')
      setStdin(stdin)
      openSyncMock.mockImplementation(() => {
        throw new Error('ENOENT')
      })

      const {stdout} = await captureOutput(async () => StdinCommand.run(['--value', '-']))

      expect(readStreamMock).not.toHaveBeenCalled()
      expect(destroyMock).not.toHaveBeenCalled()
      expect(process.stdin).toBe(stdin)
      expect(JSON.parse(stdout)).toEqual({source: 'stdin', value: 'piped contents'})
    })
  })

  describe('stdin pre-read', () => {
    it('resolves the stdin flag correctly when a prompted flag is resolved first', async () => {
      process.stderr.isTTY = false
      setStdin(fakeStdin('piped contents'))
      inputMock.mockResolvedValue('prompted-name')

      const {stdout} = await captureOutput(async () => MultiInputCommand.run(['--file', '-']))

      expect(JSON.parse(stdout)).toEqual({
        file: {source: 'stdin', value: 'piped contents'},
        name: {source: 'the provided contents', value: 'prompted-name'},
      })
    })

    it('reattaches the terminal during init() — before any prompts in run() execute', async () => {
      setPlatform('linux')
      process.stderr.isTTY = true
      setStdin(fakeStdin('piped contents'))
      inputMock.mockResolvedValue('prompted-name')

      await captureOutput(async () => MultiInputCommand.run(['--file', '-']))

      // Terminal was re-attached once, during init(), before run() started.
      expect(openSyncMock).toHaveBeenCalledWith('/dev/tty', 'r')
      expect(openSyncMock).toHaveBeenCalledOnce()
    })

    it('pre-reads stdin when "-" is one of several values of a multiple flag', async () => {
      process.stderr.isTTY = false
      setStdin(fakeStdin('piped contents'))

      const {stdout} = await captureOutput(async () => MultiValueCommand.run(['--input', 'a.json', '--input', '-']))

      expect(JSON.parse(stdout)).toBe('piped contents')
    })

    it('does not drain stdin when no flag uses the "-" sentinel', async () => {
      process.stderr.isTTY = false
      const stdin = fakeStdin('piped contents')
      setStdin(stdin)
      inputMock.mockResolvedValue('prompted-name')

      await captureOutput(async () => MultiInputCommand.run(['--name', 'explicit-name']))

      // stdin was never consumed — no reattachment needed.
      expect(openSyncMock).not.toHaveBeenCalled()
      expect(process.stdin).toBe(stdin)
    })
  })
})
