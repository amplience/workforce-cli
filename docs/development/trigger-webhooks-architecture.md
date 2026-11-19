# `flows trigger webhooks` architecture

How the `workforce flows trigger webhooks` command is built. For what it does from a user's point of view see [trigger-flows-in-bulk.md](../user-guides/trigger-flows-in-bulk.md); read that first.

All code lives in [src/commands/flows/trigger/webhooks/](../../src/commands/flows/trigger/webhooks). Unlike most commands it is split into several services, because it is a long-running, resumable process rather than a single request. As elsewhere, `index.ts` is the only file oclif discovers: `*.command.*`, `*.service.*` and `*.presenter.*` are excluded by the `globPatterns` in `package.json`, so everything can sit side by side.

## Modules

| File | Responsibility |
| --- | --- |
| `webhooks.command.ts` | Flags, prompts, wiring and the final exit code. Extends `BaseCommandWithProfile`. Decides resume vs. restart. Owns no state of its own. |
| `webhooks.service.ts` | `resolveWebhookTarget()` (validates the saved webhook against the hub) and `triggerPayloads()`, the send loop: hourly limiter, 429 backoff, retries, HMAC signing, concurrency waiting and applying run updates to state. |
| `webhooks.state.service.ts` | The persisted run: `findRun`, `createRun`, `archiveRun`, and the `RunStore` returned by both. Two on-disk layouts (JSONL, folder) behind one `Layout` interface. |
| `webhooks.tracker.service.ts` | `RunTracker`: matches sent webhooks to hub runs by correlation id and follows each run to a terminal status. |
| `webhooks.output.service.ts` | `--collect-output`: extracts outputs from run events and writes them in the shape of the input. |
| `webhooks.run-status.service.ts` | `TERMINAL_RUN_STATUSES`, shared by the service and the tracker. |
| `webhooks.presenter.ts` | Pure rendering: spinner/progress reporter, summary tables, log lines. |
| `webhooks.command.test-utils.ts` | Fixtures shared by the command specs (`useRunFixture`, `mockFetch`, `rawWebhook`, `withTty`). |

Shared helpers used from `src/lib/`:

| File | Used for |
| --- | --- |
| `payload-source.ts` | Opens a `.jsonl` file or a folder as a stream of `PayloadItem`s, yielding bad records as errors instead of throwing. |
| `rate-limiter.ts` | `createRateLimiter().throttle()` — the rolling-window hourly limit. `handleRateLimited` is **not** used; 429 backoff is implemented in `triggerPayloads()` because it must never give up. |
| `webhook-signature.ts` | `signBody()` for HMAC webhooks. |
| `import/reporter.ts` (`ImportReporter`) and `file-logger.ts` | The `--log-file` action log and the `[dry-run]` prefix, shared with the import commands. |
| `progress.ts` (`Spinner`) | Progress on stderr. |

Cross-command reuse: `fetchWebhookListener` (`webhooks/get`), `fetchContentFlowRuns` (`flows/runs/list`), `fetchContentFlowRun` (`flows/runs/get`) and `fetchFlowRunEvents` (`flows/runs/events`).

## Control flow

```
command.run()
  resolve --name / --payloads            (prompts when omitted)
  prepare()
    resolveWebhookTarget()               validates hub, URL, hourly limit, HMAC secret
    startRun()
      findRun()                          reads manifest + state files, repairs bucket files
      shouldResume()                     only when a previous run exists and neither --resume nor --restart is given: confirm(), or error without a TTY
      createRun()                        archives any existing dir, then starts clean
  run.startSession()                     appends to manifest.history; no-op if nothing to do
  triggerPayloads()
    reconcileInProgress()                resume: re-track in-progress items, re-send only if no run found
    for each item without state:
      waitForFreeSlot()                  poll tracker while activeCount >= --max-concurrency
      state.begin(ref, correlationId)    → in-progress, BEFORE the request
      deliver()                          sign, throttle, POST, retry/backoff
        state.update(ref, {sentAt})      only once the hub accepted it
        tracker.track(correlationId)
    waitUntilActiveBelow(1)              poll until every run has finished
  run.finishSession()                    only on success, so an interrupted session stays "unfinished"
  render summary; this.error() if any failed
```

