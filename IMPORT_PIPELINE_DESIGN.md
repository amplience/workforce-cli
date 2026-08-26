# Design: A modular feature pipeline for imports

**Status:** Proposed
**Supersedes:** nothing — complements [IMPORT_EXPORT_ARCHITECTURE.md](IMPORT_EXPORT_ARCHITECTURE.md), which describes the system as it is today.

---

## 1. Context

Recent work added two cross-cutting features to the import process:

- **Secret placeholder resolution** (`--secrets-file`)
- **String substitution** (`--substitutions-file`)

Both were valuable, but each required editing the same handful of files in the same handful of places. The result was that the two pieces of work blocked each other, and merging them was expensive. `src/base-commands/import-base-command.ts` is now 585 lines and grows with every feature; its spec is 434 lines and does the same.

This document proposes an architecture where **adding an import feature means creating one new file and appending one line to a registry**.

---

## 2. Problem analysis

### 2.1 Two near-duplicate mega-methods

[`runImport`](src/base-commands/import-base-command.ts) and [`importWithDependencies`](src/base-commands/import-base-command.ts) both perform the same prologue:

```
resolve --file  →  resolve secrets  →  resolve substitutions
  →  applyAndReport(secrets)  →  applyAndReport(substitutions)
  →  parseItems  →  confirm  →  logReplacements(secrets)
  →  logReplacements(substitutions)  →  import
```

They differ only in what happens after parsing. Any feature that participates in the prologue must therefore be written, reviewed and tested twice, in two large methods that sit ~180 lines apart in the same file — a structural guarantee of merge conflicts between concurrent feature branches.

### 2.2 A single feature is smeared across ~8 files

Adding `--substitutions-file` required changes to:

| File                                               | Change                                                                                                                                                                                        |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/base-commands/import-base-command.ts`         | `importFlags`, `ImportFlagValues`, `resolveMappingFile`, `resolveSubstitutions`, `runImport`, `importWithDependencies`, `logReplacements`, two `confirmUnresolved`/`confirmUnused` call pairs |
| `src/lib/import/substitution-files.ts`             | `parseSubstitutionsFile`, `findRemainingMappings`, `applyAndReport`                                                                                                                           |
| `src/commands/shared/import-transports.service.ts` | `buildDependencyStages` signature + body                                                                                                                                                      |
| `src/base-commands/import-base-command.spec.ts`    | new cases interleaved with existing ones                                                                                                                                                      |
| `src/lib/import/substitution-files.spec.ts`        | new suite                                                                                                                                                                                     |
| docs                                               | `IMPORT_EXPORT_ARCHITECTURE.md`                                                                                                                                                               |

Every one of those is a file another feature branch is also editing.

### 2.3 Two separate injection points for the same concern

Text transforms are applied to the **main file** inside the base command, and to **dependency files** inside `buildDependencyStages`, via:

```ts
onApplyReplacements?: (
  result: MappingApplyResult,
  filePath: string,
  type: 'secrets' | 'substitutions',
) => void
```

The `type` union is an enum that must be widened for every new transform, and the caller then has to fan the result back out into the right pair of `Set`s. Two code paths, one concern.

### 2.4 `dryRun` is a boolean threaded through every layer

`flags['dry-run']` → `importParsed` → `ImportContext.dryRun` → `engine.apply` → `orchestrate` options → `outcomeLinePrefix(dryRun)` at ~12 call sites → `dryRunPlaceholderId`. Plus a guard in each confirmation helper:

```ts
if (count === 0 || dryRun) return
```

Every new message and every new confirmation has to remember to handle dry-run, in the same way, by hand.

### 2.5 Reporting is hand-paired

Almost every user-facing message is emitted twice, explicitly:

```ts
this.logToStderr(`${prefix}${noun} ${placeholder} in ${source} was not replaced by --${type}-file`)
log?.write([`${prefix}${noun} ${placeholder} in ${source} was not replaced by --${type}-file`])
```

Easy to forget one half; impossible to reuse.

---

## 3. Goals and non-goals

### Goals

- **G1.** Adding an import feature touches one new file plus one registry line.
- **G2.** A feature is applied identically to the main file and to every dependency file, by construction.
- **G3.** Dry-run behaviour is expressed once, not re-derived at every call site.
- **G4.** Concurrent feature branches do not conflict.
- **G5.** Existing command-level behaviour is unchanged — the command snapshot specs should not need editing.

### Non-goals

- Changing the import **engine** ([`src/lib/import/engine.ts`](src/lib/import/engine.ts)), the `ImporterDefinition` contract, or the per-entity importers. Those are already well factored and are not the source of the pain.
- Changing the export side. (`ExportBaseCommand` is 97 lines and is not currently a bottleneck. If it becomes one, the same pattern applies.)
- Changing the CLI surface. Flags, output and exit codes stay as they are.

---

## 4. Target architecture

### 4.1 The `ImportFeature` contract

```ts
// src/lib/import/pipeline/feature.ts

