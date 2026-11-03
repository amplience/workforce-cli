/** Statuses after which a run no longer uses a concurrency slot. */
export const TERMINAL_RUN_STATUSES = new Set(['ABORTED', 'COMPLETE', 'EXPIRED', 'FAILED', 'PAUSED'])
