import {afterEach, describe, expect, it, vi} from 'vitest'

import {Spinner} from './progress.js'

const originalIsTTY = process.stderr.isTTY

/** `isTTY` is a plain (non-accessor) property, so it must be redefined rather than spied on. */
function setTTY(isTTY: boolean): void {
  Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: isTTY})
}

describe('Spinner', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: originalIsTTY})
  })

  describe('countdown', () => {
    it('does nothing for waits under one second', () => {
      const spinner = new Spinner('Loading...').start()
      const writeSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
      writeSpy.mockClear()

      spinner.countdown(500, (secondsLeft) => `Waiting ${secondsLeft}s...`)

      expect(writeSpy).not.toHaveBeenCalled()
      spinner.stop()
    })

    it('prints a single line on a non-TTY terminal instead of ticking', () => {
      setTTY(false)
      const writeSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
      const spinner = new Spinner('Loading...').start()
      writeSpy.mockClear()

      spinner.countdown(2000, (secondsLeft) => `Waiting ${secondsLeft}s...`)

      expect(writeSpy).toHaveBeenCalledTimes(1)
      expect(writeSpy).toHaveBeenCalledWith('Waiting 2s...\n')
      spinner.stop()
    })

    it('ticks down every second on a TTY and restores the prior message', () => {
      vi.useFakeTimers()
      setTTY(true)
      const writeSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
      const spinner = new Spinner('Loading...').start()

      spinner.countdown(2000, (secondsLeft) => `Waiting ${secondsLeft}s...`)

      // The spinner's own 80ms render loop picks up the countdown text.
      vi.advanceTimersByTime(80)
      expect(writeSpy.mock.calls.at(-1)?.[0]).toContain('Waiting 2s...')

      vi.advanceTimersByTime(1000)
      expect(writeSpy.mock.calls.at(-1)?.[0]).toContain('Waiting 1s...')

      vi.advanceTimersByTime(1000)
      expect(writeSpy.mock.calls.at(-1)?.[0]).toContain('Loading...')

      spinner.stop()
    })
  })
})
