# Amplience Workforce CLI

A CLI for [Amplience Workforce](https://github.com/amplience/workforce-cli), built with [oclif](https://oclif.io).

## Requirements

- Node.js >= 24.0.0
- [pnpm](https://pnpm.io) >= 11.0.0

## Installation

```sh
# Clone the repository
git clone https://github.com/amplience/workforce-cli.git
cd workforce-cli

# Install dependencies
pnpm install

# Build
pnpm build
```

## Contents

<!-- toc -->

- [Amplience Workforce CLI](#amplience-workforce-cli)
- [Clone the repository](#clone-the-repository)
- [Install dependencies](#install-dependencies)
- [Build](#build)
- [Command Topics](#command-topics)
- [Print the full stack trace on failure](#print-the-full-stack-trace-on-failure)
- [Same, via an environment variable](#same-via-an-environment-variable)
- [Run in development mode (uses ts-node, no build required)](#run-in-development-mode-uses-ts-node-no-build-required)
- [Lint](#lint)
- [Run tests](#run-tests)
- [Build](#build)
<!-- tocstop -->

## Usage

<!-- usage -->

```sh-session
$ npm install -g workforce-cli
$ workforce COMMAND
running command...
$ workforce (--version)
workforce-cli/0.0.0 darwin-arm64 node-v24.13.1
$ workforce --help [COMMAND]
USAGE
  $ workforce COMMAND
...
```

<!-- usagestop -->

## Commands

<!-- commands -->

# Command Topics

- [`workforce ai-models`](docs/commands/ai-models.md) - Manage AI models available to content generation
- [`workforce audiences`](docs/commands/audiences.md) - Manage content generation audiences
- [`workforce brands`](docs/commands/brands.md) - Manage brands (content generation brand voices)
- [`workforce custom-templates`](docs/commands/custom-templates.md) - Manage custom templates (content generation brief templates)
- [`workforce exports`](docs/commands/exports.md) - Work with data produced by export commands, such as secret placeholders
- [`workforce extensions`](docs/commands/extensions.md) - Manage extensions that can be used in content flows
- [`workforce flows`](docs/commands/flows.md) - Inspect content flows and their runs
- [`workforce help`](docs/commands/help.md) - Display help for workforce.
- [`workforce plugins`](docs/commands/plugins.md) - List installed plugins.
- [`workforce profiles`](docs/commands/profiles.md) - Manage profiles that store credentials for CLI use
- [`workforce tones`](docs/commands/tones.md) - Manage tones of voice
- [`workforce webhooks`](docs/commands/webhooks.md) - Manage webhooks that notify external systems of hub events
- [`workforce whoami`](docs/commands/whoami.md) - Show the user and hub for the default profile

<!-- commandsstop -->

## Troubleshooting

Every command reports failures in a consistent way, so you can tell at a glance what went wrong and where to look for details.

### Friendly error messages

Common API failures are shown as short, actionable messages rather than raw stack traces:

- **Network failure** — "Could not reach the Amplience API. Check your internet connection and try again."
- **Rate limited (HTTP 429)** — "Too many requests. Wait a moment and try again."
- **Authentication failure (HTTP 401/403)** — "Authentication failed. Check your credentials with `workforce whoami`."

Fetching a resource by an id that does not exist (for example `workforce flows get --id <unknown-id>`) reports that nothing was found and points you at the matching `list` command to discover valid ids. If a profile's assigned hub id is no longer valid, commands tell you to fix it with `workforce profiles set-hub`.

### Verbose output

Every command accepts a `--verbose` flag that prints the full stack trace to stderr when something goes wrong. You can also enable this by setting the `DEBUG` environment variable.

```sh
# Print the full stack trace on failure
workforce flows list --verbose

# Same, via an environment variable
DEBUG=1 workforce flows list
```

### Error reports

Whenever a command fails, a detailed report is appended to a rolling log file:

```
~/.amplience/workforce/logs/error.log
```

Each report records the timestamp, CLI version, Node version, platform, the command and its (redacted) arguments, and the error with its stack trace. The log is rotated to `error.log.1` once it grows beyond ~1 MB. When you report an issue, attaching this report helps with diagnosis.

## Development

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

### Resolving flag values

Commands that extend `BaseCommandWithProfile` should read flag values through the `resolveFlag*` helpers rather than reading `this.flags` directly. The helpers centralise the interactive prompting, `--force` handling, `required` enforcement, file/stdin resolution and error messaging that every command needs, so behaviour stays consistent across the CLI and each command stays thin.

Reading `this.flags.foo` directly only gives you the raw flag value and skips all of that shared behaviour: there is no prompt when the flag is omitted, no consistent `--force` guard, no `required` check, and no file resolution. Prefer the helpers below and only fall back to `this.flags` for values that need none of this (for example a simple boolean toggle with a sensible default that is never prompted for).

Each helper takes the flag name and an options object:

| Option     | Description                                                                                              |
| ---------- | -------------------------------------------------------------------------------------------------------- |
| `prompt`   | A function that prompts the user for a value when the flag is omitted (skipped under `--force`)          |
| `required` | Ensures a value is provided or prompted for; errors when the flag is missing (including under `--force`) |
| `default`  | The value to use when the flag is omitted and not prompted for                                           |

When a flag is omitted the helpers prompt interactively (via the `prompt` function) so users can supply the value on demand. Under `--force` they never prompt: a `required` flag that is missing errors instead of hanging on a prompt that can never be answered, which keeps commands safe to run non-interactively (in CI, scripts, or piped input).

#### `resolveFlagValue(flagName, options)`

Resolves a plain flag value. Returns `{source, value}`, where `source` describes where the value came from (used in messages). Use this for ordinary string or number flags such as an `--id`.

```ts
const {value: id} = await this.resolveFlagValue('id', {
  prompt: () => input({message: 'Id'}),
  required: true,
})
```

#### `resolveFlagFile(flagName, options)`

Like `resolveFlagValue`, but the value may also be a path to a file or `-` to read from stdin. When the value resolves to a file on disk its contents are read and returned; when it is `-` the piped stdin is consumed; otherwise the value is used as-is. This lets a flag accept either an inline value, a file path, or piped input interchangeably. Use it for flags that carry large or file-backed content, such as `--flow` or `--file`.

```ts
const {source, value} = await this.resolveFlagFile('file', {required: true})
```

#### `resolveFlagBoolean(flagName, options)`

Resolves a boolean flag, prompting for it when omitted and honouring `--force` and a `default`. Use it for `allowNo` boolean flags where the user may be prompted, such as `--replace` / `--no-replace`.

```ts
const replace = await this.resolveFlagBoolean('replace', {
  default: false,
  prompt: () => confirm({default: false, message: 'Replace flows that already exist?'}),
})
```

### Progress spinners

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

### Commit Convention

This project follows [Conventional Commits](https://www.conventionalcommits.org/). Commit messages are linted with [commitlint](https://commitlint.js.org/).
