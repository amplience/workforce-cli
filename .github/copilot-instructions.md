# Copilot Instructions — workforce-cli

## Project Overview

`workforce-cli` is an [oclif](https://oclif.io)-based CLI tool for Amplience Workforce. It is written in TypeScript and published as an ES module.

## Tech Stack

- **Runtime**: Node.js >= 24, ES modules (`"type": "module"`)
- **CLI framework**: oclif v4 (`@oclif/core`)
- **Language**: TypeScript 5, strict mode, targeting ES2022, module resolution `node16`
- **Package manager**: pnpm (use pnpm, never npm or yarn)
- **Testing**: Vitest + `@oclif/test`
- **Linting**: ESLint with `eslint-config-oclif` and `eslint-config-prettier`
- **Commits**: Conventional Commits enforced via commitlint + husky

## Project Structure

```
src/
  index.ts                         # Entry point — re-exports oclif run()
  base-commands/                   # Shared oclif base command classes
    base-command.ts                # Base class with centralised error handling for every command
    base-command.spec.ts
    base-command-with-profile.ts   # Base class that resolves the default profile + hub
    base-command-with-profile.spec.ts
  commands/
    <command>/
      <command>.command.ts         # Top-level command implementation
      <command>.command.spec.ts
      <command>.presenter.ts       # Optional presenter (rendering logic)
      <command>.presenter.spec.ts
      <command>.service.ts         # Optional service (data-fetching logic)
      <command>.service.spec.ts
      index.ts                     # Re-exports default from <command>.command.ts
    <topic>/
      <topic>.service.ts           # Optional service shared by the topic's subcommands
      <subcommand>/
        <subcommand>.command.ts    # Subcommand implementation
        <subcommand>.command.spec.ts
        <subcommand>.presenter.ts  # Optional presenter
        <subcommand>.presenter.spec.ts
        <subcommand>.service.ts    # Optional service (data-fetching logic)
        <subcommand>.service.spec.ts
        index.ts                   # Re-exports default from <subcommand>.command.ts
  types/                           # Shared type definitions, grouped by domain (e.g. flows.ts, hubs.ts)
```

- Commands live under `src/commands/`. Each subdirectory is a **topic** or **command**.
- Each command has its own subdirectory. The implementation is in `<name>.command.ts`; `index.ts` re-exports the default export so oclif can discover it.
- oclif is configured to exclude `*.command.*` files from command discovery — only `index.ts` files are picked up, so `*.presenter.ts` and `*.service.ts` files are safe to co-locate.
- **Data-fetching logic lives in `*.service.ts` files.** Each command that fetches data has a co-located `<command>.service.ts` (e.g. a GraphQL query plus the function that runs it). When the same fetch is shared by several subcommands of a topic, put it in a topic-level `<topic>.service.ts` (e.g. `src/commands/profiles/profiles.service.ts`) and import it from the subcommands.
- **Shared types live in `src/types/`**, grouped by domain (e.g. `src/types/flows.ts`, `src/types/hubs.ts`). Import them with `import type {...}`. Types that are specific to a single service/command may stay co-located in that file.
- Keep `src/lib/` for genuinely cross-cutting helpers only (e.g. `credentials.ts`, `graphql.ts`, `table.ts`). Do not add per-command fetch logic here.
- **Shared oclif base command classes live in `src/base-commands/`**. `base-command.ts` (`BaseCommand`) is the root class for every command and centralises error handling — see [Error handling](#error-handling). `base-command-with-profile.ts` (`BaseCommandWithProfile`) extends it to also resolve the default profile/hub — see [Commands that need the default profile](#commands-that-need-the-default-profile).
- The compiled output goes to `dist/` — never edit `dist/` directly.
- The binary entry point is `bin/run.js` (production) and `bin/dev.js` (development/ts-node).

## Adding a New Command

1. Create `src/commands/<topic>/<command>/` directory.
2. Create `<command>.command.ts` with a **default export**. Extend `BaseCommandWithProfile` from `src/base-commands/base-command-with-profile.ts` if the command needs the default profile/hub (see [Commands that need the default profile](#commands-that-need-the-default-profile)); otherwise extend `BaseCommand` from `src/base-commands/base-command.ts` (see [Error handling](#error-handling)). Do not extend `Command` from `@oclif/core` directly — always go through `BaseCommand` so error reporting is consistent.
3. Define `static description`, `static flags`, and `static examples`.
4. Create `index.ts` that re-exports the default: `export {default} from './<command>.command.js'`.
5. Add a co-located `<command>.command.spec.ts` test file.
6. If the command fetches data, put that logic in a co-located `<command>.service.ts` (with a `<command>.service.spec.ts`), and define any shared types under `src/types/`.

**Do not regenerate the manifest after creating new commands.** We only generate the manifest for production builds, and oclif automatically discovers commands in development mode.

Commands that return data must **always** output human-readable tables by default. Use `tty-table` (`createTable`) to render the output — both for lists (one row per item) and for single items (one row per field, e.g. a Name/Value table). Never print data as ad-hoc `this.log` lines, key/value strings, or `console.table`.

### JSON output

To support machine-readable JSON, set `static enableJsonFlag = true` and return the data object from `run()`. oclif handles the rest:

- When `--json` is passed, oclif **automatically serializes the returned value to JSON and suppresses all `this.log` output**. You do **not** need to check `this.jsonEnabled()` or branch your rendering — just `this.log()` the table unconditionally and `return` the structured data.
- The return type of `run()` should describe the shape of the JSON output.

```ts
async run(): Promise<MyData> {
  await this.parse(MyCommand)
  const data = await loadData()
  this.log(table.render()) // ignored automatically when --json is set
  return data // serialized to JSON automatically when --json is set
}
```

### Command template

Use this template for commands that do **not** need the default profile. Commands that operate against the hub assigned to the default profile should extend `BaseCommandWithProfile` instead — see [Commands that need the default profile](#commands-that-need-the-default-profile).

```ts
import {Flags} from '@oclif/core'

import {BaseCommand} from '../../base-commands/base-command.js'

export default class MyCommand extends BaseCommand {
  static description = 'Short description of what this command does'
  static examples = [`<%= config.bin %> <%= command.id %> --flag value`]
  static flags = {
    flag: Flags.string({char: 'f', description: 'Description of flag', required: false}),
  }

  async run(): Promise<void> {
    const {flags} = await this.parse(MyCommand)
    // implementation
  }
}
```

## Error handling

Every command extends `BaseCommand` (directly, or via `BaseCommandWithProfile`), which centralises error handling through an oclif `catch()` hook. Do not add per-command `try`/`catch` around whole `run()` bodies just to render errors — let them propagate to `BaseCommand`. It classifies each error and:

- **Deliberate `this.error()` calls (`CLIError`)** — rendered as-is (they already carry a user-facing message), and still logged.
- **Known API errors** (an `ApiError` from `src/lib/graphql.js`) — rendered as a short, friendly message via `getApiErrorMessage` in `src/lib/api-error.ts` (network failure, `429`, `401`/`403`), and logged.
- **Any other (unexpected) error** — a generic message plus a link to the issue tracker, and logged.

`ApiError` is a structured error thrown by `graphqlRequest`; it carries a `type` (`network`, `http`, `graphql`, `graphql-invalid-id`) and an optional `statusCode`. Throw or re-throw `ApiError` from services so `BaseCommand` can classify it — do not flatten it into a plain `Error`.

### Verbose output and error reports

- `BaseCommand` adds a `--verbose` flag (also enabled by setting the `DEBUG` env var) to every command. When verbose, the full stack trace is printed to stderr; otherwise the user is told to re-run with `--verbose`.
- Every failure is written as a detailed report to a rolling log at `~/.amplience/workforce/logs/error.log` (see `src/lib/error-report.ts`). The report includes the command, redacted arguments, environment and stack trace. Secrets (token/password flags and `Bearer` tokens) are redacted, and the log is rotated once it exceeds ~1 MB. Writing a report must never mask the original error.

### Command-specific error messages

A command (or `BaseCommandWithProfile`) may override `catch()` to add a friendlier message for a specific case before delegating to `super.catch(err)`. For example, `BaseCommandWithProfile` maps a `graphql-invalid-id` error for the profile's hub to "Invalid hub ID in profile. Update it with \"workforce profiles set-hub\".", and `whoami` maps a `401`/`403` to a token-specific message. Always call `super.catch(err)` for anything you do not handle.

### ApiError structure and handling

The `ApiError` class (from `src/lib/api-error.ts`) carries structured error information:

- **`type`**: One of `'network'`, `'http'`, `'graphql'`, or `'graphql-invalid-id'`
- **`statusCode`** (optional): HTTP status code (e.g., `401`, `429`, `500`)
- **Message**: Human-readable description of the error

`getApiErrorMessage()` from `src/lib/api-error.ts` translates these to friendly user-facing messages:

```ts
import {getApiErrorMessage} from '../lib/api-error.ts'

try {
  await graphqlRequest(/* ... */)
} catch (error) {
  if (error instanceof ApiError) {
    // ApiError becomes: "Network failure", "Rate limited", "Authentication failed", etc.
    this.log(getApiErrorMessage(error))
  }
  throw error // Let BaseCommand classify and log it
}
```

**Always throw or re-throw `ApiError`** from services and commands so `BaseCommand` can classify it. Do not flatten it to a plain `Error`.

## Commands that need the default profile

Most commands operate against the hub assigned to the **default profile**. Do **not** re-implement the profile/hub lookup in each command — extend `BaseCommandWithProfile` from `src/base-commands/base-command-with-profile.ts` instead.

`BaseCommandWithProfile` extends `BaseCommand`, so it inherits the centralised error handling and `--verbose` flag (see [Error handling](#error-handling)) on top of resolving the profile. It adds a `--profile` flag (via `static baseFlags`) to every command that extends it, letting users override the default profile per-invocation. During `init()` it resolves the profile and exposes it as a protected property:

```ts
protected profile: Profile & {hubId: string}
```

The profile is resolved from the `--profile` flag, falling back to the default profile when the flag is omitted. If resolution fails, `init()` calls `this.error()` (which halts the command before `run()`) when:

- no profile is selected (no `--profile` and no default profile set),
- the selected profile does not exist, or
- the resolved profile has no hub assigned.

By the time `run()` executes, `this.profile` is guaranteed to be a validated `Profile` with `hubId` typed as a `string` (never `undefined`), so you can destructure `token` and `hubId` directly.

`BaseCommandWithProfile` follows the [oclif base class pattern](https://oclif.io/docs/base_class/): it is generic over the command type (`BaseCommandWithProfile<typeof MyCommand>`), parses flags and args in `init()`, and exposes them as `this.flags` and `this.args`. **Do not call `this.parse(MyCommand)` yourself** — read `this.flags`/`this.args` directly.

Read flag values through the `resolveFlag*` helpers rather than reading `this.flags` directly (see [Resolving flag values](#resolving-flag-values)). They centralise interactive prompting, `--force` handling, `required` enforcement and file/stdin resolution.

**Import interactive prompts from `src/lib/prompts.ts`, never directly from `@inquirer/prompts`.** The wrappers in `src/lib/prompts.ts` (`confirm`, `input`, `password`, `select`) render the prompt UI to **stderr** instead of stdout, so a command's real output (a table or `--json`) can be redirected to a file or piped without the prompt polluting it (e.g. `workforce flows get --json > flow.json` still shows the "Id" prompt on the terminal but writes only the flow to the file). In specs, `vi.mock('../../../lib/prompts.js', …)` instead of mocking `@inquirer/prompts`.

```ts
import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {fetchSomething} from './my-command.service.js'

export default class MyCommand extends BaseCommandWithProfile<typeof MyCommand> {
  static description = 'Does something with the default profile'
  static enableJsonFlag = true
  static flags = {
    id: Flags.string({char: 'i', description: 'The id', required: false}),
  }

  async run(): Promise<MyData> {
    const {hubId, token} = this.profile

    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Id'}),
      required: true,
    })

    const data = await fetchSomething(token, hubId, id)
    this.log(renderData(data))
    return data
  }
}
```

**When not to use it:** if a command needs to behave differently when no hub is assigned (e.g. `whoami`, which renders partial output rather than erroring), extend `BaseCommand` instead and resolve the profile manually with the helpers in `src/lib/credentials.ts`.

## Bulk export operations

Commands that export all resources of a type (e.g. `flows export`, `extensions instances export`) should output newline-delimited JSON (NDJSON) by default and support `--output json` to output a single JSON array. This pattern is useful for large datasets as it allows streaming and processing line-by-line.

```ts
export default class ExportCommand extends BaseCommandWithProfile<typeof ExportCommand> {
  static description = 'Export all resources'
  static enableJsonFlag = true
  static flags = {
    output: Flags.string({description: 'Output format: ndjson (default) or json'}),
  }

  async run(): Promise<Resource[]> {
    const {output} = this.flags
    const resources = await fetchAllResources(this.profile)

    if (output === 'json') {
      this.log(JSON.stringify(resources, null, 2))
    } else {
      // NDJSON: one JSON object per line
      resources.forEach((resource) => this.log(JSON.stringify(resource)))
    }

    return resources
  }
}
```

When `--json` is set by the user, oclif automatically returns the structured data and suppresses `this.log` output, so the export format flag doesn't conflict with JSON mode.

## Import and Export with Dependencies

Many entities reference other entities by ID (e.g., flows reference extensions, custom templates, brands, etc.). To move entities between hubs, their dependencies must be exported and imported alongside them. A unified framework handles this for import/export commands.

### Base Command Classes

**`ExportBaseCommand`** (in `src/base-commands/export-base-command.ts`) extends `BaseCommandWithProfile` to add optional dependency export:

- Adds `--with-dependencies` flag (boolean) to export the entity dependency graph
- Adds `--dependencies-outdir` flag (string) for the output directory (required when `--with-dependencies` is set; prompted interactively in TTY, errors non-interactively)
- Provides `entitySeeds(entities)` to extract referenced entity IDs, deduplicating and excluding self-references
- Provides `exportDependencies(seeds, outdir, format)` to resolve and write the dependency closure
- Handles `--output ndjson|json` (inherited from export subclass)

**`ImportBaseCommand`** (in `src/base-commands/import-base-command.ts`) extends `BaseCommandWithProfile` to add:

- Shared import flags: `--file` (path or contents), `--dry-run` (preview without changes), `--log-file` (required, appended to), `--force` (skip confirmation), `--backup-dir` / `--no-backup` (pre-import backup), `--with-dependencies` (import dependency dirs), `--dependencies-dir` (source directory, required with `--with-dependencies`)
- `runImport({def, entityNoun})` — parses and runs a single-entity import, returns `GenericImportSummary` with counts
- `importWithDependencies({def, entityNoun, dir})` — runs dependency-aware imports (orchestrated stages, id-remapping, unresolved-reference reporting)
- `resolveDependenciesDir()` — resolves `--dependencies-dir` flag (prompts in TTY, errors non-interactively)

Every import follows the same shape: **plan → confirm → back up → apply**. The plan is a dry-run pass through the same engine, so it reports exactly what the apply pass will do, and `transport.list()` is memoised per importer so both passes decide against the same hub state. Before applying, the prior state of every entity the run would overwrite is written to a backup directory in the same per-type layout an export produces, alongside a `manifest.json` and an `operations.jsonl` journal of what was applied (including the ids of created entities). A backup that cannot be written aborts the run. See `src/lib/backup/`.

### Export Implementation Pattern

Extend `ExportBaseCommand` and override the `run()` method. Call `entitySeeds()` to extract seeds from exported entities, then call `exportDependencies()` if `--with-dependencies` is set:

```ts
import {ExportBaseCommand, dependencyExportFlags} from '../../../base-commands/export-base-command.js'
import {fetchAllResources, formatExport} from './my-export.service.js'

export default class MyExportCommand extends ExportBaseCommand<typeof MyExportCommand> {
  static description = 'Export all resources'
  static enableJsonFlag = true
  static flags = {
    output: Flags.string({description: 'Output format: ndjson (default) or json'}),
    ...dependencyExportFlags,
  }

  async run(): Promise<Resource[]> {
    const {output} = this.flags
    const resources = await fetchAllResources(this.profile.token, this.profile.hubId)

    // Stream resources to stdout
    if (output === 'json') {
      this.log(JSON.stringify(resources, null, 2))
    } else {
      resources.forEach((r) => this.log(JSON.stringify(r)))
    }

    // Export dependencies if requested
    if (this.flags['with-dependencies']) {
      const outdir = await this.resolveDependenciesOutdir()
      const seeds = this.entitySeeds(resources) // Extracts referenced entity IDs
      await this.exportDependencies(seeds, outdir, output as ExportFormat)
    }

    return resources
  }
}
```

For entities whose references are embedded (e.g., a flow's references live inside an escaped JSON string), extract custom seeds instead of using `entitySeeds()`:

```ts
if (this.flags['with-dependencies']) {
  const outdir = await this.resolveDependenciesOutdir()
  const seeds = flows.flatMap((flow) => extractReferences(flow.flow)) // Custom extraction
  await this.exportDependencies(seeds, outdir, output)
}
```

### Dependency Directory Format

When `--with-dependencies` is set, the directory holds one file per entity type:

```
<dependencies-outdir>/
  ai-models.jsonl           # (optional) AI models referenced by exported entities
  audiences.jsonl
  brands.jsonl
  custom-templates.jsonl
  extension-instances.jsonl
  extension-releases.jsonl
  extensions.jsonl
  tones.jsonl
  webhooks.jsonl
```

- Only entity types actually referenced produce a file; unused types are omitted
- Each file follows the `--output` format: NDJSON (`.jsonl`) by default, JSON array (`.json`) with `--output json`
- Sensitive values are replaced with placeholders:
  - Extension-instance write-only env vars: `{{WORKFORCE_CLI:EXTENSIONS:<extension label>:<release label>:<instance label>:<field name>}}`
  - Webhook HMAC secrets: `{{WORKFORCE_CLI:WEBHOOKS:<label>:SECRET}}`
  - AI model configs are exported as `{id, label, enabled}` (models cannot be created/removed, only enabled/disabled)
- Unresolved dependencies (not found on source hub) are skipped with warnings; the export continues with resolved deps

### Import Implementation Pattern

Extend `ImportBaseCommand` and provide an `ImporterDefinition` for your entity type:

```ts
import {importFlags, ImportBaseCommand} from '../../../base-commands/import-base-command.js'
import {createMyImporter} from '../../../lib/import/importers/my-entity.js'
import {formatExport, fetchAllResources} from './my-import.service.js'

export default class MyImportCommand extends ImportBaseCommand<typeof MyImportCommand> {
  static description = 'Import resources'
  static enableJsonFlag = true
  static flags = {
    ...importFlags,
    replace: Flags.boolean({description: 'Replace existing resources'}),
  }

  async run(): Promise<GenericImportSummary> {
    const {replace} = this.flags

    // Create the entity-specific importer definition
    const def = createMyImporter({
      transport: {
        list: () => fetchAllResources(this.profile.token, this.profile.hubId),
        create: (item) => createResource(this.profile.token, this.profile.hubId, item),
        update: (item) => updateResource(this.profile.token, this.profile.hubId, item),
      },
    })

    // For dependency-aware imports, use importWithDependencies; otherwise runImport
    if (this.flags['with-dependencies']) {
      const dir = await this.resolveDependenciesDir()
      return await this.importWithDependencies({def, entityNoun: 'resource', dir})
    } else {
      return await this.runImport({def, entityNoun: 'resource'})
    }
  }
}
```

### ImporterDefinition Contract

Each entity type needs a `createXImporter(transport, hubId?, parse)` factory in `src/lib/import/importers/<entity>.ts` that returns an `ImporterDefinition<I, E, C, U>`:

```ts
export function createMyImporter(options: {
  transport: {list: () => Promise<E[]>; create: (item: C) => Promise<E>; update: (item: U) => Promise<E>}
  hubId?: string
  parse?: (raw: unknown) => I
}): ImporterDefinition<I, E, C, U> {
  return {
    // Parse raw import file item to internal type I
    parse: (raw) => options.parse?.(raw) ?? (raw as I),

    // Determine the import key for matching (label, id, composite, etc.)
    matchKey: (item: I): string => item.label,

    // Get the key from an existing entity
    existingKey: (entity: E): string => entity.label,

    // Extract the source id (for id-remapping; undefined if id is global/stable)
    sourceId: (item: I): string | undefined => item.id,

    // Build a create mutation input from I
    buildCreate: (item: I): C => ({...item}),

    // Build an update mutation input from I
    buildUpdate: (item: I): U => ({...item}),

    // Optional: custom decision logic (create/update/reuse/skip)
    decide: (item: I, existing: E | undefined): Decision<E> => {
      if (!existing) return {kind: 'create'}
      if (item.label === existing.label) return {kind: 'update'}
      return {kind: 'skip', reason: 'exists elsewhere'}
    },

    // Optional: load existing entities (defaults to transport.list())
    loadExisting: () => options.transport.list(),

    // The transport layer: list/create/update
    transport: options.transport,
  }
}
```

### Orchestrated Multi-Stage Imports

When `--with-dependencies` is set, `importWithDependencies()` coordinates a multi-stage import:

1. **Build dependency stages** — reads per-type files from `--dependencies-dir` (order: ai-models, extensions, extension-releases, extension-instances, tones, brands, audiences, custom-templates, webhooks), parses each, prunes unreferenced items (only keeps items referenced by the main entities), and builds stages with topological ordering
2. **Orchestrate** — each stage imports its entities, building a shared `idMap` (source id → target id) for id-remapping in later stages
3. **Rewrite references** — before importing main entities, all references to dependency ids are rewritten (source id → target id via idMap) so dependent ids resolve on the target hub
4. **Log outcomes** — unresolved references (missing deps, unremappable ids) are reported per stage with reasons

All of this is automatic when calling `importWithDependencies()` — the command only needs to extract seeds and pass them.

### Dry-run Behavior

When `--dry-run` is set:

- No mutations are applied; all changes are previewed
- Synthetic placeholder IDs are assigned to dry-run-created entities so dependent entities can reference them (ensuring the full dependency graph is previewed, not just the first stage)
- The final summary shows "would create/update/reuse/skip" actions
- User is not asked to confirm when `--dry-run` is set (previewing is the confirmation)

## Progress spinners

Commands that perform long-running operations should use the spinner helper from `BaseCommand` to provide visual feedback. The spinner automatically adapts based on whether stdout is a TTY and doesn't interfere with piped output.

```ts
async run(): Promise<void> {
  const spinner = this.spinner()
  spinner.start('Loading data...')

  try {
    const data = await fetchData()
    spinner.update('Processing...')
    await processData(data)
    spinner.stop('Complete!')
  } catch (error) {
    spinner.stop('Failed!')
    throw error
  }
}
```

The spinner is only displayed when stdout is a TTY (interactive terminal), making it safe for piped output and CI environments. Use `spinner.update()` to show progress without restarting, and always call `spinner.stop()` to clean up.

The shared GraphQL rate limiter (`src/lib/rate-limiter.ts`, wired up by `src/lib/graphql.ts`) fires a `RateLimitWait`
event through `setRateLimitListener()` whenever a request backs off after a 429 response. `createRateLimiter()` is a
generic, GraphQL-agnostic engine (reusable by any future rate-limited API client): it's burstable, so the first
`burstRequests` requests fire back to back, then the remaining budget is paced evenly across the rest of the window,
so long-running commands never stall for a full window like they would under a naive burst-then-stop limiter.
`throttle()` enqueues its caller and a single internal `drainQueue()` releases queued callers one at a time, so
concurrent callers queue up behind each other and get the same pacing as sequential callers instead of racing to
compute their own slot. Proactive pacing converges to a steady sub-window cadence, so it never warrants interrupting
the spinner — only 429 backoff does, via `handleRateLimited()`. The `RateLimitWait` payload carries the limiter's
`maxRetries` alongside the attempt number, so `describeRateLimitWait()`'s message reflects the actual configured retry
budget rather than a hardcoded default. `graphql.ts` knows nothing about `Spinner`; whichever code currently owns a
spinner (`withProgress()`, `forEachWithProgress()`, `orchestrate()`) registers a listener that calls
`spinner.countdown(waitMs, describeRateLimitWait(wait))` and restores the previous listener once it stops owning the
spinner. No per-command code is needed to get this for free.

## Service layer patterns

Extract complex data-fetching and business logic into `*.service.ts` files to keep commands thin and testable. Services should:

- Handle API calls and data transformations
- Throw `ApiError` from `src/lib/api-error.ts` for API failures (so `BaseCommand` can classify them)
- Be stateless functions rather than classes, unless managing lifecycle (e.g. pagination state)
- Include comprehensive test coverage with mocked API calls

```ts
// service.ts
import {ApiError} from '../../../lib/api-error.js'
import {graphqlRequest} from '../../../lib/graphql.js'

export async function fetchResources(token: string, hubId: string): Promise<Resource[]> {
  try {
    const response = await graphqlRequest(/* ... */)
    return response.data
  } catch (error) {
    // Re-throw ApiError so BaseCommand can handle it
    if (error instanceof ApiError) throw error
    throw new Error(`Failed to fetch resources: ${error}`)
  }
}

// command.ts
async run(): Promise<Resource[]> {
  const resources = await fetchResources(this.profile.token, this.profile.hubId)
  this.log(renderTable(resources))
  return resources
}
```

## Pagination patterns

For commands that list paginated results:

- Use `PaginatedListCommand` (in `src/base-commands/paginated-list-command.ts`) to handle cursor-based pagination
- Support `--first`, `--last`, `--after`, `--before` flags for pagination
- When run interactively without pagination flags, allow users to page forward/backward through results
- Always support `--json` for machine-readable paginated output

The `PaginatedListCommand` base class handles interactive pagination UI and flag parsing automatically, so commands only need to implement the data fetching:

```ts
export default class ListCommand extends PaginatedListCommand<typeof ListCommand> {
  static description = 'List resources'

  protected async fetch(cursor?: CursorInfo): Promise<PaginatedResponse<Resource>> {
    return fetchResources(this.profile.token, this.profile.hubId, cursor)
  }

  protected async render(items: Resource[], hasMore: boolean): Promise<void> {
    this.log(renderTable(items))
    if (hasMore) this.log('(Use --first/--last to paginate)')
  }
}
```

Commands that extend `BaseCommandWithProfile` should read flag values through the `resolveFlag*` helpers rather than reading `this.flags` directly. The helpers centralise the interactive prompting, `--force` handling, `required` enforcement, file/stdin resolution and error messaging that every command needs, so behaviour stays consistent across the CLI and each command stays thin.

Reading `this.flags.foo` directly only gives you the raw flag value and skips all of that shared behaviour: there is no prompt when the flag is omitted, no consistent `--force` guard, no `required` check, and no file resolution. Prefer the helpers below and only fall back to `this.flags` for values that need none of this (for example a simple boolean toggle with a sensible default that is never prompted for).

Each helper takes the flag name and an options object:

| Option     | Description                                                                                              |
| ---------- | -------------------------------------------------------------------------------------------------------- |
| `prompt`   | A function that prompts the user for a value when the flag is omitted (skipped under `--force`)          |
| `required` | Ensures a value is provided or prompted for; errors when the flag is missing (including under `--force`) |
| `default`  | The value to use when the flag is omitted and not prompted for                                           |

Under `--force` the helpers never prompt: a `required` flag that is missing errors instead of hanging on a prompt that can never be answered, which keeps commands safe to run non-interactively (in CI, scripts, or piped input).

### `resolveFlagValue(flagName, options)`

Resolves a plain flag value. Returns `{source, value}`, where `source` describes where the value came from (used in messages). Use this for ordinary string or number flags such as an `--id`.

```ts
const {value: id} = await this.resolveFlagValue('id', {
  prompt: () => input({message: 'Id'}),
  required: true,
})
```

### `resolveFlagFile(flagName, options)`

Like `resolveFlagValue`, but the value may also be a path to a file or `-` to read from stdin. When the value resolves to a file on disk its contents are read and returned; when it is `-` the piped stdin is consumed; otherwise the value is used as-is. Use it for flags that carry large or file-backed content, such as `--flow` or `--file`.

```ts
const {source, value} = await this.resolveFlagFile('file', {required: true})
```

### `resolveFlagBoolean(flagName, options)`

Resolves a boolean flag, prompting for it when omitted and honouring `--force` and a `default`. Use it for `allowNo` boolean flags where the user may be prompted, such as `--replace` / `--no-replace`.

```ts
const replace = await this.resolveFlagBoolean('replace', {
  default: false,
  prompt: () => confirm({default: false, message: 'Replace flows that already exist?'}),
})
```

### Confirmation prompts

Use `this.confirm(message?)` for yes/no confirmations before a destructive or irreversible action. It always prompts with a default answer of "no" — the user must explicitly type "y" to proceed, so an accidental Enter never confirms a destructive action. It returns `true` without prompting when `--force` is set, so add a `--force` boolean flag to any command that confirms.

```ts
const confirmed = await this.confirm(`Are you sure you want to delete flow "${id}"?`)

if (!confirmed) {
  return this.error('Aborted', {exit: 1})
}
```

## Testing

- Test files are co-located with source: `src/commands/<topic>/<command>.spec.ts`.
- Invoke commands directly via the command class: `<ClassName>.run([...args], config)`. Do **not** use `runCommand` from `@oclif/test`.
- Wrap the invocation in `captureOutput` from `@oclif/test` to capture `stdout`, `stderr`, and any thrown `error`.
- Do **not** load or pass a `Config` from `@oclif/core` — call `<ClassName>.run([...args])` with just the argv. oclif builds the config automatically.
- Use `describe`/`it`/`expect` from `vitest`.
- Run tests with `pnpm test`.

### Snapshot assertions

- Prefer `expect(stdout).toMatchInlineSnapshot()` with **no arguments** to assert command output. Vitest populates the inline snapshot on the first run — leave the parentheses empty and let it fill in.
- Avoid `expect(stdout).to.contain('<expected output>')` for verifying rendered output.
- Substring assertions (`to.contain`) are still appropriate for narrow checks such as error messages (e.g. `expect(error?.message).to.contain('No default profile is set')`).

### Test template

```ts
import {captureOutput} from '@oclif/test'
import {beforeEach, describe, expect, it} from 'vitest'

import MyCommand from './<command>.command.js'

describe('<command name>', () => {
  it('runs <command>', async () => {
    const {stdout} = await captureOutput(async () => MyCommand.run(['--flag', 'value']))
    expect(stdout).toMatchInlineSnapshot()
  })
})
```

## CLI Design

Follow the [Command Line Interface Guidelines](https://clig.dev/) (clig.dev) as the primary reference for CLI design decisions. Key principles to apply:

- **Prefer flags over positional args** — clearer intent, easier to extend without breaking changes.
- **Human-readable output by default; machine-readable via `--json`** — already enforced via oclif's `enableJsonFlag`.
- **Prompt interactively only when stdin is a TTY** — skip prompts and require flags when running non-interactively (e.g. in CI).
- **Never prompt under `--force`** — required flags that are missing should error, not hang.
- **Confirm before destructive actions** — use `this.confirm()` with a `--force` bypass flag.
- **Send output to stdout, messaging to stderr** — oclif's `this.log()` / `this.warn()` / `this.error()` handles this correctly.
- **Output success state changes** — tell the user what changed after a mutating command.
- **Return zero on success, non-zero on failure** — oclif handles this; never swallow errors silently.
- **Avoid reading secrets from flags or env vars** — use credential files or prompts with hidden input instead.

When in doubt, read the relevant section of clig.dev before making a design decision.

## Code Conventions

- All imports must use **ES module** syntax (no `require()`).
- Use `node:` prefix for Node built-in imports (e.g. `import path from 'node:path'`).
- TypeScript strict mode is enabled — no implicit `any`, no unsafe assignments.
- Do not use `console.log` in command implementations; use `this.log()`, `this.warn()`, or `this.error()` from the oclif `Command` base class.
- Keep command implementations thin — extract data-fetching logic into a co-located `<command>.service.ts` (or a topic-level `<topic>.service.ts` when shared), and put shared types in `src/types/`.
- All generated code must conform to the project's ESLint rules. Run `pnpm lint` after making changes and fix any errors before finishing.

## Comments

Write comments only when they add information the code cannot express on its own. Apply these rules consistently:

**Remove** comments that:

- Restate what a function name, type name, or return type already says (e.g. `/** Build zeroed action counts. */` above `emptyCounts()`)
- Describe what a code branch obviously does (e.g. `// Return undefined when no log file was requested` above an `if (x === undefined) return undefined`)
- Repeat the function signature in prose

**Keep** comments that explain:

- _Why_ a non-obvious decision was made (e.g. `// Extension ids are not stable across hubs — label is the match key.`)
- A subtle invariant or constraint that isn't visible from the types (e.g. `// A brand new extension cannot already have this release, so it must be created rather than updated.`)
- A deliberate policy with a surprising edge case (e.g. `// When two extensions share a label the first one wins.`)
- Runtime behaviour that isn't obvious from the code structure (e.g. `// Suppress detail on interactive terminals to avoid flooding; surface only failures.`)
- Why a failure is captured rather than thrown, when that pattern is intentional

**Prefer renaming** over commenting when a better name removes the need for the comment entirely (e.g. rename `importInstanceRecord` → `upsertInstance` rather than adding `// create or update`).
**Prefer extracting** a function over commenting when a block of code is complex enough to need explanation (e.g. `// Build the table rows` → `const rows = buildTableRows(...)`).

## Commit Messages

Follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<optional scope>): <short description>
```

Common types: `feat`, `fix`, `chore`, `docs`, `test`, `refactor`, `ci`.

Examples:

- `feat(profiles): add --json flag to output as JSON`
- `fix(profiles): handle missing credentials gracefully`
- `chore: update dependencies`

## Scripts

| Command        | Description                             |
| -------------- | --------------------------------------- |
| `pnpm build`   | Clean and compile TypeScript to `dist/` |
| `pnpm test`    | Run all tests with Vitest               |
| `pnpm lint`    | Run ESLint                              |
| `./bin/dev.js` | Run CLI locally without building        |

## Links

- Repository: https://github.com/amplience/workforce-cli
- Issues: https://github.com/amplience/workforce-cli/issues
- oclif docs: https://oclif.io/docs/introduction
