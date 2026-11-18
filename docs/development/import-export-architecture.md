# Import/Export Architecture in workforce-cli

## Overview

The workforce-cli project uses a sophisticated, modular architecture for importing and exporting entities. The system supports:

- **Single-entity imports/exports** with optional dependency management
- **Bulk operations** with NDJSON and JSON formatting
- **Dry-run capability** for previewing changes
- **Dependency resolution and remapping** for complex entity graphs
- **Progress tracking and rate-limiting** for large operations
- **Comprehensive logging** to file and stderr

## Base Command Classes

### ImportBaseCommand

**Location:** [src/base-commands/import-base-command.ts](../../src/base-commands/import-base-command.ts)

Provides shared functionality for all import commands. The class only holds what needs the command's flags,
profile and prompts; the rest lives in `src/lib/import/` (`skipped-entities`, `replacement-reports`,
`orchestration-hooks`, `snapshot`, `substitutions-output`, `summary-render`, `rewrite-main-items`).

**Shared Flags** (via `importFlags` / `dependencyImportFlags` in [src/base-commands/import-flags.ts](../../src/base-commands/import-flags.ts)):

- `--file/-F` - Path to a .json or .jsonl file, or raw file contents
- `--dry-run` - Preview changes without applying them
- `--force/-f` - Skip the confirmation prompt
- `--log-file` (default: `~/.amplience/workforce/logs/<profile-name>/<command-name>.log`) - Append action log to this file in addition to stderr
- `--backup`/`--no-backup` (default: on) - Back up entities this import would overwrite, and record every applied change, before importing
- `--backup-dir` - Directory to write the backup to, instead of the default `~/.amplience/workforce/backups` location
- `--secrets-file` - Path to a JSON file mapping placeholder tokens to real secret values, applied to the main file (and, with `--with-dependencies`, every dependency file) before parsing; any placeholder left unresolved afterwards is warned about
- `--substitutions-file` - Path to a JSON file mapping arbitrary strings to their replacement values, applied the same way (and before `--secrets-file`)
- `--substitutions-output` - Write the substituted-but-not-secret-replaced contents to this directory instead of importing; requires `--dry-run`

**Core Methods:**

- `importParsed<I, E, C, U>()` - Generic importer that handles confirmation, progress tracking, and logging
- `importWithDependencies<I, E, C, U>()` - Resolve entities' dependency references from a `--dependencies-dir` by label against the target hub, and (given `withDependencies: true`) also create/update them there, before importing the main entities
- `resolveDependenciesDir()` - Resolve and validate the dependencies directory (required for every command that calls `importWithDependencies()`, not just with `--with-dependencies`)
- `parseItems()` - Parse and validate import file contents

**Key Features:**

- Centralizes cross-cutting concerns: dry-run logic, confirmation prompts, file/stdin resolution
- Threads a shared `FileLogger` across multiple import stages (useful for dependency imports)
- Threads a shared `IdMap` to track source→target id mappings across all stages
- Renders a `GenericImportSummary` (counts + outcomes) or `DependencyImportSummary` (with per-dependency-type counts)

### ExportBaseCommand

**Location:** [src/base-commands/export-base-command.ts](../../src/base-commands/export-base-command.ts)

Provides shared functionality for exports that can optionally export dependencies:

**Dependency Export Flags** (via `dependencyExportFlags`):

- `--with-dependencies` - Also export the entities each item depends on
- `--dependencies-outdir` - Directory to write dependencies to (required with `--with-dependencies`)

**Core Methods:**

- `entitySeeds(entities)` - Extract de-duplicated dependency references from entities
- `exportDependencies(seeds, outdir, format)` - Resolve and write the dependency tree
- `resolveDependenciesOutdir()` - Resolve and validate the dependencies output directory

**Key Features:**

- Integrates with the dependency resolution system to fetch and write all transitive dependencies
- Supports custom seed extraction (e.g., flows parse a nested JSON string)
- Warns about missing dependencies but still succeeds for dependencies that do resolve

## Import Commands (Using ImportBaseCommand)

Currently **9 import commands**, all following the same pattern:

