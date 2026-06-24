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
- **Shared oclif base command classes live in `src/base-commands/`** (e.g. `base-command-with-profile.ts`). Use them to avoid repeating profile/hub resolution in every command — see [Commands that need the default profile](#commands-that-need-the-default-profile).
- The compiled output goes to `dist/` — never edit `dist/` directly.
- The binary entry point is `bin/run.js` (production) and `bin/dev.js` (development/ts-node).

## Adding a New Command

1. Create `src/commands/<topic>/<command>/` directory.
2. Create `<command>.command.ts` with a **default export**. Extend `BaseCommandWithProfile` from `src/base-commands/base-command-with-profile.ts` if the command needs the default profile/hub (see [Commands that need the default profile](#commands-that-need-the-default-profile)); otherwise extend `Command` from `@oclif/core`.
3. Define `static description`, `static args`, `static flags`, and `static examples`.
4. Create `index.ts` that re-exports the default: `export {default} from './<command>.command.js'`.
5. Add a co-located `<command>.command.spec.ts` test file.
6. If the command fetches data, put that logic in a co-located `<command>.service.ts` (with a `<command>.service.spec.ts`), and define any shared types under `src/types/`.

**Do not regenerate the manifest after creating new commands.** We only generate the manifest for production builds, and oclif automatically discovers commands in development mode.

**All arguments should be flags** — do not use positional arguments.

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

```ts
import {Args, Command, Flags} from '@oclif/core'

export default class MyCommand extends Command {
  static args = {
    name: Args.string({description: 'Description of arg', required: true}),
  }
  static description = 'Short description of what this command does'
  static examples = [`<%= config.bin %> <%= command.id %> example-arg --flag value`]
  static flags = {
    flag: Flags.string({char: 'f', description: 'Description of flag', required: false}),
  }

  async run(): Promise<void> {
    const {args, flags} = await this.parse(MyCommand)
    // implementation
  }
}
```

## Commands that need the default profile

Most commands operate against the hub assigned to the **default profile**. Do **not** re-implement the profile/hub lookup in each command — extend `BaseCommandWithProfile` from `src/base-commands/base-command-with-profile.ts` instead.

`BaseCommandWithProfile` adds a `--profile` flag (via `static baseFlags`) to every command that extends it, letting users override the default profile per-invocation. During `init()` it resolves the profile and exposes it as a protected property:

```ts
protected profile: Profile & {hubId: string}
```

The profile is resolved from the `--profile` flag, falling back to the default profile when the flag is omitted. If resolution fails, `init()` calls `this.error()` (which halts the command before `run()`) when:

- no profile is selected (no `--profile` and no default profile set),
- the selected profile does not exist, or
- the resolved profile has no hub assigned.

By the time `run()` executes, `this.profile` is guaranteed to be a validated `Profile` with `hubId` typed as a `string` (never `undefined`), so you can destructure `token` and `hubId` directly.

`BaseCommandWithProfile` follows the [oclif base class pattern](https://oclif.io/docs/base_class/): it is generic over the command type (`BaseCommandWithProfile<typeof MyCommand>`), parses flags and args in `init()`, and exposes them as `this.flags` and `this.args`. **Do not call `this.parse(MyCommand)` yourself** — read `this.flags`/`this.args` directly.

```ts
import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {fetchSomething} from './my-command.service.js'

export default class MyCommand extends BaseCommandWithProfile<typeof MyCommand> {
  static description = 'Does something with the default profile'
  static enableJsonFlag = true
  static flags = {
    id: Flags.string({char: 'i', description: 'The id', required: false}),
  }

  async run(): Promise<MyData> {
    const {flags} = this
    const {hubId, token} = this.profile

    const data = await fetchSomething(token, hubId, flags.id)
    this.log(renderData(data))
    return data
  }
}
```

**When not to use it:** if a command needs to behave differently when no hub is assigned (e.g. `whoami`, which warns and renders partial output rather than erroring), keep extending `Command` and resolve the profile manually with the helpers in `src/lib/credentials.ts`.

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

## Code Conventions

- All imports must use **ES module** syntax (no `require()`).
- Use `node:` prefix for Node built-in imports (e.g. `import path from 'node:path'`).
- TypeScript strict mode is enabled — no implicit `any`, no unsafe assignments.
- Do not use `console.log` in command implementations; use `this.log()`, `this.warn()`, or `this.error()` from the oclif `Command` base class.
- Keep command implementations thin — extract data-fetching logic into a co-located `<command>.service.ts` (or a topic-level `<topic>.service.ts` when shared), and put shared types in `src/types/`.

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