/** Where a blob of import content came from — the main file, or one dependency file. */
export type ImportSource = {kind: 'dependency'; entityKind: EntityKind; path: string} | {kind: 'main'; path: string}

export type ImportFeature<S = unknown> = {
  /** Stable identifier, used in log lines and in error messages. */
  name: string

  /** oclif flags contributed by this feature. Merged into `importFlags`. */
  flags?: FlagInput

  /**
   * Read and validate this feature's flags once, before any work happens.
   * Returning `undefined` disables the feature for this run.
   */
  setup?(ctx: ImportRunContext): Promise<S | undefined>

  /** Transform raw file contents before parsing. Called for every `ImportSource`. */
  transformContents?(contents: string, source: ImportSource, state: S): string

  /** Transform a parsed item before it reaches the engine. */
  transformItem?<I>(item: I, ctx: ImportRunContext, state: S): I

  /** Emit warnings and request confirmations, after all transforms, before any mutation. */
  preflight?(state: S, reporter: Reporter): Promise<Gate[]>

  /** Observe each item outcome, e.g. to accumulate feature-specific counts. */
  onOutcome?(kind: string, outcome: ImportOutcome, state: S): void

  /** Contribute rows to the final summary table. */
  summary?(state: S): SummaryRow[]
}
```

`ImportSource` replaces the `'secrets' | 'substitutions'` discriminator **and** the `onApplyReplacements` callback. A feature no longer knows or cares whether it is looking at the main file or `brands.jsonl` — and cannot accidentally handle only one of them.

### 4.2 Fixed phases; features opt in

The pipeline is a fixed, linear sequence. Features attach to phases; they never control ordering themselves.

| #   | Phase               | Owner                 | Notes                                                            |
| --- | ------------------- | --------------------- | ---------------------------------------------------------------- |
| 1   | Resolve input       | core                  | `resolveFlagFile('file')` — unchanged                            |
| 2   | `setup`             | features              | Flags read once; feature either enables or disables              |
| 3   | `transformContents` | features              | Registry order. Runs over main file **and** each dependency file |
| 4   | Parse               | core                  | `def.parse` — unchanged                                          |
| 5   | `transformItem`     | features              | Structural transforms, e.g. reference rewriting                  |
| 6   | `preflight`         | core, fed by features | Warnings collected; **one** aggregated confirmation              |
| 7   | Execute             | core                  | `importItem` / `orchestrate` — unchanged                         |
| 8   | Report              | core, fed by features | Log lines + summary rows                                         |

Phase 6 is a notable improvement in its own right: today a run with unresolved secrets _and_ unused secrets _and_ unresolved substitutions _and_ unused substitutions asks the user four separate yes/no questions. Aggregating them into one preflight report with a single confirmation is both better UX and less code per feature.

### 4.3 Supporting types

```ts
/** A reason the run should pause for confirmation. */
export type Gate = {feature: string; message: string; severity: 'blocking' | 'warning'}

/** A row in the final summary table. */
export type SummaryRow = {label: string; value: string}

/** Everything a feature needs to do its work, without reaching into the command. */
export type ImportRunContext = {
  entityNoun: string
  flags: Record<string, unknown>
  hubId: string
  mode: RunMode
  readFile(path: string): Promise<string>
  reporter: Reporter
  token: string
}
```

`ImportRunContext` is the seam that keeps features out of oclif. A feature is a plain function-bag testable without `captureOutput` or a `Config`.

---

## 5. Enabling refactors

Five changes make the contract above implementable. Each is independently valuable.

### R1 — Collapse the two import methods into one flow

A plain import becomes "an import with zero dependency stages". `runImport` and `importWithDependencies` become thin public wrappers over one private `execute()`.

**Effect:** halves every future feature diff, and removes the class of bug where a feature is wired into one path but not the other.

### R2 — Inject a content loader into `buildDependencyStages`

```ts
// before
buildDependencyStages(token, hubId, dir, {seeds, secrets, substitutions, onApplyReplacements})