| Command                       | Location                                    | Supports Dependencies                                                                                |
| ----------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `ai-models import`            | `src/commands/ai-models/import/`            | No (ai-models have no dependencies)                                                                  |
| `audiences import`            | `src/commands/audiences/import/`            | No                                                                                                   |
| `brands import`               | `src/commands/brands/import/`               | Yes - `--dependencies-dir` always required (see below)                                               |
| `custom-templates import`     | `src/commands/custom-templates/import/`     | Yes, but only AI models - `--dependencies-dir` always required                                       |
| `extensions import`           | `src/commands/extensions/import/`           | No (an extension has no dependency fields of its own)                                                |
| `extensions instances import` | `src/commands/extensions/instances/import/` | Yes - `--dependencies-dir` always required (see below)                                               |
| `extensions releases import`  | `src/commands/extensions/releases/import/`  | Yes - `--dependencies-dir` always required (see below)                                               |
| `flows import`                | `src/commands/flows/import/`                | Yes - `--dependencies-dir` always required (see below)                                               |
| `hubs import`                 | `src/commands/hubs/import/`                 | N/A (imports every kind directly)                                                                    |
| `tones import`                | `src/commands/tones/import/`                | No                                                                                                   |
| `webhooks import`             | `src/commands/webhooks/import/`             | No                                                                                                   |

