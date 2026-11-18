# Amplience Workforce CLI

[![Build](https://github.com/amplience/workforce-cli/actions/workflows/build.yml/badge.svg?branch=main)](https://github.com/amplience/workforce-cli/actions/workflows/build.yml)
[![npm](https://img.shields.io/npm/v/@amplience/workforce-cli)](https://www.npmjs.com/package/@amplience/workforce-cli)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

A CLI for [Amplience Workforce](https://amplience.com/developers/docs/workforce/), built with [oclif](https://oclif.io).

![Workforce CLI screenshot](./docs/screenshot.png)

`workforce` manages Amplience Workforce configuration from the terminal or a CI pipeline, including profiles, flows, extensions, custom templates, webhooks and AI models. Many configuration commands support NDJSON export/import for hub backups, cross-hub migrations and bulk changes.

- [Amplience Workforce CLI](#amplience-workforce-cli)
  - [Principles of operation](#principles-of-operation)
  - [Requirements](#requirements)
  - [Installation](#installation)
  - [Local installation, development and validation](#local-installation-development-and-validation)
- [Command Topics](#command-topics)
  - [User guides and recipes](#user-guides-and-recipes)
  - [Development](#development)
  - [Troubleshooting](#troubleshooting)

## Principles of operation

The command principles are common to most actions, of course there are some anomalies as not every action requires the same extent of commands. The same approach can be used regardless of which set of actions you want to use.

- [Profiles](docs/paradigms/profiles.md) — how credentials and the default hub are resolved
- [Permissions](docs/paradigms/permissions.md) — the role your user needs, per command, and how to obtain a personal access token
- [Hub ownership](docs/paradigms/hub-ownership.md) — why commands only change entities that belong to the profile's hub, and what isn't checked
- [Interactive prompts](docs/paradigms/interactive-prompts.md) — entering omitted values, confirmations and automated usage
- [Chaining commands, stdout & stdin](docs/paradigms/chaining-stdout-and-stdin.md) — capturing command outputs to a file, passing files, `-`, or piped output between commands
- [Import & export](docs/paradigms/import-export.md) — exporting/importing an entity together with its dependencies
- [Secrets](docs/paradigms/secrets.md) — why secret values are never exported, and how placeholders are resolved on import
- [Substitutions](docs/paradigms/substitutions.md) — rewriting values across an import with `--substitutions-file`

## Requirements

- Node.js >= 24.0.0

Development additionally needs [pnpm](https://pnpm.io) >= 12.0.0, see [docs/development.md](docs/development.md).

## Installation

Install the CLI globally from npm:

```sh-session
$ npm install -g @amplience/workforce-cli
```

Then follow the [installation and first-use guide](docs/user-guides/getting-started.md) to connect to a hub.

<!-- usage -->

```sh-session
$ npm install -g @amplience/workforce-cli
$ workforce COMMAND
running command...
$ workforce (--version)
@amplience/workforce-cli/0.0.0-development darwin-arm64 node-v26.13.0
$ workforce --help [COMMAND]
USAGE
  $ workforce COMMAND
...
```

<!-- usagestop -->

Upgrade with `npm install -g @amplience/workforce-cli@latest`. Release notes for every version are on the [GitHub Releases](https://github.com/amplience/workforce-cli/releases) page.
### Shell autocomplete

Tab-completion of commands and flags is a one-time setup per machine and shell. Show the instructions for your shell (`zsh`, `bash` or `powershell`):

```sh-session
$ workforce autocomplete zsh
```

For zsh this amounts to:

```sh-session
$ printf "$(workforce autocomplete script zsh)" >> ~/.zshrc; source ~/.zshrc
```

New terminals pick it up automatically afterwards. Run `workforce autocomplete --refresh-cache` after upgrading to refresh the completion cache.

## Local installation, development and validation

For [local installation](docs/development.md#development), [package validation](docs/development.md#packaging) and general developer guidance please refer to [`docs/development.md`](docs/development.md)

<!-- commands -->

# Command Topics

- [`workforce ai-models`](docs/commands/ai-models.md) - Manage AI models available to content generation.
- [`workforce autocomplete`](docs/commands/autocomplete.md) - Display autocomplete installation instructions.
- [`workforce custom-templates`](docs/commands/custom-templates.md) - Manage custom templates (content generation brief templates).
- [`workforce extensions`](docs/commands/extensions.md) - Manage extensions that can be used in content flows.
- [`workforce flows`](docs/commands/flows.md) - Manage content flows and start runs through webhooks.
- [`workforce help`](docs/commands/help.md) - Display help for workforce.
- [`workforce hubs`](docs/commands/hubs.md) - Export and manage entire hubs.
- [`workforce profiles`](docs/commands/profiles.md) - Manage profiles that store credentials for CLI use.
- [`workforce runs`](docs/commands/runs.md) - Inspect and export content flow runs.
- [`workforce utils`](docs/commands/utils.md) - Utilities to support core commands.
- [`workforce webhooks`](docs/commands/webhooks.md) - Manage webhooks that notify external systems of hub events.
- [`workforce whoami`](docs/commands/whoami.md) - Show the user and hub for the default profile.

<!-- commandsstop -->

## User guides and recipes

New to the CLI? Follow the [user guides and recipes](docs/user-guides/README.md) for step-by-step instructions.

## Development

Building, linting, testing, and the conventions commands are expected to follow are covered in [docs/development.md](docs/development.md).

## Troubleshooting

Every command reports failures the same way — friendly messages for common API errors, a `--verbose`/`DEBUG` flag for full stack traces, and a rolling error log at `~/.amplience/workforce/logs/error.log`. See [docs/troubleshooting.md](docs/troubleshooting.md) for details.

## FAQ

Answers to common questions, such as how to check which version you are on, are in [FAQ](docs/faq.md).

## Support

See [Support](support.md).

## Contributing

See [Contributing](CONTRIBUTING.md).
