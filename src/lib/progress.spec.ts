import {afterEach, describe, expect, it, vi} from 'vitest'

import {Spinner} from './progress.js'

const originalIsTTY = process.stderr.isTTY

/** `isTTY` is a plain (non-accessor) property, so it must be redefined rather than spied on. */
function setTTY(isTTY: boolean): void {
  Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: isTTY})
}

const ESC = '\u001B'

function writes(spy: {mock: {calls: unknown[][]}}): string[] {
  return spy.mock.calls.map(([chunk]) => String(chunk))
}

describe('Spinner', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    Object.defineProperty(process.stderr, 'isTTY', {configurable: true, value: originalIsTTY})
  })

  describe('setDetails', () => {
    it('draws the rows under the spinner and redraws them over the previous ones on a TTY', () => {
      vi.useFakeTimers()
      setTTY(true)
      const writeSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
      const spinner = new Spinner('Working').start()

      const last = () => writes(writeSpy).at(-1) as string

      spinner.setDetails(['one', 'two'])
      vi.advanceTimersByTime(80)
      expect(last().startsWith(`\r${ESC}[K`)).toBe(true)
      expect(last().endsWith(` Working\n\r${ESC}[Kone\n\r${ESC}[Ktwo`)).toBe(true)

      vi.advanceTimersByTime(80)
      expect(last().startsWith(`${ESC}[2A\r${ESC}[K`)).toBe(true)
      expect(last().endsWith(` Working\n\r${ESC}[Kone\n\r${ESC}[Ktwo`)).toBe(true)
      spinner.stop()
    })

    it('calls a function for the rows on every redraw', () => {
      vi.useFakeTimers()
      setTTY(true)
      const writeSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
      const spinner = new Spinner('Working').start()
      let ticks = 0
      spinner.setDetails((frame) => [`${frame} tick ${++ticks}`])

      vi.advanceTimersByTime(160)

      const [spinnerLine, row] = (writes(writeSpy).at(-1) as string).split('\n')
      const frame = spinnerLine.split(`${ESC}[K`)[1].split(' ')[0]
      expect(row).toBe(`\r${ESC}[K${frame} tick 2`)
      spinner.stop()
    })

    it('clears the rows that are no longer shown', () => {
      vi.useFakeTimers()
      setTTY(true)
      const writeSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
      const spinner = new Spinner('Working').start()
      spinner.setDetails(['one', 'two'])
      vi.advanceTimersByTime(80)

      spinner.setDetails(['one'])
      vi.advanceTimersByTime(80)

      const last = writes(writeSpy).at(-1) as string
      expect(last.startsWith(`${ESC}[2A`)).toBe(true)
      expect(last.endsWith(` Working\n\r${ESC}[Kone${ESC}[J`)).toBe(true)
      spinner.stop()
    })

    it('removes the rows when it stops', () => {
      vi.useFakeTimers()
      setTTY(true)
      const writeSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
      const spinner = new Spinner('Working').start()
      spinner.setDetails(['one', 'two'])
      vi.advanceTimersByTime(80)

      spinner.stop()

      expect(writes(writeSpy).at(-1)).toBe('\u001B[2A\r\u001B[J')
    })

    it('keeps the rows below a persisted message', () => {
      vi.useFakeTimers()
      setTTY(true)
      const writeSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
      const spinner = new Spinner('Working').start()
      spinner.setDetails(['one'])
      vi.advanceTimersByTime(80)

      spinner.persist('✗ failed')

      const output = writes(writeSpy).join('')
      expect(output).toContain('\u001B[1A\r\u001B[J✗ failed\n')
      expect(writes(writeSpy).at(-1)).toContain('one')
      spinner.stop()
    })

    it('writes nothing for the rows when not on a TTY', () => {
      setTTY(false)
      const writeSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
      const spinner = new Spinner('Working').start()
      writeSpy.mockClear()

      spinner.setDetails(['one'])
      spinner.stop()

      expect(writeSpy).not.toHaveBeenCalled()
    })
  })

  describe('countdown', () => {
    it('does nothing for waits under one second', () => {
      const writeSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
      const spinner = new Spinner('Loading...').start()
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