`--dry-run` takes the same path with `readOnly` on the store and `dryRun` on `triggerPayloads`. That is deliberate: the preview must make the same decisions as a real run (including the resume prompt), so every side effect is guarded at the lowest level (`RunStore` skips disk writes but still *reports* them, `send()` returns early) rather than by branching in the command.

## Correlation and run tracking

The hub's webhook endpoint does not say which run it started. `deliver()` therefore injects `amp:flow-cli:id` (a `randomUUID()`) into the body, and `RunTracker` finds it:

1. `refresh()` fetches the 50 most recent runs of the hub.
2. For runs it is already following (`active`) it reports status changes, fetching a run directly if it has fallen off that page.
3. For unmatched runs created since the tracker started (minus a 60 s clock-skew allowance, or since the earliest resumed `sentAt`), it fetches events in batches of 5 and searches `messages`, `inMessages` and `outMessages` for the field, recursively.
4. A match moves the correlation id from `pending` to `active`; a terminal status (`TERMINAL_RUN_STATUSES`) removes it from `active`.

`activeCount()` = `pending.size + active.size`, which is what the concurrency limit compares against. `expireStale(timeoutMs)` drops webhooks pending longer than `--match-timeout`.

The tracker is only polled while the send loop is blocked on concurrency, at the end of the run, and once during `reconcileInProgress()` — never in the background.

`applyRunUpdates()` in `webhooks.service.ts` turns tracker updates into state transitions: `COMPLETE` → `completed`; `FAILED`/`ABORTED`/`EXPIRED` → `failed`; anything else (including `PAUSED`, which is terminal for slot accounting but not for the item) → state `update()` only, leaving the item in progress.

## Rate limiting

Three mechanisms, deliberately independent (see the comments in `triggerPayloads()`):

- **Hourly limit** — the in-memory rolling-window limiter, created from the saved `limitPerHour`. Every request *attempt* takes a slot first. It cannot see other processes.
- **429 backoff** — `waitOutRateLimit()`: 30 s doubling per consecutive 429, capped at 15 min, ±20 % jitter (cap applied last). No retry limit. Reset by any accepted request.
- **Other failures** — 5xx and network/timeout errors retry up to `MAX_RETRIES` (3) with 1 s doubling; other statuses fail immediately.

Sending is strictly sequential, so waiting inside `send()` stops all sending.

## The persisted run (`webhooks.state.service.ts`)

A run is identified by `runDirFor()`: `<stateDir>/trigger/<slug(profile)>/<slug(webhook)>-<sha256(absolute inputPath)[0..8]>`. Profile + webhook + input path is the whole identity — nothing about the input's *content* is hashed, because resume matches items by `ref` (`line N` or file name) and the input is allowed to grow.

### Items

Each item has an `ItemState` file at `state/<ref>.json` (`stateFileName()`), with `status` `in-progress | completed | failed`; "pending" is simply *no state file*. The timeline (`events`) is append-only: `moved`, `run-status`, `sent`. `session` is the session that first handled the item and never changes.

### Layouts

`Layout` hides how items are physically bucketed:

- **JSONL** — `in-progress.jsonl`, `completed.jsonl`, `failed.jsonl`. Raw line text is held in memory only for items that are not yet completed or failed; `in-progress.jsonl` is rewritten atomically on each change, the other two are appended to.
- **Folder** — `in-progress/`, `completed/`, `failed/`. A file is *copied* from the input on its first move and *renamed* between buckets afterwards. The input is never moved or modified.

### Crash safety

Invariants that the rest of the code relies on:

- The state file is written **before** the item is moved between buckets. `Layout.repair()` runs on every `openRun()` and rebuilds the buckets from the state files, so a crash between the two writes is corrected on the next resume.
- `begin()` records the item as in progress **before** the request is made, and `sentAt` is only set **after** the hub accepts it. On resume an in-progress item with neither `sentAt` nor `runId` is the only case that may need re-sending, and it is first looked up by correlation id; re-sends reuse the original id.
- `writeFileAtomic()` (write `.tmp`, rename) is used for state files, the manifest and `in-progress.jsonl`.
- `finishSession()` is called outside the `finally` block, so a failed or interrupted session keeps no `endedAt` in `manifest.history`.
- Pending items are never stored: the store only ever reads them from the original input (`source.items()` skips every `ref` that has state). That is why failed items are **not** retried on resume.
- `createRun()` validates the input before archiving anything, so a bad path cannot cost the user a previous run. Any existing directory — including a leftover with no manifest — is archived to `<dir>.archived-<timestamp>` first.