// after
buildDependencyStages(token, hubId, dir, {seeds, loadContents})
```

where `loadContents(path, entityKind) => Promise<string>` is supplied by the pipeline and already has the feature transform chain applied.

**Effect:** deletes `secrets`, `substitutions` and `onApplyReplacements` from that signature permanently. [`import-transports.service.ts`](src/commands/shared/import-transports.service.ts) stops being a file that features have to edit. This is the single highest-value change for reducing conflicts, because that file is also edited whenever an entity type changes.

### R3 — Replace `dryRun: boolean` with an `Executor`

```ts
export type Executor<E extends {id: string}, C, U> = {
  create(input: C, sourceId: string | undefined): Promise<E>
  update(input: U, existing: E): Promise<E>
}
```

`LiveExecutor` delegates to the transport. `DryRunExecutor` performs no mutation and synthesises ids via the existing [`dryRunPlaceholderId`](src/lib/import/id-map.ts). The engine calls `executor.create(...)` unconditionally; the `if (dryRun)` branches inside `apply` disappear.

Paired with a mode-aware `Reporter` (R4), `outcomeLinePrefix(dryRun)` collapses from ~12 call sites to one place, and `if (count === 0 || dryRun) return` disappears from the confirmation helpers because `gate.confirm()` is a no-op in dry-run mode.

**Note:** this is deliberately the _last_ refactor. It touches the engine, which is otherwise out of scope, and it is only worth doing once the surrounding noise is gone.

### R4 — A `Reporter` abstraction

```ts
export type ReportEvent = {
  code: string // e.g. 'secrets.unresolved' — stable, greppable, testable
  data?: unknown
  level: 'error' | 'info' | 'warn'
  message: string
}

export type Reporter = {
  event(event: ReportEvent): void
  summary(rows: SummaryRow[]): void
}
```

One implementation fans out to stderr, the [`FileLogger`](src/lib/file-logger.ts) and the summary collector, applying the dry-run prefix once. [`emitActionLog`](src/lib/import/action-log.ts) — including its TTY-vs-CI behaviour and its spinner handling — moves behind this interface unchanged.

**Effect:** kills the hand-paired `logToStderr` + `log?.write` idiom. Assertions in tests become `expect(events).toContainEqual({code: 'secrets.unresolved', ...})` rather than substring matches on stderr.

### R5 — The feature registry

```ts
// src/lib/import/pipeline/registry.ts
export const IMPORT_FEATURES = [secretsFeature, substitutionsFeature, dependenciesFeature] as const

