# Amplience Workforce CLI

A CLI for [Amplience Workforce](https://github.com/amplience/workforce-cli), built with [oclif](https://oclif.io).

## What is this?

`workforce` manages the entities behind Amplience Workforce content generation — profiles, flows, extensions, brands, tones, audiences, custom templates, webhooks and AI models — from the terminal or a CI pipeline. Every entity type supports listing and inspection, most support create/update/delete, and most support NDJSON-based export/import so you can back up a hub, move content between hubs, or script bulk changes.

## CLI Paradigms

A handful of concepts recur across commands. Read these once and most flags across the CLI will make sense:

- [Profiles](docs/paradigms/profiles.md) — how credentials and the default hub are resolved
- [Import & export](docs/paradigms/import-export.md) — NDJSON vs `--output json`, and exporting/importing an entity together with its dependencies
- [Secrets](docs/paradigms/secrets.md) — why secret values are never exported, and how placeholders are resolved on import
- [Substitutions](docs/paradigms/substitutions.md) — rewriting values across an import with `--substitutions-file`
- [Guard rails](docs/paradigms/guard-rails.md) — dry runs, automatic backups, and confirmation prompts
- [Piping & stdin](docs/paradigms/piping-and-stdin.md) — passing files, `-`, or piped output between commands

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

## Contents

<!-- toc -->

- [Amplience Workforce CLI](#amplience-workforce-cli)
  - [What is this?](#what-is-this)
  - [CLI Paradigms](#cli-paradigms)
  - [Requirements](#requirements)
  - [Installation](#installation)
  - [Usage](#usage)
  - [Contents](#contents)
  - [Commands](#commands)
- [Command Topics](#command-topics)
  - [Guides](#guides)
  - [Development](#development)
  - [Troubleshooting](#troubleshooting)
<!-- tocstop -->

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

## Guides

Step-by-step walkthroughs for common tasks:

- [Back up a hub to source control](docs/guides/backup-to-source-control.md)
- [Migrate content to another hub](docs/guides/migrate-to-another-hub.md)

## Development

Building, linting, testing, and the conventions commands are expected to follow are covered in [docs/development.md](docs/development.md).

## Troubleshooting

Every command reports failures the same way — friendly messages for common API errors, a `--verbose`/`DEBUG` flag for full stack traces, and a rolling error log at `~/.amplience/workforce/logs/error.log`. See [docs/troubleshooting.md](docs/troubleshooting.md) for details.
