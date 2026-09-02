# Development

```sh
# Run in development mode (uses ts-node, no build required)
./bin/dev.js <COMMAND>

# Lint
pnpm lint

# Run tests
pnpm test

# Build
pnpm build
```

## Packaging

To try a production build the way it will be installed by end users, pack it into a tarball and install that globally instead of publishing:

```sh
pnpm build
pnpm pack
npm install -g ./amplience-workforce-cli-*.tgz
```

## Resolving flag values

Commands that extend `BaseCommandWithProfile` should read flag values through the `resolveFlag*` helpers rather than reading `this.flags` directly. The helpers centralise the interactive prompting, `--force` handling, `required` enforcement, file/stdin resolution and error messaging that every command needs, so behaviour stays consistent across the CLI and each command stays thin.

Reading `this.flags.foo` directly only gives you the raw flag value and skips all of that shared behaviour: there is no prompt when the flag is omitted, no consistent `--force` guard, no `required` check, and no file resolution. Prefer the helpers below and only fall back to `this.flags` for values that need none of this (for example a simple boolean toggle with a sensible default that is never prompted for).

Each helper takes the flag name and an options object:

| Option     | Description                                                                                              |
| ---------- | -------------------------------------------------------------------------------------------------------- |
| `prompt`   | A function that prompts the user for a value when the flag is omitted (skipped under `--force`)          |
| `required` | Ensures a value is provided or prompted for; errors when the flag is missing (including under `--force`) |
| `default`  | The value to use when the flag is omitted and not prompted for                                           |

When a flag is omitted the helpers prompt interactively (via the `prompt` function) so users can supply the value on demand. Under `--force` they never prompt: a `required` flag that is missing errors instead of hanging on a prompt that can never be answered, which keeps commands safe to run non-interactively (in CI, scripts, or piped input).

### `resolveFlagValue(flagName, options)`

Resolves a plain flag value. Returns `{source, value}`, where `source` describes where the value came from (used in messages). Use this for ordinary string or number flags such as an `--id`.

```ts
const {value: id} = await this.resolveFlagValue('id', {
  prompt: () => input({message: 'Id'}),
  required: true,
})
```

### `resolveFlagFile(flagName, options)`

Like `resolveFlagValue`, but the value may also be a path to a file or `-` to read from stdin. When the value resolves to a file on disk its contents are read and returned; when it is `-` the piped stdin is consumed; otherwise the value is used as-is. This lets a flag accept either an inline value, a file path, or piped input interchangeably. Use it for flags that carry large or file-backed content, such as `--flow` or `--file`.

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

## Progress spinners

Commands can display a reusable progress spinner for long-running operations. `BaseCommand` provides a `spinner()` method that returns a spinner instance with `start()`, `update()`, and `stop()` methods:

```ts
const spinner = this.spinner()
spinner.start('Loading data...')
// ... do async work ...
spinner.update('Processing...')
// ... continue work ...
spinner.stop('Done!')
```

The spinner automatically handles rendering without interfering with command output, and is only shown when stdout is a TTY (not when piping output or running non-interactively).

## Commit Convention

This project follows [Conventional Commits](https://www.conventionalcommits.org/). Commit messages are linted with [commitlint](https://commitlint.js.org/).

## Import/export architecture

See [import-export-architecture.md](development/import-export-architecture.md) for a deep dive into the base command classes, importer contracts, and dependency orchestration behind the `--with-dependencies` import/export commands.
