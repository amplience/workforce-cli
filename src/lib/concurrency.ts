/**
 * Run `fn` over `items` with at most `concurrency` in flight at once. Results
 * are returned in input order regardless of completion order.
 */
export async function mapWithConcurrency<TItem, TResult>(
  items: TItem[],
  concurrency: number,
  fn: (item: TItem, index: number) => Promise<TResult>,
): Promise<TResult[]> {
  const results: TResult[] = Array.from({length: items.length})
  let nextIndex = 0

  async function worker(): Promise<void> {
    for (;;) {
      const index = nextIndex
      nextIndex += 1
      if (index >= items.length) {
        return
      }

      // eslint-disable-next-line no-await-in-loop -- each worker processes its share of items sequentially by design
      results[index] = await fn(items[index], index)
    }
  }

  const workerCount = Math.max(1, Math.min(concurrency, items.length))
  await Promise.all(Array.from({length: workerCount}, worker))

  return results
}