For `brands`, `custom-templates`, `extensions instances`, `extensions releases` and `flows` import, `--dependencies-dir` is
required even without `--with-dependencies`: every dependency reference is resolved by label against the
**target hub's existing entities** (read-only - never created or updated) and rewritten to the matching
entity's id, so the reference is never left pointing at an id from the source hub. `--with-dependencies`
additionally creates/updates each dependency, matched the same way. Either way, a reference that can't be
resolved (missing from the dependency files, or present but with no match on the target hub) causes the
entity holding it to be skipped (and listed in the table after the summary) - see
[docs/paradigms/import-export.md](../paradigms/import-export.md#unresolved-reference-reporting).
Unresolved references are gathered before any stage runs: `scanUnresolvedReferences()`
(`src/lib/import/scan-unresolved.ts`) collects every id present in the stages, flags any reference outside that set
(and any reference to an already-flagged item, transitively; an item its importer will skip counts as flagged from the start (a deprecated AI model, a webhook with a missing or placeholder HMAC secret, an extension instance whose `env` still contains a secret placeholder, or a flow whose `flow` property is not valid JSON), since it never gets a target id; without `--with-dependencies` this is instead discovered when the model stage resolves, like any other unmapped reference), and `plannedSkips()` lists every entity that will be skipped (blocked by a dependency, or skipped by its own importer) and `ImportBaseCommand.confirmSkippedEntities()`
tells the user how many entities will be skipped and offers to display them, continue with the resolved entities only, or cancel (no prompt or pre-import table under `--dry-run`/`--force`). The result
is passed to `orchestrate()` as `knownUnresolved`. `orchestrate()` gates each (non-`resolveOnly`) stage before applying
it, still checking the live id-map for anything only a running import can reveal (the reason is taken from the dependency's outcome, see `unresolvedReason()`), and `importWithDependencies`/`importParsed` do the same for the main entities, by passing the
unresolved references to `importItem()` via `ctx.unresolved`. Without `--with-dependencies` the check for the main
entities runs after the read-only resolve stages, since a miss on the target hub is only known by querying it.
Resolve-only dependency stages are never gated, since nothing in them is imported. The read-only matching is
implemented as a `resolveOnly` mode on `orchestrate()`/`importItem()` (`src/lib/import/engine.ts`): a
`create`/`update` decision becomes a non-mutating `skipped` outcome instead of calling the transport, reusing
the same `decideFor()`/existing-index matching (and each importer's custom `decide()`, e.g. the
extension/extension-release/custom-template "reuse global entity" branches) that `--with-dependencies` uses.


### Example: Whole-Hub Import (hubs import)

**Location:** [src/commands/hubs/import/import.command.ts](../../src/commands/hubs/import/import.command.ts)

Unlike every other import command, `hubs import` has no single "main" entity — it reads a `--dir` in
the same per-kind layout `hubs export` writes and imports every kind found, directly. It uses
`ImportBaseCommand.importAllStages()`, which mirrors `importWithDependencies()`'s wiring (reporter,
`ImportRecord`, secrets/substitutions transform, `orchestrate()`) but has no trailing "import the main
item" step, since `orchestrate()` alone covers every kind. Stages are built with
`buildAllStages()` (`src/commands/shared/import-transports.service.ts`) — a sibling of
`buildDependencyStages()` that shares the same per-kind file loader but skips `pruneDependencyStages()`,
since a whole-hub import must import every entity in the directory regardless of whether anything
references it.

### Example: Simple Import (audiences)

**Location:** [src/commands/audiences/import/import.command.ts](../../src/commands/audiences/import/import.command.ts)

```typescript
export default class AudiencesImport extends ImportBaseCommand<typeof AudiencesImport> {
  static description = 'Import audiences from a .json or .jsonl file...'
  static enableJsonFlag = true
  static flags = {...importFlags}

  async run(): Promise<GenericImportSummary> {
    const {hubId, token} = this.profile
    const def = buildImporter('audience', token, hubId)
    return this.runImport({def, entityNoun: 'audience'})
  }
}
```

### Example: Complex Import with Dependencies (flows)

**Location:** [src/commands/flows/import/import.command.ts](../../src/commands/flows/import/import.command.ts)

```typescript
static flags = {
  ...importFlags,
  ...dependencyImportFlags, // 'dependencies-dir', 'with-dependencies'
}

async run(): Promise<DependencyImportSummary> {
  const def = buildImporter('flow', token, hubId)
  const dir = await this.resolveDependenciesDir() // always required, prompts on a TTY

  // Resolves (and, with --with-dependencies, imports) nested entities first, remaps ids
  return this.importWithDependencies({
    def,
    dependencyReferences: (flow) => extractReferences(flow.flow),
    dir,
    entityNoun: 'flow',
  rewriteDependencies(flow, idMap) { /* rewriteFlowDefinition(flow.flow, idMap) */ },
  resolveOnly: !this.flags['with-dependencies'],
}
```

## Export Commands (Using ExportBaseCommand)

Currently **4 export commands** that support dependency export:

| Command                       | Location                                    |
| ----------------------------- | ------------------------------------------- |
| `brands export`               | `src/commands/brands/export/`               |
| `custom-templates export`     | `src/commands/custom-templates/export/`     |
| `extensions instances export` | `src/commands/extensions/instances/export/` |
| `flows export`                | `src/commands/flows/export/`                |

All other commands (audiences, tones, webhooks, ai-models) do simple NDJSON exports without a base class.

### Example: Export with Dependencies (flows)

**Location:** [src/commands/flows/export/export.command.ts](../../src/commands/flows/export/export.command.ts)

```typescript
static flags = {
  ...dependencyExportFlags,
  output: Flags.string({default: 'ndjson', options: ['ndjson', 'json']}),
}

async run(): Promise<Flow[]> {
  const flows = await this.withProgress('Fetching flows...', () => fetchAllContentFlows(...))

  this.log(formatExport(flows, format))

  if (outdir !== undefined) {
    // Extract and export dependency tree
    await this.exportDependencies(this.flowSeeds(flows), outdir, format)
  }

  return flows
}

private flowSeeds(flows: Flow[]): EntityRef[] {
  // Custom extraction because flow is a JSON string property
  return flows.flatMap(flow => extractReferences(flow.flow))
}
```

## Core Import Infrastructure

### src/lib/import/ - Import Engine and Orchestration

**Key Files:**

1. **importer.ts** - Type definitions for the import system
   - `ImporterDefinition<I, E, C, U>` - Declarative entity-type descriptor
     - `I` = parsed import item type
     - `E` = existing entity type
     - `C` = create payload type
     - `U` = update payload type
   - `ImportOutcome` - Per-item result (action + optional error/label/targetId)
   - `ImporterTransport<E, C, U>` - Side-effecting surface (create/update/list)

2. **engine.ts** - Decision and apply logic
   - `buildExistingIndex()` - Index existing entities by key, marking ambiguous ones
   - `findAmbiguousImportKeys()` - Detect conflicting source ids for same key
   - `importItem()` - Core per-item logic:
     - Caches results for duplicate source ids (import-once)
     - Decides create/update/reuse/skip based on existing entity
     - Applies the decision (mutations are no-ops in dry-run)
     - Records source→target id mapping
     - Returns outcome with action + optional error

3. **orchestrate.ts** - Multi-stage orchestration
   - `orchestrate(stages)` - Import an entity's dependency graph in order
   - Shares one `idMap` and one import-cache across all stages
   - Rewrites each item's references using the accumulated id-map before importing
   - Returns orchestration result with id-map and per-stage results

4. **progress-loop.ts** - Progress tracking
   - `forEachWithProgress()` - Run async process over items with spinner + rate-limit countdown
   - Supports external spinner (for multi-stage operations)
   - Integrates with GraphQL rate limiter

5. **counts.ts** - Action tallying
   - `emptyCounts()` - Initialize created/updated/skipped/failed counters
   - `tally()` - Increment counters based on action

6. **id-map.ts** - Source→target id remapping
   - `recordId()` - Store successful mapping
   - `dryRunPlaceholderId()` - Synthetic id for dry-run created entities (so dependants don't reference source)

7. **rewrite-references.ts** - Reference remapping
   - `rewriteReferences()` - Recursively replace all string values that are source ids with their target ids
   - `rewriteItemReferences()` - Returns both rewritten item and list of unmapped references

8. **parse-import-file.ts** - File parsing
   - Handles both JSON arrays and NDJSON (newline-delimited JSON)

9. **prune-dependencies.ts** - Dependency pruning
   - Prunes dependency-resolved graph to only what is referenced

10. **reporter.ts** - `ImportReporter`, the one place a run's output is routed
    - `result()` - Report one item's outcome: failures and skipped entities (for any reason) go to the terminal and the log file, everything else only to the log file
    - `toLog()` / `toTerminalAndLog()` - Everything else a run reports, by destination
    - `attachSpinner()` - Routes terminal lines above a running spinner

11. **skipped-entities.ts** - Which outcomes count as skipped for a problem (`isProblemSkip()`: `skipped` with no target id) and the rows of the "Entities skipped" table, derived from outcomes alone

12. **substitution-files.ts** - Parsing and applying `--secrets-file`/`--substitutions-file`
    - `parseSecretsFile()` / `parseSubstitutionsFile()` - Parse a mapping file's `{"from": "...", "to": "..."}` entries
    - `applyAndReport()` - Apply a set of mappings to a string, tracking what replaced/matched-multiple/stayed unresolved
    - `findRemainingMappings()` - Mappings that never matched anything, across every source in the run

13. **content-transform.ts** - Wires substitutions + secrets into a single per-file transform
    - `createMappingTransform()` - Builds a `ContentTransform` that applies substitutions then secrets to a source's contents, accumulating progress into a shared `ReplacementTracker`
    - `createReplacementTracker()` - Fresh tracker for a run
    - Applied identically to the main file and every dependency file when `--with-dependencies` is used

### src/lib/import/importers/ - Entity-Specific Implementations

Each entity type has its own importer factory:

```
ai-model.ts                - AI models (uses the global id as match key; a matched model maps to its own id)
audience.ts                - Audiences
brand.ts                   - Brands
custom-template.ts         - Custom templates
extension.ts               - Extensions
extension-instance.ts      - Extension instances (tracks global extension ids)
extension-release.ts       - Extension releases (uses global extension id set)
flow.ts                    - Flows (with nested JSON flow definition)
tone.ts                    - Tones of voice
webhook.ts                 - Webhooks
```

Each factory:

1. Creates parser from service module (e.g., `toAudienceItem`)
2. Builds transports (create/update/list via existing services)
3. Defines the `ImporterDefinition`:
   - Match key (usually label, except ai-models which use id)
   - Source id extraction (for id mapping)
   - Custom existing-loader (for parent-scoped entities)
   - Custom decide logic (for complex decisions like extension release reuse)

### src/commands/shared/import-transports.service.ts

Wires importers together with existing services:

- **`buildImporter(kind, token, hubId, globalExtensionIds?)`** - Factory function with TypeScript overloads
  - Literal `kind` parameter yields concrete importer type (for single-entity commands)
  - `EntityKind` variable yields union type (for dependency-stage loop)
  - Returns fully-wired importer with transport + parser

- **`buildDependencyStages(token, hubId, dir, {seeds, transformContents?})`** - Build import stages for a dependency graph
  - Reads per-entity-type dependency files from directory (tries .jsonl then .json)
  - Parses each file using the appropriate importer's parser
  - Prunes to only dependencies referenced by seeds
  - Returns stages in dependency order (dependencies before dependants)
  - Handles global extension ids (extensions other hubs own, not to be created)

- **`buildAllStages(token, hubId, dir, {transformContents?})`** - Build import stages for a whole hub
  - Shares the same per-kind file loader as `buildDependencyStages`, but does not prune — every entity
    in every file is imported, regardless of whether anything references it
  - Used by `hubs import`, where there is no set of seeds to prune against

## Backups (pre-import snapshot + journal)

Every import command backs up, by default, the existing entities it is about to overwrite, plus an
append-only journal of every operation actually applied. This is on by default (`--backup`/`--no-backup`,
`--backup-dir`) and is threaded through `ImportBaseCommand`, not duplicated per command.

### src/lib/import/plan.ts

`planOverwrites(def, items, index, importAmbiguous)` — a pure, read-only pass over the same
`ImporterDefinition`/index/ambiguity-set the engine uses, returning the existing entities whose decision would
be `update`. It shares `decideFor()` (extracted from `engine.ts`'s `resolveOutcome`) with the real import path,
so planning and applying can never disagree about what will be overwritten.

`planReuses(def, items, index, importAmbiguous)` — same shape, but returns entities whose decision is `reuse`
(e.g. a globally-managed custom template or public extension). These are never overwritten, but still need a
pre-import snapshot: otherwise a later `--with-dependencies` restore has no record of them and reports them as
an unresolved dependency, even though the original import never touched them.

`orchestrate()` calls this once per stage via an `onStagePlanned(kind, overwritten)` hook, fired after a
stage's existing-entity index is loaded but before any of its items are applied — so a caller that snapshots
those entities and throws on failure aborts before that stage mutates anything. (Earlier stages in the same
run have already been applied by that point, which is why the backup happens per-stage rather than once
up front: a later stage's existing-entity index depends on ids remapped by earlier stages, e.g.
extension-release lookups are scoped by the target-hub's already-created parent extension.)

### src/lib/backup/ - Snapshot + journal primitives

1. **backup-dir.ts** - Path helpers
   - `getBackupRoot()` - `~/.amplience/workforce/backups`
   - `buildBackupDir(root, profile, commandId, now)` - one timestamped directory per run

2. **journal.ts** - `RunJournal`
   - Append-only `journal.jsonl`, one line per applied operation (`created`/`updated`/`skipped`/`failed`),
     in the order it happened, flushed as each item completes
   - `updated` entries carry a `previous: {file, id}` pointer into that run's snapshot files
   - `RunJournal.disabled()` is a no-op null object for `--dry-run` / `--no-backup`
   - This is the contract a future `revert` command will replay in reverse: delete what was created,
     restore each update's `previous` snapshot

3. **manifest.ts** - `manifest.json`
   - One JSON file per run: profile, hub, redacted argv, per-kind snapshot counts, and the exact
     command to restore from the backup
   - Versioned (`MANIFEST_VERSION`) so a future consumer can reject an incompatible shape

4. **import-record.ts** - `ImportRecord`
   - The single object threaded through `ImportBaseCommand`: owns the run's backup directory, its
     accumulated snapshot collection (merged across every `snapshot()` call so a kind snapshotted from more
     than one stage is never clobbered by a narrower, later write), and the journal
   - `snapshot(kind, entities)` re-fetches the _current_ server state of the given existing entities (via a
     `Snapshotter`, not the import transport's `list()`, which is import-shaped and sometimes has no by-id
     fetch) and writes them into the same per-kind `<dependencies-dir>` layout `dependency-writer.ts` produces
   - `record(kind, outcome)` appends to the journal
   - `finish()` writes `manifest.json`, closes the journal, and returns a summary (including the restore
     command and hint lines) — `undefined` when disabled
   - `ImportRecord.disabled()` / `ImportRecord.open(options)` mirror the dry-run/no-op pattern used
     elsewhere in this codebase (e.g. `RunJournal`, `FileLogger`)

### src/commands/shared/backup.service.ts

`createSnapshotter(token, hubId)` wraps `createResolvers()` (from [src/commands/shared/dependencies.service.ts](../../src/commands/shared/dependencies.service.ts),
the same per-kind resolvers export dependency resolution uses) but, unlike `resolveDependencies()`, never
follows transitive references — the entities about to be overwritten are already fully known, so only those
need capturing.

### Wiring in `ImportBaseCommand`

- `importParsed()` — after building its existing-entity index, calls `planOverwrites()` +
  `record.snapshot()` before the mutate loop, and calls `record.record()` from its existing per-item
  `onResult` hook.
- `importWithDependencies()` — opens one `ImportRecord` for the whole run, passes `record.snapshot` as
  `orchestrate()`'s `onStagePlanned`, records outcomes from `orchestrate()`'s `onResult`, then passes the
  same record into its trailing `importParsed()` call so the main entities land in the same backup directory
  and journal as their dependencies.
- Both entry points print the run's restore hint (if anything was backed up) after the summary.

A failure opening the backup directory (e.g. a non-empty `--backup-dir`) throws before `ImportRecord.open()`
returns, so it is never possible to import without a backup unless `--no-backup` was explicitly passed.

## Core Export Infrastructure

### src/lib/export.ts

Minimal export formatting:

```typescript
export type ExportFormat = 'json' | 'ndjson'

export function formatExport(items: unknown[], format: ExportFormat): string
// json: single pretty-printed array
// ndjson (default): one item per line
```

### src/lib/dependencies/ - Dependency Resolution & Writing

**Key Files:**

1. **entity-kinds.ts** - Entity type definitions
   - `EntityKind` - The 10 migratable dependency types
   - `EntityRef` - A reference (id + kind pair)
   - `ENTITY_FILE_BASENAME` - Per-kind output file names (e.g., "flows", "audiences")
   - `resolveEntityKind()` - Decode base64 GraphQL id to EntityKind

2. **extract-references.ts** - Dependency extraction
   - `collectReferences(value)` - Recursively walk object/array, collect all string values, classify as EntityRefs
   - `extractReferences(flowJson)` - Extract from flow's nested JSON string property
   - Ignores non-migratable kinds (User, agents, etc.)

3. **resolve-dependencies.ts** - Fetching missing dependencies
   - `resolveDependencies(seeds, resolvers, onProgress)` - Recursively fetch dependency graph
   - Uses per-kind resolver functions (created by `createResolvers()`)
   - Returns collection of all resolved entities + missing ids
   - Respects rate limiting with progress callback

4. **dependency-writer.ts** - Writing to disk
   - `prepareOutputDir()` - Create or validate empty directory
   - `writeDependencies()` - Write resolved entities to per-type files (NDJSON or JSON)

## Shared Patterns and Conventions

### 1. **Importer Definition Pattern**

Every importable entity type defines an `ImporterDefinition`:

```typescript
{
  kind: 'audience',
  label: (item) => item.name,
  matchKey: (item) => item.name,  // or item.id for ai-models
  existingKey: (entity) => entity.name,
  sourceId: (item) => item.sourceId || undefined,
  parse: (contents) => parseAudienceItems(contents),
  buildCreate: (item) => ({name: item.name, ...}),
  buildUpdate: (item, existing) => ({id: existing.id, name: item.name, ...}),
  transport: {
    list: () => fetchAllAudiences(...),
    create: (input) => createAudience(...),
    update: (input) => updateAudience(...),
  },
}
```

### 2. **Three-Tier Decision Logic**

1. **Ambiguity Check** - Skip if key has conflicting source ids
2. **Decision Method**
   - Default: reuse existing if found, create if not
   - Custom: entity-specific logic (e.g., extension releases only reuse, never update)
3. **Apply** - Mutations are no-ops in dry-run

### 3. **ID Mapping and Reference Rewriting**

When importing with dependencies:

1. Dependencies are imported first in dependency order
2. Their source→target id mappings accumulate in a shared `idMap`
3. Before importing the main entities, all their references are rewritten using the `idMap`
4. Unmapped references (dependencies that failed/were skipped) are reported as unresolved, and the entity holding them is skipped rather than imported

### 4. **Dry-Run Semantics**

- No actual mutations (create/update calls skipped)
- Synthetic placeholder ids used for dry-run-created entities
- Entities with unresolved dependencies are reported as skipped
- Summary shows what _would_ happen

### 5. **Logging Pattern**

Shared `FileLogger` across phases:

- Opened with header describing the import
- Written to both stderr (with spinner suppression on non-TTY) and file
- Closed after all phases complete
- Allows tracking imports across multiple stages (dependencies + main entities)

### 6. **Export Format Pattern**

All bulk export operations support:

- **Default: NDJSON** - One item per line, streams well, processes line-by-line
- **Optional: JSON** - Single pretty-printed array
- **Flag:** `--format json` or `--format ndjson`

For entities with dependencies:

- Main entities → stdout
- Dependencies → `--dependencies-outdir` in per-type layout
- Both support NDJSON/JSON formatting

### exports secrets — auditing placeholders in exported files

`src/commands/exports/secrets/` (`generate`, `list`) scans an exported `.json`/`.jsonl` file (`--file`) and/or
a `--dependencies-outdir`-produced directory (`--dependencies`) for `{{WORKFORCE_CLI:...}}` secret
placeholders, via `collectExportSecrets()` in [src/commands/exports/secrets/secrets.service.ts](../../src/commands/exports/secrets/secrets.service.ts).
This is the read side of the `--secrets-file` import flag: `list` reports which placeholders are present,
`generate` scaffolds a `--secrets-file`-shaped mapping file for them to fill in.

## Recent Structural Patterns

### 1. **Dependency Management (New Pattern)**

Introduced a unified dependency resolution system:

- Generic `EntityRef` type for all reference types
- `resolveEntityKind()` decodes GraphQL ids to CLI entity kinds
- `resolveDependencies()` recursively fetches entire transitive closure
- Multi-stage orchestration ensures proper import order

This allows any entity that references others to support `--with-dependencies`.

### 2. **Staged Import Orchestration**

New `orchestrate()` function for multi-entity imports:

- Processes stages in order (dependencies before dependants)
- Shares id-map across stages (so references resolve to target hub ids)
- Shares import-cache (so duplicate source ids are imported only once)
- Reports per-stage summaries
- Handles rate-limiting with spinner countdown

### 3. **Service Layer Separation**

Clear separation of concerns:

- `*.service.ts` in entity directories: GraphQL fetch/mutation logic
- `src/lib/import/importers/*.ts`: Entity-specific parsers and transport wiring
- `src/lib/import/*.ts`: Generic, reusable engine and orchestration
- `src/base-commands/import-base-command.ts`: Command framework; `import-flags.ts` holds the shared flag definitions

### 4. **Flag Resolution Helpers**

Centralized in `BaseCommandWithProfile`:

- `resolveFlagValue()` - String/number flag with optional prompt
- `resolveFlagFile()` - File/stdin resolution with optional prompt

All commands use these instead of reading `this.flags` directly.

### 5. **Progress and Rate Limiting**

- Integrated `Spinner` for TTY feedback
- Rate-limit listener integration (no special per-command code needed)
- The generic, reusable rate-limiter engine (`src/lib/rate-limiter.ts`) is burstable: the first 30 requests
  fire at full speed, then the remaining budget (57 requests/minute, leaving a safety margin below the
  GraphQL API's 60/minute limit — configured in `src/lib/graphql.ts`) is paced evenly across the rest of
  the window instead of stalling once the burst is used up
- `throttle()` enqueues callers and a single internal queue driver releases them one at a time, so concurrent
  callers queue up safely instead of racing to compute their own slot
- Rate-limit countdown displayed in spinner only when backing off from a 429 (proactive pacing converges to a
  steady sub-window cadence, so it never needs to interrupt the spinner)
- Safe for piped output (spinner only on TTY)

## Examples of Using These Patterns

### Adding a New Simple Import (e.g., hypothetical "groups")

1. Create entity-specific importer: `src/lib/import/importers/group.ts`
   - Export `createGroupImporter()` and `toGroupItem()`
2. Add `buildImporter('group', ...)` overload to `src/commands/shared/import-transports.service.ts`
3. Create command: `src/commands/groups/import/import.command.ts`
   ```typescript
   export default class GroupsImport extends ImportBaseCommand<typeof GroupsImport> {
     static description = 'Import groups...'
     static flags = {...importFlags}
     async run(): Promise<GenericImportSummary> {
       const def = buildImporter('group', this.profile.token, this.profile.hubId)
       return this.runImport({def, entityNoun: 'group'})
     }
   }
   ```

### Adding Dependency Export to an Existing Export Command

1. Change base class to `ExportBaseCommand`
2. Spread `dependencyExportFlags` into static flags
3. Add logic to extract entity seeds (using `entitySeeds()` or custom extraction)
4. Call `exportDependencies()` when `--with-dependencies` is set