### Read-only mode

`findRun`/`createRun` accept `{readOnly: true}` for `--dry-run`. State changes stay in memory, `repair()` does not touch disk, folder payloads missing from `in-progress/` are read from the original, and `report()` words every log line as "would be". Keep any new file write behind the store (or the `readOnly` flag) so a dry run stays side-effect free.

## Output collection (`webhooks.output.service.ts`)

`createRunOutputs()` is created only when `--collect-output` is passed and the run is not a dry run. Its output root is the run directory unless `--collect-output-dir` overrides it. `collect()` is called from `applyRunUpdates()` **before** the matching items are marked completed, so a crash re-collects instead of losing output. For each name it takes the last `ContentFlowRunActionResultEvent` (of the final `OUTPUT_EVENT_WINDOW` = 5 events) whose `inMessages.in.name` matches, then the `out` port messages whose content type is `application/json`. Records are `{correlationId, data, name, ref, runId}`; a `(runId, name)` pair already in the output file is skipped, which is what makes re-collection idempotent. `collect()` never throws: failures are returned as `error`/`missing` and surfaced as a warning, never as an item failure.

## Presentation

`webhooks.presenter.ts` has no I/O of its own beyond the `Spinner` and `ImportReporter` it is handed: `renderSummary()` and `summaryLogLines()` return strings, `checkLines()` builds the lines shared by real and dry runs, and `createTriggerReporter()` adapts the callbacks in `TriggerOptions` (`onSent`, `onFailure`, `onRateLimited`, `onHourlyLimit`, `onMatched`, `onRunStatus`, …) to the spinner and log. Progress goes to stderr, only the summary and the `Output:` line go to stdout (`this.log`), and the log never receives payloads, headers or secrets — keep it that way when adding log lines.

## Testing

Specs are co-located and follow the repo convention of calling the command's `run()` directly. Because the process is slow and stateful, `triggerPayloads()` takes every time- and I/O-related dependency as an option (`fetch`, `now`, `sleep`, `random`, `limiter`, `maxRetries`, `rateLimit*Ms`, `concurrency.tracker`, `concurrency.pollIntervalMs`) so the service specs run in milliseconds. Command-level specs use the helpers in `webhooks.command.test-utils.ts` with a temporary `--state-dir`, and mock `createHubRunTracker` with a tracker that completes each run on the next poll.

| Spec | Covers |
| --- | --- |
| `webhooks.service.spec.ts` | Target validation, signing, limiter, 429/5xx handling, concurrency, resume reconciliation. |
| `webhooks.state.service.spec.ts` | Layouts, repair after crashes, sessions and manifest, archive, read-only mode. |
| `webhooks.tracker.service.spec.ts` | Matching, status changes, expiry. |
| `webhooks.output.service.spec.ts` | Event extraction and the two output shapes. |
| `webhooks.presenter*.spec.ts` | Summary tables, log lines, spinner reporter. |
| `webhooks.command*.spec.ts` | End to end: resume/restart prompts, log file, dry run, output collection. |

## Extending

- **A new setting** that changes behaviour across sessions belongs in `SessionSettings` so it is recorded in `manifest.history`.
- **A new item status or event** must be handled in `describeEvent()`, the `Layout` implementations, `counts()` and `repair()`, and be backwards compatible with `loadStates()` reading older state files (it already defaults missing `events` and `session`).
- **A new failure cause** goes through `recordFailure()` so the item moves to `failed`, the state file records the message/HTTP status, and the counts and reporter stay consistent. Pass `alreadyCounted` only for items previously counted as succeeded.
- When the command's flags or description change, update [the user documentation](../user-guides/trigger-flows-in-bulk.md) and the generated section in [flows.md](../commands/flows.md) (`pnpm docs:build` regenerates the latter, after `pnpm build`).
