import {openSync} from 'node:fs'
import tty from 'node:tty'

/**
 * Reads all data piped to stdin and returns it as a UTF-8 string.
 *
 * `onNoInput` is invoked (and must throw/exit) when stdin is already an
 * interactive terminal, since there is nothing to read in that case.
 */
export async function readPipedStdin(onNoInput: () => never): Promise<string> {
  const {stdin} = process

  if (stdin.isTTY) {
    onNoInput()
  }

  stdin.setEncoding('utf8')

  let data = ''
  for await (const chunk of stdin) {
    data += chunk
  }

  return data
}

/**
 * Re-point `process.stdin` at the controlling terminal (`/dev/tty` on POSIX,
 * `\\.\CONIN$` on Windows) so interactive prompts can keep working after
 * piped stdin has been drained to EOF. Only done when stderr is a TTY —
 * that's where prompts are shown, and stdout is often redirected to a file.
 * Returns the reattached stream (the caller should `destroy()` it on exit, as
 * an open handle would otherwise keep the event loop alive), or `undefined`
 * if no controlling terminal could be opened.
 */
export function reattachTerminalStdin(): tty.ReadStream | undefined {
  if (!process.stderr.isTTY) {
    return undefined
  }

  const terminalDevice = process.platform === 'win32' ? String.raw`\\.\CONIN$` : '/dev/tty'

  try {
    const fd = openSync(terminalDevice, 'r')
    const terminalStdin = new tty.ReadStream(fd)

    Object.defineProperty(process, 'stdin', {
      configurable: true,
      enumerable: true,
      get: () => terminalStdin,
    })

    return terminalStdin
  } catch {
    return undefined
  }
}
