/**
 * Shared layer: opens the pseudo-terminal a spec drives the CLI in, and records it to an MP4 named after the test
 * (`e2e/recordings/<spec file>/<test name>.mp4`, git-ignored) so a run can be watched back, including a failure.
 */
import {type CreateTerminalOptions, withTerminal} from '@microsoft/tui-test/test'
import {spawnSync} from 'node:child_process'
import {mkdir} from 'node:fs/promises'
import path from 'node:path'
import {expect} from 'vitest'

type Terminal = Parameters<Parameters<typeof withTerminal>[1]>[0]

const recordingsDirectory = path.join(import.meta.dirname, '..', 'recordings')

function assertFfmpegInstalled(): void {
  if (spawnSync('ffmpeg', ['-version']).status !== 0) {
    throw new Error('ffmpeg is required to record the e2e terminal sessions. Install it, for example "brew install ffmpeg".')
  }
}

// Spec and test names become a directory and a file name, so keep only characters that are safe in both.
const toFileName = (name: string) => name.replaceAll(/[^\w.-]+/g, '-').replaceAll(/^-+|-+$/g, '')

function recordingPath(): string {
  const {currentTestName = 'test', testPath = 'spec'} = expect.getState()
  const spec = path.basename(testPath).replace(/\.e2e\.ts$/, '')
  return path.join(recordingsDirectory, toFileName(spec), `${toFileName(currentTestName)}.mp4`)
}

/** Runs `callback` in a fresh terminal, recording it from start to finish. Call it from inside a test. */
export async function inRecordedTerminal<T>(
  options: CreateTerminalOptions,
  callback: (terminal: Terminal) => Promise<T> | T,
): Promise<T> {
  assertFfmpegInstalled()
  const file = recordingPath()
  await mkdir(path.dirname(file), {recursive: true})

  return withTerminal(options, async (terminal) => {
    await terminal.startRecording(file)
    try {
      return await callback(terminal)
    } finally {
      await terminal.stopRecording()
    }
  })
}
