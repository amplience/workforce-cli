import {Flags} from '@oclif/core'
import {captureOutput} from '@oclif/test'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import * as credentials from '../lib/credentials.js'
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
    default: {...actual.default, ReadStream: readStreamMock},
    ReadStream: readStreamMock,
  }
})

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

describe('BaseCommandWithProfile terminal reattachment', () => {
  const originalPlatform = process.platform
  const originalStdinDescriptor = Object.getOwnPropertyDescriptor(process, 'stdin')
  const originalStdoutIsTTY = process.stdout.isTTY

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
    process.stdout.isTTY = originalStdoutIsTTY
  })

  afterEach(() => {
    // Restore the globals that individual tests mutate so later specs are
    // unaffected (a leaked reattached stdin would break other tests).
    setPlatform(originalPlatform)
    process.stdout.isTTY = originalStdoutIsTTY
    if (originalStdinDescriptor) {
      Object.defineProperty(process, 'stdin', originalStdinDescriptor)
    }
  })

  it('reads piped stdin and returns it as the flag value', async () => {
    process.stdout.isTTY = false
    setStdin(fakeStdin('piped contents'))

    const {stdout} = await captureOutput(async () => StdinCommand.run(['--value', '-']))
    expect(JSON.parse(stdout)).toEqual({source: 'stdin', value: 'piped contents'})
  })

  it('does not reattach a terminal when stdout is not a TTY', async () => {
    process.stdout.isTTY = false
    setStdin(fakeStdin('piped contents'))

    await captureOutput(async () => StdinCommand.run(['--value', '-']))

    expect(openSyncMock).not.toHaveBeenCalled()
    expect(readStreamMock).not.toHaveBeenCalled()
  })

  it('reattaches the POSIX controlling terminal (/dev/tty) after draining stdin', async () => {
    setPlatform('linux')
    process.stdout.isTTY = true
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
    process.stdout.isTTY = true
    setStdin(fakeStdin('piped contents'))

    await captureOutput(async () => StdinCommand.run(['--value', '-']))

    expect(openSyncMock).toHaveBeenCalledWith(String.raw`\\.\CONIN$`, 'r')
    expect(readStreamMock).toHaveBeenCalledWith(3)
    expect(destroyMock).toHaveBeenCalledOnce()
  })

  it('points process.stdin at the reattached terminal stream', async () => {
    setPlatform('win32')
    process.stdout.isTTY = true
    setStdin(fakeStdin('piped contents'))

    await captureOutput(async () => StdinCommand.run(['--value', '-']))

    const reattached = readStreamMock.mock.results[0].value
    expect(process.stdin).toBe(reattached)
  })

  it('leaves stdin untouched when the controlling terminal cannot be opened', async () => {
    setPlatform('win32')
    process.stdout.isTTY = true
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
