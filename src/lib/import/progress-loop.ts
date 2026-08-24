import type {RateLimitListener} from '../rate-limiter.js'

import {Spinner} from '../progress.js'
import {describeRateLimitWait, setRateLimitListener} from '../rate-limiter.js'

const noopListener: RateLimitListener = () => {}

export type ProgressOptions<TItem, TResult> = {
  /** Spinner text for an item, excluding the progress percentage prefix. */
  label: (item: TItem, index: number) => string
  /** Called after each item resolves, e.g. to log or persist a result line. */
  onResult?: (result: TResult, item: TItem, index: number, spinner: Spinner) => void
  /** Process a single item, returning its result. */
  process: (item: TItem, index: number) => Promise<TResult>
  /** Reuse an already-started spinner instead of creating one — the caller owns starting/stopping it. */
  spinner?: Spinner
}

/**
 * Run an async `process` over `items` sequentially while animating a spinner
 * with a `[NN%]` progress prefix. Creates and stops its own spinner (showing a
 * rate-limit countdown while one is active) unless one is passed in via
 * `options.spinner`, in which case the caller owns its lifecycle — including
 * any rate-limit countdown. Results are returned in input order.
 */
export async function forEachWithProgress<TItem, TResult>(
  items: TItem[],
  options: ProgressOptions<TItem, TResult>,
): Promise<TResult[]> {
  const {label, onResult, process} = options
  const results: TResult[] = []
  const ownsSpinner = options.spinner === undefined
  const spinner = options.spinner ?? new Spinner('').start()
  let previousListener: RateLimitListener = noopListener

  if (ownsSpinner) {
    previousListener = setRateLimitListener((wait) => spinner.countdown(wait.waitMs, describeRateLimitWait(wait)))
  }

  try {
    for (const [index, item] of items.entries()) {
      const percent = Math.round(((index + 1) / items.length) * 100)
      const progress = `[${percent}%]`.padStart(6)
      spinner.update(`${progress} ${label(item, index)}`)

      // eslint-disable-next-line no-await-in-loop
      const result = await process(item, index)
      results.push(result)
      onResult?.(result, item, index, spinner)
    }
  } finally {
    if (ownsSpinner) {
      spinner.stop()
      setRateLimitListener(previousListener)
    }
  }

  return results
}