// src/base-commands/import-base-command.ts
export const importFlags = {...coreImportFlags, ...featureFlags(IMPORT_FEATURES)}
```

Ordering is explicit and deterministic: array order. Features must not import one another; if one must run after another, that is expressed by position in this array and asserted by a test.

`--with-dependencies` should itself become a feature. It is the largest and most invasive of the three, so expressing it in the contract is the proof that the abstraction carries its weight rather than just relocating the problem.

---

## 6. Migration plan

Each phase ships independently. `main` stays green throughout; no phase requires a big-bang cutover.

### Phase 0 — De-duplicate the prologue

**Change:** extract the shared prologue of `runImport`/`importWithDependencies` into a single private `prepare()` returning `{items, log, source}` and whatever replacement reporting the two paths need.

**No new abstractions.** This is a pure extraction.

**Acceptance:** no behaviour change; `import-base-command.spec.ts` and all command specs pass unmodified; the prologue appears exactly once. (Note: total line count does _not_ drop — the extracted helpers and their types cost roughly what the two method bodies save. The win is structural, not size.)

**Why first:** it is small, it is safe, and it removes the write-it-twice tax immediately — before the next feature branch starts.

### Phase 1 — `Reporter` and run mode

**Change:** introduce `Reporter` and a `RunMode`. Mechanically replace paired `logToStderr`/`log?.write` calls and `outcomeLinePrefix(dryRun)` usages.

**Acceptance:** stderr output byte-identical (verified by the existing snapshots); log file contents unchanged.

### Phase 2 — Content transform chain

**Change:** introduce the `transformContents` chain and the `loadContents` injection (R2). Re-express secrets and substitutions as two transforms.

**Acceptance:** the `'secrets' | 'substitutions'` union no longer exists anywhere in the codebase; `buildDependencyStages` takes no feature-specific options.

**Status: done.** Implemented as [`src/lib/import/content-transform.ts`](src/lib/import/content-transform.ts): a `ContentTransform` (`(contents, source) => string`, where `source` is `{entityKind?, path}`) replaces the `'secrets' | 'substitutions'` discriminator, and `createMappingTransform(secrets, substitutions, tracker)` builds the one transform `prepare()` applies to the main file and `buildDependencyStages` applies to every dependency file — the same function, the same accumulating `ReplacementTracker`, so "unused" is only ever derived once, across every source. `buildDependencyStages` now takes `{seeds, transformContents?}`; `import-transports.service.ts` no longer imports anything from `secret-placeholder.ts` or `substitution-files.ts`.

### Phase 3 — `ImportFeature` and the registry

**Change:** introduce the full contract and registry (R5). Fold each feature's flags, preflight confirmations and summary rows into its own module under `src/lib/import/features/`.

**Acceptance:** `import-base-command.ts` contains no reference to `secrets` or `substitutions`. Adding a feature demonstrably touches two files.

### Phase 4 — `Executor` and `--with-dependencies` as a feature

**Change:** R3, plus porting dependency import to the feature contract.

**Acceptance:** `dryRun` appears only in `RunMode` and the executor selection; nowhere else.

### Phase 5 — Documentation

**Change:** update [IMPORT_EXPORT_ARCHITECTURE.md](IMPORT_EXPORT_ARCHITECTURE.md) with an "adding an import feature" recipe, and add a commented feature template file.

---

## 7. Worked example: adding a feature after the refactor

Hypothetical `--rename-prefix` feature, which prefixes every imported entity's label.

```ts
// src/lib/import/features/rename-prefix.ts
export const renamePrefixFeature: ImportFeature<{prefix: string}> = {
  name: 'rename-prefix',

  flags: {
    'rename-prefix': Flags.string({description: 'Prefix every imported entity label'}),
  },

  setup(ctx) {
    const prefix = ctx.flags['rename-prefix'] as string | undefined
    return prefix === undefined ? undefined : {prefix}
  },

  transformItem(item, ctx, {prefix}) {
    return {...item, label: `${prefix}${item.label}`}
  },

  summary({prefix}) {
    return [{label: 'Label prefix', value: prefix}]
  },
}
```

Plus one line in `registry.ts`. That is the whole change: no edit to `import-base-command.ts`, no edit to `import-transports.service.ts`, no edit to a shared spec, and it applies to dependency entities automatically.

Contrast with today, where the same feature would require touching both import methods, the dependency-stage builder, the flags object and the shared spec.

---

## 8. Testing strategy

- **Per-feature specs.** One spec file per feature, exercising it in isolation with no oclif involvement. This also splits the 434-line shared spec, itself a conflict hotspot.
- **A shared feature contract suite.** `featureContract(feature)` asserts the invariants every feature must hold: disabled when its flag is absent; `transformContents` is idempotent when re-applied to its own output where the feature claims to be; applies to both `main` and `dependency` sources.
- **Registry ordering test.** Asserts the declared order, so a reordering is a deliberate, reviewed change rather than an accident.
- **Existing command snapshot specs unchanged.** These are the integration safety net. That they need no edits is the evidence the refactor is behaviour-preserving — this is an explicit acceptance criterion for every phase.

---

## 9. Risks and guard rails

| Risk                                                                                     | Mitigation                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Over-abstraction — the hook surface bloats back into today's problem                     | **Add a hook only when a second feature needs it.** A hook with one implementor is a method, not an interface. Enforced at review.                                             |
| Implicit coupling between features re-emerges                                            | Features must not import one another. Ordering is registry position only, asserted by a test.                                                                                  |
| A feature needs to change the engine's _decision_ (create/update/skip), not just content | Out of scope for this contract. If it arises, add an explicit `decorateDecision` hook rather than reaching into `engine.ts`. Flagged now so it is a deliberate decision later. |
| Regression during a mechanical phase                                                     | Every phase's acceptance criterion is "command snapshots unchanged". Phases are small enough to review by eye.                                                                 |
| Refactor stalls half-done, leaving two patterns                                          | Phases 0–2 each deliver standalone value and are safe stopping points. Phases 3–4 are the ones that must not be left half-applied; do them in one sequence.                    |

---

## 10. Open questions

1. **Where do features live?** Proposed `src/lib/import/features/`. But `src/lib` must not import `src/commands`, and features contribute oclif flags. Resolution: keep the `FlagInput` in the feature (it is a plain object, `@oclif/core` is already a `lib`-safe dependency), but any transport wiring stays injected via `ImportRunContext`, as it is today for importers.
2. **Should export features share the contract?** The secret-placeholder concern exists on both sides. Deferred until after Phase 3 — do not design for it speculatively.
3. **Does `transformItem` need the id-map?** Reference rewriting currently happens between orchestration and the main import. If dependency import becomes a feature (Phase 4), it may need to expose the id-map to later features. Decide at Phase 4, not before.

---

## 11. Recommendation

Proceed with **Phase 0 now**, ahead of any further feature work, since it is small, reversible and immediately reduces the write-it-twice tax. Phases 1 and 2 should follow before the next cross-cutting feature is started, because R2 in particular is what unblocks parallel work.
