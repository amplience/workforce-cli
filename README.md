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

- [Amplience Workforce CLI](#amplience-workforce-cli)
  - [Requirements](#requirements)
  - [Installation](#installation)
  - [Contents](#contents)
  - [Usage](#usage)
  - [Commands](#commands)
    - [`workforce help [COMMAND]`](#workforce-help-command)
    - [`workforce whoami`](#workforce-whoami)
    - [`workforce profiles`](#workforce-profiles)
    - [`workforce profiles add`](#workforce-profiles-add)
    - [`workforce profiles list`](#workforce-profiles-list)
    - [`workforce profiles use`](#workforce-profiles-use)
    - [`workforce profiles remove`](#workforce-profiles-remove)
    - [`workforce profiles set-hub`](#workforce-profiles-set-hub)
    - [`workforce flows`](#workforce-flows)
    - [`workforce flows list`](#workforce-flows-list)
    - [`workforce flows get`](#workforce-flows-get)
    - [`workforce flows create`](#workforce-flows-create)
    - [`workforce flows update`](#workforce-flows-update)
    - [`workforce flows delete`](#workforce-flows-delete)
    - [`workforce flows export`](#workforce-flows-export)
      - [Exporting flow dependencies](#exporting-flow-dependencies)
    - [Automatic backups before importing](#automatic-backups-before-importing)
    - [`workforce flows import`](#workforce-flows-import)
    - [`workforce flows runs list`](#workforce-flows-runs-list)
    - [`workforce flows runs get`](#workforce-flows-runs-get)
    - [`workforce extensions`](#workforce-extensions)
    - [`workforce extensions list`](#workforce-extensions-list)
    - [`workforce extensions get`](#workforce-extensions-get)
    - [`workforce extensions create`](#workforce-extensions-create)
    - [`workforce extensions update`](#workforce-extensions-update)
    - [`workforce extensions delete`](#workforce-extensions-delete)
    - [`workforce extensions releases`](#workforce-extensions-releases)
    - [`workforce extensions releases list`](#workforce-extensions-releases-list)
    - [`workforce extensions releases get`](#workforce-extensions-releases-get)
    - [`workforce extensions releases create`](#workforce-extensions-releases-create)
    - [`workforce extensions releases update`](#workforce-extensions-releases-update)
    - [`workforce extensions releases delete`](#workforce-extensions-releases-delete)
    - [`workforce extensions instances`](#workforce-extensions-instances)
    - [`workforce extensions instances get`](#workforce-extensions-instances-get)
    - [`workforce extensions instances create`](#workforce-extensions-instances-create)
    - [`workforce extensions instances update`](#workforce-extensions-instances-update)
    - [`workforce extensions instances delete`](#workforce-extensions-instances-delete)
    - [`workforce extensions instances list`](#workforce-extensions-instances-list)
    - [`workforce extensions instances export`](#workforce-extensions-instances-export)
      - [Secret env var placeholders](#secret-env-var-placeholders)
      - [Automating replacements before importing](#automating-replacements-before-importing)
    - [`workforce extensions instances import`](#workforce-extensions-instances-import)
    - [`workforce custom-templates`](#workforce-custom-templates)
    - [`workforce custom-templates list`](#workforce-custom-templates-list)
    - [`workforce custom-templates get`](#workforce-custom-templates-get)
    - [`workforce custom-templates create`](#workforce-custom-templates-create)
    - [`workforce custom-templates update`](#workforce-custom-templates-update)
    - [`workforce custom-templates delete`](#workforce-custom-templates-delete)
    - [`workforce custom-templates export`](#workforce-custom-templates-export)
      - [Exporting custom template dependencies](#exporting-custom-template-dependencies)
    - [`workforce custom-templates import`](#workforce-custom-templates-import)
    - [`workforce tones`](#workforce-tones)
    - [`workforce tones list`](#workforce-tones-list)
    - [`workforce tones create`](#workforce-tones-create)
    - [`workforce tones update`](#workforce-tones-update)
    - [`workforce tones delete`](#workforce-tones-delete)
    - [`workforce tones export`](#workforce-tones-export)
    - [`workforce tones import`](#workforce-tones-import)
    - [`workforce brands`](#workforce-brands)
    - [`workforce brands list`](#workforce-brands-list)
    - [`workforce brands create`](#workforce-brands-create)
    - [`workforce brands update`](#workforce-brands-update)
    - [`workforce brands delete`](#workforce-brands-delete)
    - [`workforce brands export`](#workforce-brands-export)
      - [Exporting brand dependencies](#exporting-brand-dependencies)
    - [`workforce brands import`](#workforce-brands-import)
    - [`workforce ai-models`](#workforce-ai-models)
    - [`workforce ai-models list`](#workforce-ai-models-list)
    - [`workforce ai-models enable`](#workforce-ai-models-enable)
    - [`workforce ai-models disable`](#workforce-ai-models-disable)
    - [`workforce ai-models export`](#workforce-ai-models-export)
    - [`workforce ai-models import`](#workforce-ai-models-import)
    - [`workforce audiences`](#workforce-audiences)
    - [`workforce audiences list`](#workforce-audiences-list)
    - [`workforce audiences create`](#workforce-audiences-create)
    - [`workforce audiences update`](#workforce-audiences-update)
    - [`workforce audiences delete`](#workforce-audiences-delete)
    - [`workforce audiences export`](#workforce-audiences-export)
    - [`workforce audiences import`](#workforce-audiences-import)
    - [`workforce webhooks`](#workforce-webhooks)
    - [`workforce webhooks list`](#workforce-webhooks-list)
    - [`workforce webhooks get`](#workforce-webhooks-get)
    - [`workforce webhooks create`](#workforce-webhooks-create)
    - [`workforce webhooks update`](#workforce-webhooks-update)
    - [`workforce webhooks delete`](#workforce-webhooks-delete)
    - [`workforce webhooks export`](#workforce-webhooks-export)
    - [`workforce webhooks import`](#workforce-webhooks-import)
    - [`workforce exports secrets`](#workforce-exports-secrets)
    - [`workforce exports secrets list`](#workforce-exports-secrets-list)
    - [`workforce exports secrets generate`](#workforce-exports-secrets-generate)
    - [`workforce plugins`](#workforce-plugins)
  - [Troubleshooting](#troubleshooting)
    - [Friendly error messages](#friendly-error-messages)
    - [Verbose output](#verbose-output)
    - [Error reports](#error-reports)
  - [Development](#development)
    - [Resolving flag values](#resolving-flag-values)
      - [`resolveFlagValue(flagName, options)`](#resolveflagvalueflagname-options)
      - [`resolveFlagFile(flagName, options)`](#resolveflagfileflagname-options)
      - [`resolveFlagBoolean(flagName, options)`](#resolveflagbooleanflagname-options)
    - [Progress spinners](#progress-spinners)
    - [Commit Convention](#commit-convention)

## Usage

```sh
workforce <COMMAND>
```

## Commands

### `workforce help [COMMAND]`

Display help for `workforce` or a specific command.

```sh
workforce help [COMMAND]
```

---

### `workforce whoami`

Show the authenticated user and assigned hub for the default profile.

```sh
workforce whoami
```

---

### `workforce profiles`

Manage profiles that store credentials (a personal access token) for later CLI use.

Profiles are saved to `~/.amplience/workforce/credentials.json`, which is created with restrictive permissions (`0600`) because it holds a long-lived secret. Profile names must be kebab-case slugs — lowercase letters and numbers separated by single hyphens (e.g. `dev` or `staging-eu`).

### `workforce profiles add`

Add a profile. Provide the name as a flag, or omit it to be prompted interactively. Provide the token with `--token`, or omit it to be prompted for it interactively, in which case it is masked as you type.

```sh
# Interactive (prompts for the name, token, and hub)
workforce profiles add

# Provide the name up front; you are still prompted for the token
workforce profiles add --name dev

# Provide the name and token up front
workforce profiles add --name dev --token <personal-access-token>

# Assign a hub at creation time (skips the hub prompt)
workforce profiles add --name dev --hub <hub-id>
```

When you enter your token interactively, you are then prompted to select a hub to assign to the profile, unless you pass `--hub` or provide the token with `--token`.

| Flag      | Alias | Description                            |
| --------- | ----- | -------------------------------------- |
| `--name`  | `-n`  | Name of the profile                    |
| `--token` | `-t`  | Personal access token                  |
| `--hub`   |       | ID of the hub to assign to the profile |

### `workforce profiles list`

List the names of all stored profiles.

```sh
workforce profiles list
```

### `workforce profiles use`

Set the default profile used when commands are run. Omit `--name` to pick one from an interactive list.

```sh
# Interactive (select from list)
workforce profiles use

# Non-interactive
workforce profiles use --name dev
```

| Flag     | Alias | Description                               |
| -------- | ----- | ----------------------------------------- |
| `--name` | `-n`  | Name of the profile to use as the default |

### `workforce profiles remove`

Remove a profile. Omit `--name` to pick one from an interactive list, and pass `--force` to skip the confirmation prompt.

```sh
# Interactive (select and confirm)
workforce profiles remove

# Non-interactive
workforce profiles remove --name dev --force
```

| Flag      | Alias | Description                   |
| --------- | ----- | ----------------------------- |
| `--name`  | `-n`  | Name of the profile to remove |
| `--force` | `-f`  | Skip the confirmation prompt  |

### `workforce profiles set-hub`

Assign an Amplience hub to a profile. Omit `--name` to pick a profile from an interactive list, and omit `--hub` to fetch and select from the hubs available to that profile's token.

```sh
# Interactive (select profile, then select hub)
workforce profiles set-hub

# Select a hub interactively for a named profile
workforce profiles set-hub --name dev

# Non-interactive
workforce profiles set-hub --name dev --hub <hub-id>
```

| Flag     | Alias | Description                              |
| -------- | ----- | ---------------------------------------- |
| `--name` | `-n`  | Name of the profile to assign the hub to |
| `--hub`  |       | ID of the hub to assign to the profile   |

---

### `workforce flows`

Manage content flows on the hub assigned to the default profile.

These commands output a human-readable table by default and support `--json` for machine-readable output. They all accept a `--profile` flag to run against a specific profile instead of the default one.

The flow definition itself is held in the `flow` field as an **escaped JSON string** (a JSON string literal whose contents are themselves JSON). It is omitted from the human-readable tables but included in `--json` output, where it appears escaped. This is the same representation `flows create` expects for its `--flow` flag, so output from `flows get --json` can be fed back into `flows create`.

### `workforce flows list`

List content flows on the hub assigned to the default profile. When run interactively without pagination flags, you can page forward and backward through the results. Pass pagination flags or `--json` for non-interactive output.

```sh
# List flows
workforce flows list

# Fetch the first 10 flows
workforce flows list --first 10

# Page forward using a cursor
workforce flows list --first 10 --after Y3Vyc29yOjEw

# Page backward using a cursor
workforce flows list --last 10 --before Y3Vyc29yOjEw
```

| Flag        | Description                                   |
| ----------- | --------------------------------------------- |
| `--first`   | Number of flows to fetch from the start       |
| `--last`    | Number of flows to fetch from the end         |
| `--after`   | Fetch flows after this cursor                 |
| `--before`  | Fetch flows before this cursor                |
| `--profile` | Profile to use instead of the default profile |

### `workforce flows get`

Get a single content flow by its id. The `flow` field is returned as an escaped JSON string in `--json` output (it is not shown in the table).

```sh
workforce flows get --id <flow-id>

# Interactive (prompts for the id)
workforce flows get
```

| Flag        | Alias | Description                                   |
| ----------- | ----- | --------------------------------------------- |
| `--id`      | `-i`  | ID of the content flow to fetch               |
| `--profile` |       | Profile to use instead of the default profile |

### `workforce flows create`

Create a content flow on the hub assigned to the default profile. The `cmsHubId` is taken from the hub assigned to the default profile, so make sure the profile has a hub set (see `workforce profiles set-hub`).

There are two ways to provide the flow:

- Pass `--file` with a path to an exported flow JSON file that contains the `label`, `description`, and `flow` properties.
- Pass `--label`, `--description`, and `--flow` individually, where `--flow` is the flow definition as an escaped JSON string, or a path to a file containing it.

`--file` cannot be combined with `--label`, `--description`, or `--flow`. When using the individual flags, omit any of them to be prompted interactively. Before creating the flow you are asked to confirm; pass `--force` to skip the confirmation prompt. Supports `--json` for machine-readable output.

`--file` exists because exported flows are already a single JSON object containing `label`, `description`, and `flow`, so there is no need to copy each property out by hand. The `--flow` value is an escaped JSON string (the same representation `flow` has inside an exported file); the command decodes it before sending it to the API. Because the flow JSON can be large, `--flow` also accepts a path to a file containing the escaped JSON string, so you can pass `--flow ./flow.json` instead of inlining it with `--flow "$(cat ./flow.json)"`.

```sh
# Create from an exported flow file containing every property
workforce flows create --file ./exported-flow.json

# Provide the properties individually (--flow is an escaped JSON string)
workforce flows create --label "The Label" --description "The description" --flow "<escaped flow JSON string>"

# Read the escaped flow JSON from a file (path or inline contents both work)
workforce flows create --label "The Label" --description "The description" --flow ./flow.json

# Interactive (prompts for label, description, and the escaped flow JSON string)
workforce flows create
```

| Flag            | Alias | Description                                                                      |
| --------------- | ----- | -------------------------------------------------------------------------------- |
| `--file`        | `-F`  | Path to an exported flow JSON file containing the label, description, and flow   |
| `--label`       | `-l`  | Label of the content flow                                                        |
| `--description` | `-d`  | Description of the content flow                                                  |
| `--flow`        | `-f`  | The flow definition as an escaped JSON string, or a path to a file containing it |
| `--force`       |       | Skip the confirmation prompt                                                     |
| `--profile`     |       | Profile to use instead of the default profile                                    |

### `workforce flows update`

Update a content flow on the hub assigned to the default profile. Omit flags to be prompted interactively: when `--id` is omitted you are prompted for it, and when none of `--label`, `--description` or `--flow` are provided you are prompted for each of them.

The `--flow` value is an escaped JSON string (the same representation `flow` has inside an exported file); the command decodes it before sending it to the API. Because the flow JSON can be large, `--flow` also accepts a path to a file containing the escaped JSON string, so you can pass `--flow ./flow.json` instead of inlining it with `--flow "$(cat ./flow.json)"`.

Alternatively, pass `--file` with the path to a JSON file containing `id`, `label`, `description` and `flow` string properties to update every property from a single exported flow. `--file` cannot be combined with the other flags. Before updating the flow you are asked to confirm; pass `--force` to skip the confirmation prompt.

```sh
# Update the label of a flow
workforce flows update --id <flow-id> --label "New label"

# Update the flow definition (--flow is an escaped JSON string)
workforce flows update --id <flow-id> --flow "<escaped flow JSON string>"

# Read the escaped flow JSON from a file (path or inline contents both work)
workforce flows update --id <flow-id> --flow ./flow.json

# Update a flow from a JSON file
workforce flows update --file ./flow.json

# Interactive (prompts for the new values)
workforce flows update --id <flow-id>

# Interactive (prompts for the id and new values)
workforce flows update
```

| Flag            | Alias | Description                                                                      |
| --------------- | ----- | -------------------------------------------------------------------------------- |
| `--id`          | `-i`  | ID of the content flow to update                                                 |
| `--label`       | `-l`  | New label of the content flow                                                    |
| `--description` | `-d`  | New description of the content flow                                              |
| `--flow`        | `-f`  | New flow definition as an escaped JSON string, or a path to a file containing it |
| `--file`        | `-F`  | Path to a JSON file with the flow data to update (excludes the above)            |
| `--force`       |       | Skip the confirmation prompt                                                     |
| `--profile`     |       | Profile to use instead of the default profile                                    |

### `workforce flows delete`

Delete a content flow on the hub assigned to the default profile. Omit `--id` to be prompted for it. Before deleting the flow you are asked to confirm; pass `--force` to skip the confirmation prompt.

```sh
# Delete a flow
workforce flows delete --id <flow-id>

# Delete a flow without the confirmation prompt
workforce flows delete --id <flow-id> --force

# Interactive (prompts for the id)
workforce flows delete
```

| Flag        | Alias | Description                                   |
| ----------- | ----- | --------------------------------------------- |
| `--id`      | `-i`  | ID of the content flow to delete              |
| `--force`   |       | Skip the confirmation prompt                  |
| `--profile` |       | Profile to use instead of the default profile |

### `workforce flows export`

Export all content flows on the hub assigned to the default profile, or a single flow with `--flow-id`. Outputs newline-delimited JSON (one flow per line) by default, or a single JSON array with `--output json`. Redirect the output to save it to a file.

```sh
# Export all flows as newline-delimited JSON
workforce flows export

# Export a single flow by id
workforce flows export --flow-id <flow-id>

# Export all flows as a single JSON array
workforce flows export --output json

# Save the export to a file
workforce flows export > export.jsonl

# Save a JSON array export to a file
workforce flows export --output json > export.json
```

| Flag        | Description                                   |
| ----------- | --------------------------------------------- |
| `--flow-id` | Export a single flow by id                    |
| `--output`  | Output format: `ndjson` (default) or `json`   |
| `--profile` | Profile to use instead of the default profile |

#### Exporting flow dependencies

Flows reference other entities (extensions and their instances/releases, custom templates, brand voices, tones, audiences, AI models and webhooks) by id. Those ids are specific to a hub, so to move flows between hubs you also need the entities they depend on. Pass `--with-dependencies` to export the full dependency graph of the exported flows alongside them.

The flows themselves are still written to stdout (honouring `--output`). The dependencies are written to the directory given by `--dependencies-outdir` (required when `--with-dependencies` is set), one file per entity type, using the same format as `--output`:

```
<dependencies-outdir>/
  extensions.jsonl
  extension-instances.jsonl
  extension-releases.jsonl
  custom-templates.jsonl
  brands.jsonl
  tones.jsonl
  ai-models.jsonl
  audiences.jsonl
  webhooks.jsonl
```

Only the entity types actually referenced by the exported flows produce a file; unused types are omitted. Each referenced entity is written once, even when several flows use it. The output directory must be empty or not yet exist, so an export never overwrites unrelated files.

Sensitive values are replaced with placeholders you can find and replace before importing: extension-instance write-only env vars become `{{WORKFORCE_CLI:EXTENSIONS:<extension label>:<release label>:<instance label>:<field name>}}` and webhook HMAC secrets become `{{WORKFORCE_CLI:WEBHOOKS:<label>:SECRET}}`. Every label segment is scoped to the specific entity it came from (so, unlike a plain field name, two instances that both have a `CLIENT_SECRET` field never end up with the same placeholder), and any `:` inside a label is escaped as `\:` so it can't be confused with the segment delimiter. AI models are exported as their per-hub configuration (`{id, label, enabled}`), since models cannot be created or removed on a hub — only enabled or disabled.

If a referenced dependency cannot be found, it is skipped with a warning on stderr and the export continues with the dependencies that do resolve. (Genuine API or network errors still fail the command.)

```sh
# Export flows to a file and their dependencies to ./deps
workforce flows export --with-dependencies --dependencies-outdir ./deps > export.jsonl

# Same, as JSON arrays
workforce flows export --with-dependencies --dependencies-outdir ./deps --output json > export.json
```

| Flag                    | Description                                                                   |
| ----------------------- | ----------------------------------------------------------------------------- |
| `--flow-id`             | Export a single flow by id                                                    |
| `--output`              | Output format: `ndjson` (default) or `json`                                   |
| `--with-dependencies`   | Also export the entities each flow depends on, into `--dependencies-outdir`   |
| `--dependencies-outdir` | Directory to write flow dependencies to (required with `--with-dependencies`) |
| `--profile`             | Profile to use instead of the default profile                                 |

### Automatic backups before importing

Every import command backs up, by default, the existing entities it is about to overwrite — before making any changes — so a bad import can be undone. The backup is written to `~/.amplience/workforce/backups/<profile>/<timestamp>-<command>/`, in the same per-kind layout `--dependencies-outdir` produces, plus:

- `journal.jsonl` — one line per entity created, updated, skipped or failed, in the order it happened.
- `manifest.json` — a summary of the run (profile, hub, counts, and the exact command to restore from the backup).

Only entities that are actually **updated** are backed up (a create has nothing to restore to), plus any existing entities that are **reused** unchanged as dependencies so a dependency-aware restore has a complete snapshot. If nothing existing was overwritten, only the journal and manifest are written.

After the import summary, the command prints the exact command to restore the backed-up entities, e.g.:

```sh
workforce flows import --profile dev --file ~/.amplience/workforce/backups/dev/2026-08-27T10-15-30-000Z-flows-import/flows.jsonl --with-dependencies --dependencies-dir ~/.amplience/workforce/backups/dev/2026-08-27T10-15-30-000Z-flows-import --log-file ~/.amplience/workforce/backups/dev/2026-08-27T10-15-30-000Z-flows-import/restore.log
```

Restoring only undoes updates — entities the original import _created_ are not deleted. Extension-instance and webhook secrets are backed up as placeholders (never real secret values), so restoring them requires `--secrets-file` just like a normal import.

| Flag           | Description                                                                                        |
| -------------- | -------------------------------------------------------------------------------------------------- |
| `--backup`     | Back up overwritten entities and record every change before importing (default: enabled)           |
| `--no-backup`  | Skip the backup entirely                                                                           |
| `--backup-dir` | Directory to write the backup to, instead of the default `~/.amplience/workforce/backups` location |

A failure while preparing the backup (e.g. a non-empty `--backup-dir`) aborts the import before anything is changed.

### `workforce flows import`

Import content flows into the hub assigned to the default profile from a file produced by `workforce flows export`. The file may be either a JSON array of flows (`--output json`) or newline-delimited JSON (`.jsonl`, the default export format). Each flow must be a JSON object containing `label`, `description` and `flow` string properties, plus an optional `id`.

`--file` accepts either a path to a `.json`/`.jsonl` file or the raw file contents themselves. The value is treated as a path when it resolves to a file on disk; otherwise it is parsed directly as the file contents. This lets you pipe or paste an export inline without writing it to a file first.

Flows are matched by **label**: when a flow with the same label already exists on the hub it is updated, otherwise it is created. (Ids are not stable across hubs, so labels are used to support moving flows between hubs.) Flows whose label appears more than once in the import file are skipped. Progress is reported per flow, followed by a summary of how many flows were created, updated, skipped and failed.

Pass `--with-dependencies` together with `--dependencies-dir <dir>` to also import the entities each flow depends on — the folder produced by `workforce flows export --with-dependencies`. Each dependency type (extensions, extension instances, extension releases, custom templates, brands, tones, AI models, audiences, webhooks) is imported first, matched by label (AI models by their global id), then every hub-specific id inside each flow is rewritten from the source hub's id to the target hub's id before the flow is imported. Dependencies are de-duplicated so each unique entity is imported once, even when referenced by several flows. A referenced dependency that is missing from the folder is left unresolved with a warning, and the flow is still imported.

Secret placeholders written by the exporter (`{{WORKFORCE_CLI:EXTENSIONS:…}}`, `{{WORKFORCE_CLI:WEBHOOKS:…}}`) can be replaced automatically with `--secrets-file`, and any other value with `--substitutions-file` (see [Automating replacements before importing](#automating-replacements-before-importing)); anything left unresolved is imported as-is and printed as a warning.

By default, every existing flow (and dependency) this command would overwrite is backed up first — see [Automatic backups before importing](#automatic-backups-before-importing) above.

Omit `--file` to be prompted for the path. Pass `--dry-run` to preview every planned action (per dependency and per flow) without making any changes. Before importing, you are asked to confirm; pass `--force` to skip this confirmation. Supports `--json` for machine-readable output of the import summary.

```sh
# Import flows from an NDJSON export (matched by label)
workforce flows import --file ./export.jsonl --log-file ./import.log

# Import flows from a JSON array export
workforce flows import --file ./export.json --log-file ./import.log

# Import flows by passing the raw contents instead of a path
workforce flows import --file "$(cat ./export.jsonl)" --log-file ./import.log

# Preview the outcome without applying any changes
workforce flows import --file ./export.jsonl --dry-run --log-file ./import.log

# Import flows together with their dependencies from an export folder
workforce flows import --file ./flows.jsonl --with-dependencies --dependencies-dir ./deps --log-file ./import.log

# Import flows without the confirmation prompt
workforce flows import --file ./export.jsonl --force --log-file ./import.log

# Interactive (prompts for the file path or contents)
workforce flows import --log-file ./import.log
```

| Flag                     | Alias | Description                                                                                          |
| ------------------------ | ----- | ---------------------------------------------------------------------------------------------------- |
| `--file`                 | `-F`  | Path to a `.json`/`.jsonl` file, or the raw file contents, to import                                 |
| `--with-dependencies`    |       | Also import the entities each flow depends on, from `--dependencies-dir`                             |
| `--dependencies-dir`     |       | Directory to read flow dependencies from (required with `--with-dependencies`)                       |
| `--dry-run`              |       | Preview the changes without applying them                                                            |
| `--backup`               |       | Back up overwritten entities before importing (default: enabled)                                     |
| `--backup-dir`           |       | Directory to write the backup to, instead of the default location                                    |
| `--log-file`             |       | Append the action log to this file, in addition to stderr (required)                                 |
| `--secrets-file`         |       | Path to a JSON file mapping placeholder tokens to real secret values                                 |
| `--substitutions-file`   |       | Path to a JSON file mapping arbitrary strings to their replacement values                            |
| `--substitutions-output` |       | Write the substituted (not secret-replaced) import contents to this directory (requires `--dry-run`) |
| `--force`                | `-f`  | Skip the confirmation prompt                                                                         |
| `--profile`              |       | Profile to use instead of the default profile                                                        |

### `workforce flows runs list`

List runs for content flows on the hub assigned to the default profile. When run interactively without pagination flags, you can page forward and backward through the results. Pass pagination flags or `--json` for non-interactive output.

```sh
# List the most recent runs
workforce flows runs list

# Fetch the first 10 runs
workforce flows runs list --first 10

# Page forward using a cursor
workforce flows runs list --first 10 --after Y3Vyc29yOjEw

# Page backward using a cursor
workforce flows runs list --last 10 --before Y3Vyc29yOjEw
```

| Flag        | Description                                   |
| ----------- | --------------------------------------------- |
| `--first`   | Number of runs to fetch from the start        |
| `--last`    | Number of runs to fetch from the end          |
| `--after`   | Fetch runs after this cursor                  |
| `--before`  | Fetch runs before this cursor                 |
| `--profile` | Profile to use instead of the default profile |

### `workforce flows runs get`

Get a single content flow run by its id.

```sh
workforce flows runs get --id <run-id>

# Interactive (prompts for the id)
workforce flows runs get
```

| Flag        | Alias | Description                                   |
| ----------- | ----- | --------------------------------------------- |
| `--id`      | `-i`  | ID of the content flow run to fetch           |
| `--profile` |       | Profile to use instead of the default profile |

---

### `workforce extensions`

Manage extensions on the hub assigned to the default profile.

These commands output a human-readable table by default and support `--json` for machine-readable output. The `get`, `create` and `update` commands return every top-level property of the extension (the hub and organization references are shown by their id in the table, with the full data available in `--json` output).

The `create`, `update` and `delete` commands always ask you to confirm before making a change; pass `--force` to skip the confirmation and run non-interactively. Because `get --json` returns the same shape `create`/`update` accept via `--file`, output from one command can be saved to a file (or piped) and fed back into another.

### `workforce extensions list`

List extensions on the hub assigned to the default profile. When run interactively without pagination flags, you can page forward and backward through the results. Pass pagination flags or `--json` for non-interactive output.

```sh
# List extensions
workforce extensions list

# Fetch the first 10 extensions
workforce extensions list --first 10

# Page forward using a cursor
workforce extensions list --first 10 --after Y3Vyc29yOjEw

# Page backward using a cursor
workforce extensions list --last 10 --before Y3Vyc29yOjEw
```

| Flag        | Description                                   |
| ----------- | --------------------------------------------- |
| `--first`   | Number of extensions to fetch from the start  |
| `--last`    | Number of extensions to fetch from the end    |
| `--after`   | Fetch extensions after this cursor            |
| `--before`  | Fetch extensions before this cursor           |
| `--profile` | Profile to use instead of the default profile |

### `workforce extensions get`

Get a single extension by its id.

```sh
workforce extensions get --id <extension-id>

# Save the full extension to a file
workforce extensions get --id <extension-id> --json > extension.json

# Interactive (prompts for the id)
workforce extensions get
```

| Flag        | Alias | Description                                   |
| ----------- | ----- | --------------------------------------------- |
| `--id`      | `-i`  | ID of the extension to fetch                  |
| `--profile` |       | Profile to use instead of the default profile |

### `workforce extensions create`

Create an extension on the hub assigned to the default profile. The `cmsHubId` is taken from the hub assigned to the default profile, so make sure the profile has a hub set (see `workforce profiles set-hub`).

There are two ways to provide the extension:

- Pass `--file` with a path to an exported extension JSON file (or the raw contents) that contains the `label`, `description`, `url` and `icon` properties.
- Pass `--label`, `--description`, `--url` and `--icon` individually.

`--file` cannot be combined with `--label`, `--description`, `--url` or `--icon`. When using the individual flags, omit any of them to be prompted interactively. You are asked to confirm before the extension is created; pass `--force` to skip the prompt.

```sh
# Create from an exported extension file containing every property
workforce extensions create --file ./exported-extension.json

# Provide the properties individually
workforce extensions create --label "The Label" --description "The description" --url "https://example.com" --icon "https://example.com/icon.png"

# Interactive (prompts for label, description, url, and icon)
workforce extensions create
```

| Flag            | Alias | Description                                                                       |
| --------------- | ----- | --------------------------------------------------------------------------------- |
| `--file`        | `-F`  | Path to an exported extension JSON file (or the raw contents) with every property |
| `--label`       | `-l`  | Label of the extension                                                            |
| `--description` | `-d`  | Description of the extension                                                      |
| `--url`         | `-u`  | URL of the extension                                                              |
| `--icon`        | `-c`  | Icon URL of the extension                                                         |
| `--force`       |       | Skip the confirmation prompt                                                      |
| `--profile`     |       | Profile to use instead of the default profile                                     |

### `workforce extensions update`

Update an extension on the hub assigned to the default profile. Only `--id` is mandatory (you are prompted for it when omitted); provide at least one of `--label`, `--description`, `--url`, `--icon` or `--visibility` to update just those fields — you do not have to provide them all.

When run interactively with only `--id` (and no update fields), you are prompted for each field in turn; leave a field blank to keep its current value. You must change at least one field, so leaving every prompt blank is an error. In non-interactive mode (`--force` or `--json`) there is nothing to prompt, so at least one update field must be supplied up front.

Alternatively, pass `--file` with the path to a JSON file (or the raw contents) containing an `id` plus at least one updatable property. `--file` cannot be combined with the other flags. You are asked to confirm before the extension is updated; pass `--force` to skip the prompt.

```sh
# Update just the label of an extension
workforce extensions update --id <extension-id> --label "New label"

# Update several fields at once
workforce extensions update --id <extension-id> --label "New label" --description "New description"

# Update an extension from a JSON file
workforce extensions update --file ./extension.json

# Interactive (prompts for the new values)
workforce extensions update --id <extension-id>

# Interactive (prompts for the id and new values)
workforce extensions update
```

| Flag            | Alias | Description                                                                |
| --------------- | ----- | -------------------------------------------------------------------------- |
| `--id`          | `-i`  | ID of the extension to update (the only mandatory field)                   |
| `--label`       | `-l`  | New label of the extension                                                 |
| `--description` | `-d`  | New description of the extension                                           |
| `--url`         | `-u`  | New URL of the extension                                                   |
| `--icon`        | `-c`  | New icon URL of the extension                                              |
| `--visibility`  |       | New visibility of the extension: `PRIVATE`, `PUBLIC` or `UNLISTED`         |
| `--file`        | `-F`  | Path to a JSON file with the extension data to update (excludes the above) |
| `--force`       |       | Skip the confirmation prompt                                               |
| `--profile`     |       | Profile to use instead of the default profile                              |

### `workforce extensions delete`

Delete an extension by its id. You are asked to confirm before the extension is deleted; pass `--force` to skip the prompt. Supports `--json` for machine-readable output of the result.

```sh
# Delete an extension (prompts for confirmation)
workforce extensions delete --id <extension-id>

# Delete an extension without the confirmation prompt
workforce extensions delete --id <extension-id> --force

# Interactive (prompts for the id)
workforce extensions delete
```

| Flag        | Alias | Description                                   |
| ----------- | ----- | --------------------------------------------- |
| `--id`      | `-i`  | ID of the extension to delete                 |
| `--force`   |       | Skip the confirmation prompt                  |
| `--profile` |       | Profile to use instead of the default profile |

---

### `workforce extensions releases`

Manage releases of an extension on the hub assigned to the default profile.

These commands follow the same conventions as `workforce extensions`: a human-readable table by default, `--json` for machine-readable output, `--file` (a path or the raw contents) for file input, mandatory confirmation on `create`/`update`/`delete` (skippable with `--force`), and interactive prompts for anything not provided as a flag. The `get`, `create` and `update` commands return every top-level property of the release (the `extension` reference is shown by its id; source files, actions and env schema are available in `--json` output).

A release is made up of one or more **source files** — an array of `{ "path": ..., "content": ... }` objects. Provide them with `--source-files`, which accepts either a path to a JSON file or the raw JSON array.

A release also carries three status flags that map to the requirements below:

- **Publish** a release (set `draft` to `false`) with `--no-draft`.
- Mark a release as **latest** (set `latest` to `true`) with `--latest`.
- **Archive** a release (set `deprecated` to `true`) with `--deprecated`.

### `workforce extensions releases list`

List the releases for a specific extension on the hub assigned to the default profile. When run interactively without pagination flags, you can page forward and backward through the results. Pass pagination flags or `--json` for non-interactive output. `--extension-id` is required; omit it to be prompted for it.

```sh
# List releases for an extension
workforce extensions releases list --extension-id <extension-id>

# Fetch the first 10 releases
workforce extensions releases list --extension-id <extension-id> --first 10

# Page forward using a cursor
workforce extensions releases list --extension-id <extension-id> --first 10 --after Y3Vyc29yOjEw

# Page backward using a cursor
workforce extensions releases list --extension-id <extension-id> --last 10 --before Y3Vyc29yOjEw

# Interactive (prompts for the extension id, then page through results)
workforce extensions releases list
```

| Flag             | Alias | Description                                   |
| ---------------- | ----- | --------------------------------------------- |
| `--extension-id` | `-e`  | ID of the extension to list releases for      |
| `--first`        |       | Number of releases to fetch from the start    |
| `--last`         |       | Number of releases to fetch from the end      |
| `--after`        |       | Fetch releases after this cursor              |
| `--before`       |       | Fetch releases before this cursor             |
| `--profile`      |       | Profile to use instead of the default profile |

### `workforce extensions releases get`

Get a single extension release by its id.

```sh
workforce extensions releases get --id <release-id>

# Save the full release to a file
workforce extensions releases get --id <release-id> --json > release.json

# Interactive (prompts for the id)
workforce extensions releases get
```

| Flag        | Alias | Description                                   |
| ----------- | ----- | --------------------------------------------- |
| `--id`      | `-i`  | ID of the extension release to fetch          |
| `--profile` |       | Profile to use instead of the default profile |

### `workforce extensions releases create`

Create an extension release. Provide the properties individually or via `--file`. `extensionId`, `label` and `sourceFiles` are required; `releaseNotes`, `draft` (defaults to `true`) and `latest` (defaults to `false`) are optional. `--file` cannot be combined with the individual flags, and any individual flag left out is prompted for interactively. You are asked to confirm before the release is created; pass `--force` to skip the prompt.

```sh
# Create from an exported release file containing every property
workforce extensions releases create --file ./exported-release.json

# Provide the properties individually
workforce extensions releases create --extension-id <extension-id> --label "1.0.0" --source-files ./source-files.json

# Create and publish a "latest" release in one go
workforce extensions releases create --extension-id <extension-id> --label "1.0.0" --source-files ./source-files.json --no-draft --latest

# Interactive (prompts for the extension id, label, source files, and other properties)
workforce extensions releases create
```

| Flag              | Alias | Description                                                                           |
| ----------------- | ----- | ------------------------------------------------------------------------------------- |
| `--file`          | `-F`  | Path to an exported release JSON file (or the raw contents) with every property       |
| `--extension-id`  | `-e`  | ID of the extension to create the release for                                         |
| `--label`         | `-l`  | Label of the release (e.g. a version number)                                          |
| `--source-files`  | `-s`  | Path to a JSON file (or the raw JSON) with an array of `{path, content}` source files |
| `--release-notes` | `-n`  | Release notes for the release                                                         |
| `--draft`         |       | Whether the release is a draft (defaults to true). Use `--no-draft` to publish        |
| `--latest`        |       | Whether to mark the release as latest (defaults to false)                             |
| `--force`         |       | Skip the confirmation prompt                                                          |
| `--profile`       |       | Profile to use instead of the default profile                                         |

### `workforce extensions releases update`

Update an extension release. Only `--id` is required; provide any subset of the other fields to update them. This is also how you publish, mark as latest, or archive a release. Omit `--id` to be prompted for it.

When run interactively with only `--id` (and no update fields), you are prompted for the text fields (label and release notes); leave a field blank to keep its current value. You must change at least one field, so leaving every prompt blank is an error. In non-interactive mode (`--force` or `--json`) there is nothing to prompt, so at least one update field must be supplied up front. Alternatively, pass `--file` with a JSON file (or the raw contents) containing an `id` plus at least one of the updatable properties. `--file` cannot be combined with the other flags. You are asked to confirm before the release is updated; pass `--force` to skip the prompt.

```sh
# Update the label
workforce extensions releases update --id <release-id> --label "1.0.1"

# Publish a draft release
workforce extensions releases update --id <release-id> --no-draft

# Mark a release as latest
workforce extensions releases update --id <release-id> --latest

# Archive a release
workforce extensions releases update --id <release-id> --deprecated

# Update from a JSON file
workforce extensions releases update --file ./release.json

# Interactive (prompts for the id and new values)
workforce extensions releases update
```

| Flag              | Alias | Description                                                                           |
| ----------------- | ----- | ------------------------------------------------------------------------------------- |
| `--id`            | `-i`  | ID of the extension release to update                                                 |
| `--label`         | `-l`  | New label of the release                                                              |
| `--release-notes` | `-n`  | New release notes for the release                                                     |
| `--source-files`  | `-s`  | Path to a JSON file (or the raw JSON) with an array of `{path, content}` source files |
| `--draft`         |       | Whether the release is a draft. Use `--no-draft` to publish it                        |
| `--latest`        |       | Whether the release is the latest. Use `--latest` to mark it as latest                |
| `--deprecated`    |       | Whether the release is archived. Use `--deprecated` to archive it                     |
| `--file`          | `-F`  | Path to a JSON file with the release data to update (excludes the above)              |
| `--force`         |       | Skip the confirmation prompt                                                          |
| `--profile`       |       | Profile to use instead of the default profile                                         |

### `workforce extensions releases delete`

Delete an extension release by its id. You are asked to confirm before the release is deleted; pass `--force` to skip the prompt. Supports `--json` for machine-readable output of the result.

```sh
# Delete a release (prompts for confirmation)
workforce extensions releases delete --id <release-id>

# Delete a release without the confirmation prompt
workforce extensions releases delete --id <release-id> --force

# Interactive (prompts for the id)
workforce extensions releases delete
```

| Flag        | Alias | Description                                   |
| ----------- | ----- | --------------------------------------------- |
| `--id`      | `-i`  | ID of the extension release to delete         |
| `--force`   |       | Skip the confirmation prompt                  |
| `--profile` |       | Profile to use instead of the default profile |

---

### `workforce extensions instances`

Manage instances of an extension on the hub assigned to the default profile.

These commands follow the same conventions as `workforce extensions` and `workforce extensions releases`: a human-readable table by default, `--json` for machine-readable output, `--file` (a path or the raw contents) for file input, mandatory confirmation on `create`/`update`/`delete` (skippable with `--force`), and interactive prompts for anything not provided as a flag. The `get`, `create` and `update` commands return every top-level property of the instance (object references such as the extension, extension release, hub and organization are shown by their id; the full `env` configuration is available in `--json` output).

An instance carries an **env** configuration — an arbitrary JSON object. Provide it with `--env`, which accepts either a path to a JSON file or the raw JSON.

### `workforce extensions instances get`

Get a single extension instance by its id.

```sh
workforce extensions instances get --id <instance-id>

# Save the full instance to a file
workforce extensions instances get --id <instance-id> --json > instance.json

# Interactive (prompts for the id)
workforce extensions instances get
```

| Flag        | Alias | Description                                   |
| ----------- | ----- | --------------------------------------------- |
| `--id`      | `-i`  | ID of the extension instance to fetch         |
| `--profile` |       | Profile to use instead of the default profile |

### `workforce extensions instances create`

Create an extension instance. The `cmsHubId` is taken from the hub assigned to the default profile, so make sure the profile has a hub set (see `workforce profiles set-hub`). Provide the properties individually or via `--file`. `extensionId`, `label` and `env` are required; `description` and `extensionReleaseId` are optional. `--file` cannot be combined with the individual flags, and any individual flag left out is prompted for interactively. You are asked to confirm before the instance is created; pass `--force` to skip the prompt.

```sh
# Create from an exported instance file containing every property
workforce extensions instances create --file ./exported-instance.json

# Provide the properties individually
workforce extensions instances create --extension-id <extension-id> --label "My instance" --env ./env.json

# Pin the instance to a specific release and pass env inline
workforce extensions instances create --extension-id <extension-id> --label "My instance" --env '{"key":"value"}' --extension-release-id <release-id>

# Interactive (prompts for the extension id, label, env, and other properties)
workforce extensions instances create
```

| Flag                     | Alias | Description                                                                      |
| ------------------------ | ----- | -------------------------------------------------------------------------------- |
| `--file`                 | `-F`  | Path to an exported instance JSON file (or the raw contents) with every property |
| `--extension-id`         | `-e`  | ID of the extension to create the instance for                                   |
| `--label`                | `-l`  | Label of the instance                                                            |
| `--env`                  | `-v`  | Path to a JSON file (or the raw JSON) containing the env configuration           |
| `--description`          | `-d`  | Description of the instance                                                      |
| `--extension-release-id` | `-r`  | ID of the extension release to pin the instance to                               |
| `--force`                |       | Skip the confirmation prompt                                                     |
| `--profile`              |       | Profile to use instead of the default profile                                    |

### `workforce extensions instances update`

Update an extension instance. Only `--id` is required; provide any subset of the other fields to update them. Omit `--id` to be prompted for it.

When run interactively with only `--id` (and no update fields), you are prompted for the text fields (label and description); leave a field blank to keep its current value. You must change at least one field, so leaving every prompt blank is an error. In non-interactive mode (`--force` or `--json`) there is nothing to prompt, so at least one update field must be supplied up front. Alternatively, pass `--file` with a JSON file (or the raw contents) containing an `id` plus at least one of the updatable properties. `--file` cannot be combined with the other flags. You are asked to confirm before the instance is updated; pass `--force` to skip the prompt.

```sh
# Update the label
workforce extensions instances update --id <instance-id> --label "New label"

# Update the env configuration
workforce extensions instances update --id <instance-id> --env ./env.json

# Pin the instance to a different release
workforce extensions instances update --id <instance-id> --extension-release-id <release-id>

# Update from a JSON file
workforce extensions instances update --file ./instance.json

# Interactive (prompts for the id and new values)
workforce extensions instances update
```

| Flag                     | Alias | Description                                                                |
| ------------------------ | ----- | -------------------------------------------------------------------------- |
| `--id`                   | `-i`  | ID of the extension instance to update                                     |
| `--label`                | `-l`  | New label of the instance                                                  |
| `--description`          | `-d`  | New description of the instance                                            |
| `--env`                  | `-v`  | Path to a JSON file (or the raw JSON) containing the new env configuration |
| `--extension-release-id` | `-r`  | ID of the extension release to pin the instance to                         |
| `--file`                 | `-F`  | Path to a JSON file with the instance data to update (excludes the above)  |
| `--force`                |       | Skip the confirmation prompt                                               |
| `--profile`              |       | Profile to use instead of the default profile                              |

### `workforce extensions instances delete`

Delete an extension instance by its id. You are asked to confirm before the instance is deleted; pass `--force` to skip the prompt. Supports `--json` for machine-readable output of the result.

```sh
# Delete an instance (prompts for confirmation)
workforce extensions instances delete --id <instance-id>

# Delete an instance without the confirmation prompt
workforce extensions instances delete --id <instance-id> --force

# Interactive (prompts for the id)
workforce extensions instances delete
```

| Flag        | Alias | Description                                   |
| ----------- | ----- | --------------------------------------------- |
| `--id`      | `-i`  | ID of the extension instance to delete        |
| `--force`   |       | Skip the confirmation prompt                  |
| `--profile` |       | Profile to use instead of the default profile |

### `workforce extensions instances list`

List every extension instance on the hub assigned to the default profile. The Amplience API returns all instances for a hub as a single list. Supports `--json` for machine-readable output.

```sh
# List extension instances
workforce extensions instances list

# Output as JSON
workforce extensions instances list --json
```

### `workforce extensions instances export`

Export all extension instances on the hub assigned to the default profile. Outputs newline-delimited JSON (one instance per line) by default, or a single JSON array with `--output json`. Redirect the output to save it to a file.

```sh
# Export all instances as newline-delimited JSON
workforce extensions instances export

# Export all instances as a single JSON array
workforce extensions instances export --output json

# Save the export to a file
workforce extensions instances export > export.jsonl

# Save a JSON array export to a file
workforce extensions instances export --output json > export.json
```

| Flag        | Description                                   |
| ----------- | --------------------------------------------- |
| `--output`  | Output format: `ndjson` (default) or `json`   |
| `--profile` | Profile to use instead of the default profile |

#### Secret env var placeholders

Extension instances can have env vars that are marked `writeOnly` in their schema — typically API keys, tokens, and other secrets. The Amplience API never returns the values of these fields, so the export command replaces any missing `writeOnly` field with a placeholder of the form:

```
{{WORKFORCE_CLI:EXTENSIONS:<extension label>:<release label>:<instance label>:<field name>}}
```

The placeholder is scoped by the extension, release and instance labels the field came from (not just the field name), so two different instances that both have, say, a `CLIENT_SECRET` field never produce the same placeholder — each can be found and replaced with its own real secret without ambiguity. Since labels are free-form text, any `:` they contain is escaped as `\:` so it can never be mistaken for the delimiter between segments.

For example, an instance labelled "Production" of release `v1.0.0` of the "Amplience Dynamic Content" extension, with `CLIENT_SECRET` and `CLIENT_ID` env vars where `CLIENT_SECRET` is write-only, would export as:

```json
{
  "env": {
    "CLIENT_ID": "my-client-id",
    "CLIENT_SECRET": "{{WORKFORCE_CLI:EXTENSIONS:Amplience Dynamic Content:v1.0.0:Production:CLIENT_SECRET}}"
  }
}
```

Before importing the export into another hub (or restoring it to the same hub), placeholders must be replaced with the real secret values. You can do this in several ways:

- **Automatically with `--secrets-file`** (or `--substitutions-file` for any other value) — every import command accepts these, applied before importing (see [Automating replacements before importing](#automating-replacements-before-importing) below).
- **Manually** — find and replace all `{{WORKFORCE_CLI:EXTENSIONS:...}}` occurrences in the exported file before importing.
- **Programmatically** — the format is designed to be easy to target with standard tools:

  ```sh
  # Replace a specific instance's field using sed
  sed 's/{{WORKFORCE_CLI:EXTENSIONS:Amplience Dynamic Content:v1.0.0:Production:CLIENT_SECRET}}/my-real-secret/g' export.jsonl > import-ready.jsonl

  # Find all placeholders with grep
  grep -o '{{WORKFORCE_CLI:EXTENSIONS:[^}]*}}' export.jsonl | sort -u
  ```

- **With `jq`** — extract and inspect placeholders across all instances:
  ```sh
  jq -r '.env | to_entries[] | select(.value | startswith("{{WORKFORCE_CLI:EXTENSIONS:")) | "\(.key): \(.value)"' export.jsonl
  ```

Fields that already have a value (non-`writeOnly`, or `writeOnly` fields that were set and returned by the API) are exported as-is and do not require replacement.

#### Automating replacements before importing

Every import command accepts `--secrets-file` and `--substitutions-file`, two independent find/replace passes applied to the `--file` contents (and, with `--with-dependencies`, every file under `--dependencies-dir`) before parsing. Substitutions run first, then secrets are applied to the substituted result.

**`--secrets-file <path>`** maps the `{{WORKFORCE_CLI:...}}` placeholders written by the exporter to their real secret values:

```json
{
  "secrets": [
    {
      "from": "{{WORKFORCE_CLI:EXTENSIONS:Amplience Dynamic Content:v1.0.0:Production:CLIENT_SECRET}}",
      "to": "my-real-secret"
    },
    {"from": "{{WORKFORCE_CLI:WEBHOOKS:My Webhook:SECRET}}", "to": "my-webhook-secret"}
  ]
}
```

**`--substitutions-file <path>`** is the same shape, but for any other string that needs to change between hubs (a hostname, an environment id, and so on) rather than just the exporter's secret placeholders:

```json
{
  "substitutions": [{"from": "https://staging.example.com", "to": "https://production.example.com"}]
}
```

Both `--secrets-file` and `--substitutions-file` perform a **literal, character-for-character find/replace on the raw `--file` (and `--dependencies-dir`) text**, before that text is parsed as JSON — the same as a plain text find/replace, with no understanding of JSON structure. It is your responsibility to make sure every `from`/`to` pair is correct: a `from` that also happens to match inside a key name or an unrelated value will be replaced too, and a `to` that is not valid JSON-escaped text (an unescaped `"` or `\`, a literal newline, and so on) will produce output that fails to parse as JSON, breaking the import. Always write `from`/`to` in the **same JSON-escaped form they take inside the imported file**, not the "logical" value after JSON decoding — for example, replacing a value containing a literal backslash such as `C:\path` means matching its escaped form `C:\\path` as it appears in the file. Since the substitutions/secrets file is itself JSON, each backslash you want to end up in `from`/`to` must be written twice there: once to survive the substitutions file's own JSON decoding, and once because the target file's JSON encoding represents a literal `\` as `\\`:

```json
{
  "substitutions": [{"from": "C:\\\\path\\\\old", "to": "C:\\\\path\\\\new"}]
}
```

When in doubt, generate `from`/`to` with `JSON.stringify()` (or an equivalent) rather than typing escapes by hand, and use `--dry-run` with `--substitutions-output` (see below) to inspect the substituted result and confirm it still parses before importing for real.

Both files run whether or not `--dry-run` is set, so a dry run still reports accurately on the data that would actually be imported. Anything left unreplaced afterwards is printed as a warning (naming the placeholder or value, never a secret) and imported as-is; a mapping that never matched anything is likewise warned about as unused. Either file is optional, so omitting it (or a mapping within it) is not an error — the warnings just give you a chance to catch a forgotten value before importing. When importing `--with-dependencies`, you are additionally asked to confirm before continuing if anything was left unresolved or unused (skipped automatically under `--dry-run`, and skippable with `--force`).

Pass **`--substitutions-output <dir>`** (requires `--dry-run`) to write the substituted-but-not-secret-replaced contents to a directory instead of importing them, so you can inspect exactly what the substitution step produced without ever writing a real secret value to disk.

### `workforce extensions instances import`

Import extension instances into the hub assigned to the default profile from a file produced by `workforce extensions instances export`. The file may be either a JSON array of instances (`--output json`) or newline-delimited JSON (`.jsonl`, the default export format).

**Matching** — an instance is matched against the hub's existing instances by its **extension id together with its label** (a label is only unique within an extension). When a match is found the instance is updated; otherwise a new instance is created **using the extension id and extension release id exactly as they appear in the import file**. (Use `--with-dependencies` to also bring the extension and release across and remap those ids — see below.)

**Ambiguous instances are skipped** — an instance is **skipped** when its (extension id + label) appears more than once **in the import file**, or matches more than one **existing** instance on the hub; in either case there is no single instance to act on. Instances are processed in ascending release `createdDate` order (oldest first).

Without `--with-dependencies` (the default), only the instances themselves are created or updated — their extension and release are **not** touched, and the extension id / release id from the import file are used as-is.

With `--with-dependencies` you must also pass `--dependencies-dir <dir>` (the folder produced by `workforce extensions instances export --with-dependencies`). The command reads the referenced extensions and releases from that directory, creates or updates them on the target hub first, then rewrites each instance's extension and release ids to the target hub's ids before importing the instances:

- An extension that does not exist is created; an existing one (matched by label) is updated. Extensions owned by another hub (organization-level or shared) are used as-is.
- A release that does not exist is created; an existing one is updated. Releases with no source files in the export cannot be created and are skipped.
- Only the extensions and releases actually referenced by the imported instances are imported (the directory is pruned to what is used).

```sh
# Import instances from an NDJSON export (extensions and releases must already exist in the target hub)
workforce extensions instances import --file ./export.jsonl

# Import instances from a JSON array export
workforce extensions instances import --file ./export.json

# Preview the changes without making them
workforce extensions instances import --file ./export.jsonl --dry-run

# Create or update the instances' extensions and releases too, from a dependencies folder
workforce extensions instances import --file ./export.jsonl --with-dependencies --dependencies-dir ./deps

# Skip the confirmation prompt (for CI / scripts)
workforce extensions instances import --file ./export.jsonl --with-dependencies --dependencies-dir ./deps --force

# Append a detailed action log to a file
workforce extensions instances import --file ./export.jsonl --log-file ./import.log

# Redirect stderr separately (useful for separating progress from errors)
workforce extensions instances import --file ./export.jsonl 2> import.log

# Machine-readable JSON summary
workforce extensions instances import --file ./export.jsonl --force --json
```

| Flag                     | Description                                                                                                    |
| ------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `--file`                 | Path to a `.json`/`.jsonl` file, or the raw file contents, to import                                           |
| `--with-dependencies`    | Also create or update each instance's extension and release, from `--dependencies-dir`                         |
| `--dependencies-dir`     | Directory to read the instances' extension and release dependencies from (required with `--with-dependencies`) |
| `--dry-run`              | Preview the changes without applying them                                                                      |
| `--backup`               | Back up overwritten entities before importing (default: enabled)                                               |
| `--backup-dir`           | Directory to write the backup to, instead of the default location                                              |
| `--force`                | Skip the confirmation prompt                                                                                   |
| `--log-file`             | Append the action log to this file, in addition to writing it to stderr                                        |
| `--secrets-file`         | Path to a JSON file mapping placeholder tokens to real secret values                                           |
| `--substitutions-file`   | Path to a JSON file mapping arbitrary strings to their replacement values                                      |
| `--substitutions-output` | Write the substituted (not secret-replaced) import contents to this directory (requires `--dry-run`)           |

> **Before importing:** ensure any `{{WORKFORCE_CLI:EXTENSIONS:...}}` placeholders in the export file have been replaced with real secret values. See [Secret env var placeholders](#secret-env-var-placeholders) above.

---

### `workforce custom-templates`

Manage custom templates (content generation brief templates) on the hub assigned to the default profile.

### `workforce custom-templates list`

List custom templates on the hub assigned to the default profile. The list is not paginated (the API returns every template, up to a limit of 150 per hub). Each row's `Scope` column shows whether the template is specific to the hub or globally installed.

```sh
# List custom templates
workforce custom-templates list

# Machine-readable output
workforce custom-templates list --json
```

### `workforce custom-templates get`

Get a single custom template by its id. Omit `--id` to be prompted for it.

```sh
workforce custom-templates get --id <template-id>

# Save the full template (including its configuration) to a file
workforce custom-templates get --id <template-id> --json > template.json
```

| Flag   | Alias | Description                        |
| ------ | ----- | ---------------------------------- |
| `--id` | `-i`  | ID of the custom template to fetch |

### `workforce custom-templates create`

Create a custom template on the hub assigned to the default profile. The `cmsHubId` is taken from the hub assigned to the default profile, so make sure the profile has a hub set (see `workforce profiles set-hub`).

There are two ways to provide the template:

- Pass `--file` with a template JSON file (the shape produced by `custom-templates get --json` or `custom-templates export`). The instructions and input fields are read from the nested `configuration`, and the default model from `defaultModel.id`.
- Pass the properties individually with `--label`, `--description`, `--category`, `--instructions` and `--default-model-id` (and optionally `--image-url`). Templates created this way have no input fields — use `--file` to supply them.

`--file` cannot be combined with the individual flags. When using the individual flags, omit any of them to be prompted interactively. Before creating the template you are asked to confirm; pass `--force` to skip the confirmation prompt. Supports `--json` for machine-readable output.

```sh
# Create from a template file (e.g. produced by "get --json" or "export")
workforce custom-templates create --file ./template.json

# Provide the properties individually
workforce custom-templates create --label "My Template" --description "A template" --category "General Purpose" --instructions "Write copy" --default-model-id <model-id>

# Interactive (prompts for the required properties)
workforce custom-templates create
```

| Flag                 | Alias | Description                                                               |
| -------------------- | ----- | ------------------------------------------------------------------------- |
| `--file`             | `-F`  | Path to a custom template JSON file, or the raw contents (excludes below) |
| `--label`            | `-l`  | Label of the template                                                     |
| `--description`      | `-d`  | Description of the template                                               |
| `--category`         | `-c`  | Category of the template                                                  |
| `--instructions`     | `-n`  | Instructions for the template                                             |
| `--default-model-id` | `-m`  | ID of the default model to use                                            |
| `--image-url`        |       | Image URL of the template                                                 |
| `--force`            |       | Skip the confirmation prompt                                              |

### `workforce custom-templates update`

Update a custom template on the hub assigned to the default profile. Omit flags to be prompted interactively: when `--id` is omitted you are prompted for it, and when no updatable flags are provided you are prompted for each scalar field (leave a prompt blank to leave that property unchanged).

Alternatively, pass `--file` with a template JSON file containing an `id` plus at least one updatable property to update from a single exported template (input fields are taken from its `configuration`). `--file` cannot be combined with the other flags. Before updating the template you are asked to confirm; pass `--force` to skip the confirmation prompt.

```sh
# Update the label of a template
workforce custom-templates update --id <template-id> --label "New label"

# Update several properties at once
workforce custom-templates update --id <template-id> --category "General Purpose" --instructions "New instructions"

# Update a template interactively (prompts for the new values)
workforce custom-templates update --id <template-id>

# Update a template from a file (including its input fields)
workforce custom-templates update --file ./template.json
```

| Flag                 | Alias | Description                                                               |
| -------------------- | ----- | ------------------------------------------------------------------------- |
| `--id`               | `-i`  | ID of the custom template to update                                       |
| `--label`            | `-l`  | New label of the template                                                 |
| `--description`      | `-d`  | New description of the template                                           |
| `--category`         | `-c`  | New category of the template                                              |
| `--instructions`     | `-n`  | New instructions for the template                                         |
| `--default-model-id` | `-m`  | New default model id of the template                                      |
| `--image-url`        |       | New image URL of the template                                             |
| `--file`             | `-F`  | Path to a template JSON file with the data to update (excludes the above) |
| `--force`            |       | Skip the confirmation prompt                                              |

### `workforce custom-templates delete`

Delete a custom template on the hub assigned to the default profile. Omit `--id` to be prompted for it. Before deleting the template you are asked to confirm; pass `--force` to skip the confirmation prompt.

```sh
# Delete a template
workforce custom-templates delete --id <template-id>

# Delete a template without the confirmation prompt
workforce custom-templates delete --id <template-id> --force

# Interactive (prompts for the id)
workforce custom-templates delete
```

| Flag      | Alias | Description                         |
| --------- | ----- | ----------------------------------- |
| `--id`    | `-i`  | ID of the custom template to delete |
| `--force` |       | Skip the confirmation prompt        |

### `workforce custom-templates export`

Export all **hub-specific** custom templates on the hub assigned to the default profile. Globally installed templates (available to every hub) are excluded. Outputs newline-delimited JSON (one template per line) by default, or a single JSON array with `--output json`. Redirect the output to save it to a file.

```sh
# Export all hub-specific templates as newline-delimited JSON
workforce custom-templates export

# Export as a single JSON array
workforce custom-templates export --output json

# Save the export to a file
workforce custom-templates export > export.jsonl

# Save a JSON array export to a file
workforce custom-templates export --output json > export.json
```

| Flag        | Description                                   |
| ----------- | --------------------------------------------- |
| `--output`  | Output format: `ndjson` (default) or `json`   |
| `--profile` | Profile to use instead of the default profile |

#### Exporting custom template dependencies

Custom templates can reference AI models. To move templates between hubs you also need the AI models they depend on. Pass `--with-dependencies` to export the AI models alongside the templates.

The templates themselves are still written to stdout (honouring `--output`). The dependencies are written to the directory given by `--dependencies-outdir` (required when `--with-dependencies` is set), one file per entity type:

```
<dependencies-outdir>/
  ai-models.jsonl                # AI models referenced by the exported templates
```

Only the entity types actually referenced by the exported templates produce a file. Each referenced entity is written once, even when several templates use it. The output directory must be empty or not yet exist.

AI models are exported as their per-hub configuration (`{id, label, enabled}`), since models cannot be created or removed on a hub — only enabled or disabled.

```sh
# Export templates to a file and their AI models to ./deps
workforce custom-templates export --with-dependencies --dependencies-outdir ./deps > export.jsonl

# Same, as JSON arrays
workforce custom-templates export --with-dependencies --dependencies-outdir ./deps --output json > export.json
```

| Flag                    | Description                                                                       |
| ----------------------- | --------------------------------------------------------------------------------- |
| `--output`              | Output format: `ndjson` (default) or `json`                                       |
| `--with-dependencies`   | Also export the AI models each template depends on, into `--dependencies-outdir`  |
| `--dependencies-outdir` | Directory to write template dependencies to (required with `--with-dependencies`) |
| `--profile`             | Profile to use instead of the default profile                                     |

### `workforce custom-templates import`

Import custom templates into the hub assigned to the default profile from a file produced by `workforce custom-templates export`. The file may be either a JSON array of templates (`--output json`) or newline-delimited JSON (`.jsonl`, the default export format).

Templates are matched by **label** rather than by id, because template ids are not stable across hubs. For each template in the file, an existing hub-specific template with the same label is **updated in place**; otherwise a new template is **created**.

Because templates are matched by `label`, a label must be unambiguous to be imported. A template is **skipped** (never created or updated) when its `label` appears more than once **in the import file** or more than once **among the hub's existing hub-specific templates** — in either case there is no single template to match against.

`--file` accepts either a path to a `.json`/`.jsonl` file or the raw file contents themselves. The value is treated as a path when it resolves to a file on disk; otherwise it is parsed directly as the file contents. Progress is reported per template, followed by a summary of how many templates were created, updated, skipped and failed.

Pass `--with-dependencies` together with `--dependencies-dir <dir>` to also import the AI models each template depends on — the folder produced by `workforce custom-templates export --with-dependencies`. AI models are matched by id and their enabled/disabled state is applied.

Pass `--dry-run` to preview the changes without applying them. Before importing you are asked to confirm; pass `--force` to skip this confirmation. Supports `--json` for machine-readable output of the import summary.

Omit `--file` to be prompted for the path.

```sh
# Import templates from an NDJSON export
workforce custom-templates import --file ./export.jsonl --log-file ./import.log

# Import templates with their AI models
workforce custom-templates import --file ./export.jsonl --with-dependencies --dependencies-dir ./deps --log-file ./import.log

# Preview the changes without applying them
workforce custom-templates import --file ./export.jsonl --dry-run --log-file ./import.log

# Import without the confirmation prompt (for CI / scripts)
workforce custom-templates import --file ./export.jsonl --force --log-file ./import.log

# Interactive (prompts for the file path or contents)
workforce custom-templates import --log-file ./import.log
```

| Flag                     | Alias | Description                                                                                          |
| ------------------------ | ----- | ---------------------------------------------------------------------------------------------------- |
| `--file`                 | `-F`  | Path to a `.json`/`.jsonl` file, or the raw file contents, to import                                 |
| `--with-dependencies`    |       | Apply the AI model configurations referenced by the templates on the target hub                      |
| `--dependencies-dir`     |       | Directory to read template dependencies from (required with `--with-dependencies`)                   |
| `--dry-run`              |       | Preview the changes without applying them                                                            |
| `--backup`               |       | Back up overwritten entities before importing (default: enabled)                                     |
| `--backup-dir`           |       | Directory to write the backup to, instead of the default location                                    |
| `--log-file`             |       | Append the action log to this file, in addition to writing it to stderr                              |
| `--secrets-file`         |       | Path to a JSON file mapping placeholder tokens to real secret values                                 |
| `--substitutions-file`   |       | Path to a JSON file mapping arbitrary strings to their replacement values                            |
| `--substitutions-output` |       | Write the substituted (not secret-replaced) import contents to this directory (requires `--dry-run`) |
| `--force`                | `-f`  | Skip the confirmation prompt                                                                         |
| `--profile`              |       | Profile to use instead of the default profile                                                        |

---

### `workforce tones`

Manage tones of voice on the hub assigned to the default profile.

These commands output a human-readable table by default and support `--json` for machine-readable output. The `create` and `update` commands return every top-level property of the tone (`id`, `label` and `description`). Because the `export` output uses the same shape `create`/`update` accept via `--file`, output from one command can be saved to a file (or piped) and fed back into another.

The `create`, `update` and `delete` commands always ask you to confirm before making a change; pass `--force` to skip the confirmation and run non-interactively.

### `workforce tones list`

List tones of voice on the hub assigned to the default profile. When run interactively without pagination flags, you can page forward and backward through the results. Pass pagination flags or `--json` for non-interactive output.

```sh
# List tones
workforce tones list

# Fetch the first 10 tones
workforce tones list --first 10

# Page forward using a cursor
workforce tones list --first 10 --after Y3Vyc29yOjEw

# Page backward using a cursor
workforce tones list --last 10 --before Y3Vyc29yOjEw
```

| Flag       | Description                             |
| ---------- | --------------------------------------- |
| `--first`  | Number of tones to fetch from the start |
| `--last`   | Number of tones to fetch from the end   |
| `--after`  | Fetch tones after this cursor           |
| `--before` | Fetch tones before this cursor          |

### `workforce tones create`

Create a tone of voice on the hub assigned to the default profile. The hub is taken from the default profile, so make sure the profile has a hub set (see `workforce profiles set-hub`).

There are two ways to provide the tone:

- Pass `--file` with a path to an exported tone JSON file (or the raw contents) that contains the `label` and `description` properties.
- Pass `--label` and `--description` individually.

`--file` cannot be combined with `--label` or `--description`. When using the individual flags, omit any of them to be prompted interactively. You are asked to confirm before the tone is created; pass `--force` to skip the prompt.

```sh
# Create from an exported tone file containing every property
workforce tones create --file ./exported-tone.json

# Provide the properties individually
workforce tones create --label "The Label" --description "The description"

# Interactive (prompts for label and description)
workforce tones create
```

| Flag            | Alias | Description                                                                  |
| --------------- | ----- | ---------------------------------------------------------------------------- |
| `--file`        | `-F`  | Path to an exported tone JSON file (or the raw contents) with every property |
| `--label`       | `-l`  | Label of the tone of voice                                                   |
| `--description` | `-d`  | Description of the tone of voice                                             |
| `--force`       |       | Skip the confirmation prompt                                                 |

### `workforce tones update`

Update a tone of voice on the hub assigned to the default profile. All of `--id`, `--label` and `--description` are required, because the API rejects a partial update. Omit any of them to be prompted interactively.

Alternatively, pass `--file` with the path to a JSON file (or the raw contents) containing `id`, `label` and `description` properties. `--file` cannot be combined with the other flags. You are asked to confirm before the tone is updated; pass `--force` to skip the prompt.

```sh
# Update a tone (both label and description are required)
workforce tones update --id <tone-id> --label "New label" --description "New description"

# Interactive (prompts for the id, label, and description)
workforce tones update --id <tone-id>

# Update a tone from a JSON file
workforce tones update --file ./tone.json
```

| Flag            | Alias | Description                                                           |
| --------------- | ----- | --------------------------------------------------------------------- |
| `--id`          | `-i`  | ID of the tone of voice to update (required)                          |
| `--label`       | `-l`  | New label of the tone of voice (required)                             |
| `--description` | `-d`  | New description of the tone of voice (required)                       |
| `--file`        | `-F`  | Path to a JSON file with the tone data to update (excludes the above) |
| `--force`       |       | Skip the confirmation prompt                                          |

### `workforce tones delete`

Delete a tone of voice by its id. You are asked to confirm before the tone is deleted; pass `--force` to skip the prompt. Supports `--json` for machine-readable output of the result.

```sh
# Delete a tone (prompts for confirmation)
workforce tones delete --id <tone-id>

# Delete a tone without the confirmation prompt
workforce tones delete --id <tone-id> --force
```

| Flag      | Alias | Description                       |
| --------- | ----- | --------------------------------- |
| `--id`    | `-i`  | ID of the tone of voice to delete |
| `--force` |       | Skip the confirmation prompt      |

### `workforce tones export`

Export all tones of voice on the hub assigned to the default profile. Outputs newline-delimited JSON (one tone per line) by default, or a single JSON array with `--output json`. Redirect the output to save it to a file.

```sh
# Export all tones as newline-delimited JSON
workforce tones export

# Export all tones as a single JSON array
workforce tones export --output json

# Save the export to a file
workforce tones export > export.jsonl

# Save a JSON array export to a file
workforce tones export --output json > export.json
```

| Flag        | Description                                   |
| ----------- | --------------------------------------------- |
| `--output`  | Output format: `ndjson` (default) or `json`   |
| `--profile` | Profile to use instead of the default profile |

### `workforce tones import`

Import tones of voice into the hub assigned to the default profile from a file produced by `workforce tones export`. The file may be either a JSON array of tones (`--output json`) or newline-delimited JSON (`.jsonl`, the default export format). Each tone must be a JSON object containing `label` and `description` string properties. Any `id` property is ignored — tones are matched by `label` because ids are not stable across hubs.

`--file` accepts either a path to a `.json`/`.jsonl` file or the raw file contents themselves. The value is treated as a path when it resolves to a file on disk; otherwise it is parsed directly as the file contents. This lets you pipe or paste an export inline without writing it to a file first.

The command loops through each tone and either creates a new tone or, when a tone with the same `label` already exists on the hub, updates it in place.

Because tones are matched by `label`, a label must be unambiguous to be imported. A tone is **skipped** (never created or updated) when its `label` appears more than once **in the import file** or more than once **among the hub's existing tones** — in either case there is no single tone to match against.

Progress is reported per tone, followed by a summary of how many tones were created, updated, skipped and failed. Pass `--dry-run` to preview the outcome without making any changes. Before importing, you are asked to confirm; pass `--force` to skip this confirmation. Supports `--json` for machine-readable output of the import summary.

Omit `--file` to be prompted for the path.

```sh
# Import tones from an NDJSON export (existing tones are updated in place)
workforce tones import --file ./export.jsonl --log-file ./import.log

# Import tones from a JSON array export
workforce tones import --file ./export.json --log-file ./import.log

# Import tones by piping the file contents instead of passing a path
cat ./export.jsonl | workforce tones import --file - --log-file ./import.log

# Preview the import without making any changes
workforce tones import --file ./export.jsonl --dry-run --log-file ./import.log

# Import tones without the confirmation prompt
workforce tones import --file ./export.jsonl --force --log-file ./import.log

# Interactive (prompts for the file path or contents)
workforce tones import --log-file ./import.log
```

| Flag                     | Alias | Description                                                                                          |
| ------------------------ | ----- | ---------------------------------------------------------------------------------------------------- |
| `--file`                 | `-F`  | Path to a `.json`/`.jsonl` file, or the raw file contents                                            |
| `--dry-run`              |       | Preview the changes without applying them                                                            |
| `--backup`               |       | Back up overwritten entities before importing (default: enabled)                                     |
| `--backup-dir`           |       | Directory to write the backup to, instead of the default location                                    |
| `--force`                | `-f`  | Skip the confirmation prompt                                                                         |
| `--log-file`             |       | Append the action log to this file, in addition to writing it to stderr                              |
| `--secrets-file`         |       | Path to a JSON file mapping placeholder tokens to real secret values                                 |
| `--substitutions-file`   |       | Path to a JSON file mapping arbitrary strings to their replacement values                            |
| `--substitutions-output` |       | Write the substituted (not secret-replaced) import contents to this directory (requires `--dry-run`) |
| `--profile`              |       | Profile to use instead of the default profile                                                        |

---

### `workforce brands`

Manage brands (content generation brand voices) on the hub assigned to the default profile.

### `workforce brands list`

List brands on the hub assigned to the default profile. The list is not paginated (the API returns every brand).

```sh
# List brands
workforce brands list

# Machine-readable output
workforce brands list --json
```

### `workforce brands create`

Create a brand on the hub assigned to the default profile. The `cmsHubId` is taken from the hub assigned to the default profile, so make sure the profile has a hub set (see `workforce profiles set-hub`).

There are two ways to provide the brand:

- Pass `--file` with a brand JSON file (the shape produced by `brands list --json` or `brands export`).
- Pass `--label` and `--locale`, plus optionally `--brand-name` and `--tone` (the id of an existing tone of voice). Brands created this way have no brand values, rule exclusions or rule substitutions — use `--file` to supply them.

`--file` cannot be combined with the individual flags. When using the individual flags, omit `--label` or `--locale` to be prompted interactively. Before creating the brand you are asked to confirm; pass `--force` to skip the confirmation prompt. Supports `--json` for machine-readable output.

```sh
# Create from a brand file (e.g. produced by "list --json" or "export")
workforce brands create --file ./brand.json

# Provide the properties individually
workforce brands create --label "Acme Voice" --locale en_GB --brand-name "Acme"

# Interactive (prompts for label and locale)
workforce brands create
```

| Flag           | Alias | Description                                                                                             |
| -------------- | ----- | ------------------------------------------------------------------------------------------------------- |
| `--file`       | `-F`  | Path to a brand JSON file (as produced by "brands list --json" or "brands export"), or the raw contents |
| `--label`      | `-l`  | The label of the brand                                                                                  |
| `--locale`     | `-o`  | The locale of the brand (`en_US`, `en_GB`, `fr_FR`, `de_DE`, `es_ES`, `it_IT`, `pt_PT`)                 |
| `--brand-name` |       | The brand name of the brand                                                                             |
| `--tone`       | `-t`  | The id of the tone of voice to assign                                                                   |
| `--force`      |       | Skip the confirmation prompt                                                                            |

### `workforce brands update`

Update a brand on the hub assigned to the default profile. Since the API requires every field on update, the brand is first fetched (matched by `--id`) and any provided overrides are merged onto it before saving.

Omit flags to be prompted interactively: when `--id` is omitted you are prompted for it, and when none of the scalar flags are provided you are prompted for each of them (leave a prompt blank to leave that property unchanged). Brand values, rule exclusions and rule substitutions can only be changed via `--file`.

Alternatively, pass `--file` with a brand JSON file containing an `id` plus at least one updatable property. `--file` cannot be combined with the other flags. Before updating the brand you are asked to confirm; pass `--force` to skip the confirmation prompt.

```sh
# Update the label of a brand
workforce brands update --id <brand-id> --label "New label"

# Update the locale of a brand
workforce brands update --id <brand-id> --locale en_US

# Update a brand from a file (including its brand values, rule exclusions and substitutions)
workforce brands update --file ./brand.json

# Interactive (prompts for the new values)
workforce brands update --id <brand-id>
```

| Flag           | Alias | Description                                                                                  |
| -------------- | ----- | -------------------------------------------------------------------------------------------- |
| `--id`         | `-i`  | The id of the brand to update                                                                |
| `--label`      | `-l`  | The new label of the brand                                                                   |
| `--locale`     | `-o`  | The new locale of the brand (`en_US`, `en_GB`, `fr_FR`, `de_DE`, `es_ES`, `it_IT`, `pt_PT`)  |
| `--brand-name` |       | The new brand name of the brand                                                              |
| `--tone`       | `-t`  | The new tone of voice id to assign                                                           |
| `--file`       | `-F`  | Path to a brand JSON file (or the raw contents) with the data to update (excludes the above) |
| `--force`      |       | Skip the confirmation prompt                                                                 |

### `workforce brands delete`

Delete a brand on the hub assigned to the default profile. Omit `--id` to be prompted for it. Before deleting the brand you are asked to confirm; pass `--force` to skip the confirmation prompt.

```sh
# Delete a brand
workforce brands delete --id <brand-id>

# Delete a brand without the confirmation prompt
workforce brands delete --id <brand-id> --force

# Interactive (prompts for the id)
workforce brands delete
```

| Flag      | Alias | Description                   |
| --------- | ----- | ----------------------------- |
| `--id`    | `-i`  | The id of the brand to delete |
| `--force` |       | Skip the confirmation prompt  |

### `workforce brands export`

Export all brands on the hub assigned to the default profile. Outputs newline-delimited JSON (one brand per line) by default, or a single JSON array with `--output json`. Redirect the output to save it to a file.

```sh
# Export all brands as newline-delimited JSON
workforce brands export

# Export as a single JSON array
workforce brands export --output json

# Save the export to a file
workforce brands export > export.jsonl

# Save a JSON array export to a file
workforce brands export --output json > export.json
```

| Flag        | Description                                   |
| ----------- | --------------------------------------------- |
| `--output`  | Output format: `ndjson` (default) or `json`   |
| `--profile` | Profile to use instead of the default profile |

#### Exporting brand dependencies

Brands reference tones of voice by id. To move brands between hubs you also need the tones they depend on. Pass `--with-dependencies` to export the tones alongside the brands.

The brands themselves are still written to stdout (honouring `--output`). The dependencies are written to the directory given by `--dependencies-outdir` (required when `--with-dependencies` is set), one file per entity type:

```
<dependencies-outdir>/
  tones.jsonl                    # Tones of voice referenced by the exported brands
```

Only the entity types actually referenced by the exported brands produce a file. Each referenced entity is written once, even when several brands use it. The output directory must be empty or not yet exist.

```sh
# Export brands to a file and their tones to ./deps
workforce brands export --with-dependencies --dependencies-outdir ./deps > export.jsonl

# Same, as JSON arrays
workforce brands export --with-dependencies --dependencies-outdir ./deps --output json > export.json
```

| Flag                    | Description                                                                    |
| ----------------------- | ------------------------------------------------------------------------------ |
| `--output`              | Output format: `ndjson` (default) or `json`                                    |
| `--with-dependencies`   | Also export the tones each brand depends on, into `--dependencies-outdir`      |
| `--dependencies-outdir` | Directory to write brand dependencies to (required with `--with-dependencies`) |
| `--profile`             | Profile to use instead of the default profile                                  |

### `workforce brands import`

Import brands into the hub assigned to the default profile from a file produced by `workforce brands export`. The file may be either a JSON array of brands (`--output json`) or newline-delimited JSON (`.jsonl`, the default export format).

Brands are matched by **label** rather than by id, because brand ids are not stable across hubs. For each brand in the file, an existing brand with the same label is **updated in place**; otherwise a new brand is **created**.

Because brands are matched by `label`, a label must be unambiguous to be imported. A brand is **skipped** (never created or updated) when its `label` appears more than once **in the import file** or more than once **among the hub's existing brands** — in either case there is no single brand to match against.

`--file` accepts either a path to a `.json`/`.jsonl` file or the raw file contents themselves. Progress is reported per brand, followed by a summary of how many brands were created, updated, skipped and failed.

Pass `--with-dependencies` together with `--dependencies-dir <dir>` to also import the tones each brand depends on — the folder produced by `workforce brands export --with-dependencies`. Tones are matched by label and created if missing or updated if they already exist.

Pass `--dry-run` to preview the changes without applying them. Before importing you are asked to confirm; pass `--force` to skip this confirmation. Supports `--json` for machine-readable output of the import summary.

Omit `--file` to be prompted for the path.

```sh
# Import brands from an NDJSON export
workforce brands import --file ./export.jsonl --log-file ./import.log

# Import brands from a JSON array export
workforce brands import --file ./export.json --log-file ./import.log

# Import brands with their tones of voice
workforce brands import --file ./export.jsonl --with-dependencies --dependencies-dir ./deps --log-file ./import.log

# Preview the changes without applying them
workforce brands import --file ./export.jsonl --dry-run --log-file ./import.log

# Import without the confirmation prompt (for CI / scripts)
workforce brands import --file ./export.jsonl --force --log-file ./import.log

# Interactive (prompts for the file path or contents)
workforce brands import --log-file ./import.log
```

| Flag                     | Alias | Description                                                                                          |
| ------------------------ | ----- | ---------------------------------------------------------------------------------------------------- |
| `--file`                 | `-F`  | Path to a `.json`/`.jsonl` file, or the raw file contents, to import                                 |
| `--with-dependencies`    |       | Create or update the tones of voice referenced by the brands on the target hub                       |
| `--dependencies-dir`     |       | Directory to read brand dependencies from (required with `--with-dependencies`)                      |
| `--dry-run`              |       | Preview the changes without applying them                                                            |
| `--backup`               |       | Back up overwritten entities before importing (default: enabled)                                     |
| `--backup-dir`           |       | Directory to write the backup to, instead of the default location                                    |
| `--log-file`             |       | Append the action log to this file, in addition to writing it to stderr                              |
| `--secrets-file`         |       | Path to a JSON file mapping placeholder tokens to real secret values                                 |
| `--substitutions-file`   |       | Path to a JSON file mapping arbitrary strings to their replacement values                            |
| `--substitutions-output` |       | Write the substituted (not secret-replaced) import contents to this directory (requires `--dry-run`) |
| `--force`                | `-f`  | Skip the confirmation prompt                                                                         |
| `--profile`              |       | Profile to use instead of the default profile                                                        |

---

### `workforce ai-models`

Manage AI models available to content generation on the hub assigned to the default profile.

AI models are **global** — they use the same id on every hub and cannot be created or removed. Each hub can only **enable** or **disable** a model, so these commands manage each model's configuration (its enabled state) rather than the model itself.

### `workforce ai-models list`

List the AI models available to the hub assigned to the default profile, along with whether each is enabled. The list is not paginated. Pass `--json` for machine-readable output.

```sh
# List AI models
workforce ai-models list

# Output as JSON
workforce ai-models list --json
```

### `workforce ai-models enable`

Enable an AI model on the hub assigned to the default profile. Prompts for confirmation unless `--force` is passed. When the `--id` flag is omitted you are prompted for it interactively.

```sh
# Enable a model
workforce ai-models enable --id <model-id>

# Skip the confirmation prompt
workforce ai-models enable --id <model-id> --force
```

| Flag      | Description                      |
| --------- | -------------------------------- |
| `--id`    | The id of the AI model to enable |
| `--force` | Skip the confirmation prompt     |

### `workforce ai-models disable`

Disable an AI model on the hub assigned to the default profile. Prompts for confirmation unless `--force` is passed. When the `--id` flag is omitted you are prompted for it interactively.

```sh
# Disable a model
workforce ai-models disable --id <model-id>

# Skip the confirmation prompt
workforce ai-models disable --id <model-id> --force
```

| Flag      | Description                       |
| --------- | --------------------------------- |
| `--id`    | The id of the AI model to disable |
| `--force` | Skip the confirmation prompt      |

### `workforce ai-models export`

Export the configuration (`id`, `label` and `enabled`) of every AI model on the hub assigned to the default profile. Outputs newline-delimited JSON (one model per line) by default, or a single JSON array with `--output json`. Redirect the output to save it to a file.

```sh
# Export all model configurations as newline-delimited JSON
workforce ai-models export

# Export as a single JSON array
workforce ai-models export --output json

# Save the export to a file
workforce ai-models export > models.jsonl
```

| Flag       | Description                                 |
| ---------- | ------------------------------------------- |
| `--output` | Output format: `ndjson` (default) or `json` |

### `workforce ai-models import`

Import AI model configurations into the hub assigned to the default profile. Only the enabled state of each model is applied — models are never created or removed. Models are matched by `id` (stable across hubs); a configuration whose `id` is not present on the hub is skipped (with a reason). Prompts for confirmation unless `--force` is passed.

The input may be a `.json` array or newline-delimited `.jsonl` file (each entry needs a string `id` and a boolean `enabled`), passed with `--file`, or piped via `--file -`.

```sh
# Import from a file
workforce ai-models import --file ./models.jsonl

# Preview the changes without applying them
workforce ai-models import --file ./models.jsonl --dry-run

# Skip the confirmation prompt
workforce ai-models import --file ./models.jsonl --force

# Round-trip: export from one hub and import into the default profile's hub
workforce ai-models export | workforce ai-models import --file -
```

| Flag                     | Description                                                                                          |
| ------------------------ | ---------------------------------------------------------------------------------------------------- |
| `--file`                 | Path to a `.json` or `.jsonl` file, the raw contents, or `-` for stdin                               |
| `--dry-run`              | Preview the changes without applying them                                                            |
| `--backup`               | Back up overwritten entities before importing (default: enabled)                                     |
| `--backup-dir`           | Directory to write the backup to, instead of the default location                                    |
| `--force`                | Skip the confirmation prompt                                                                         |
| `--log-file`             | Append the action log to this file, in addition to writing it to stderr                              |
| `--secrets-file`         | Path to a JSON file mapping placeholder tokens to real secret values                                 |
| `--substitutions-file`   | Path to a JSON file mapping arbitrary strings to their replacement values                            |
| `--substitutions-output` | Write the substituted (not secret-replaced) import contents to this directory (requires `--dry-run`) |

---

### `workforce audiences`

Manage content generation audiences on the hub assigned to the default profile.

These commands output a human-readable table by default and support `--json` for machine-readable output. They all accept a `--profile` flag to run against a specific profile instead of the default one. An audience has a `label`, a `gender`, an age range (`ageRangeMin`/`ageRangeMax`) and an optional `description`.

### `workforce audiences list`

List audiences on the hub assigned to the default profile. When run interactively without pagination flags, you can page forward and backward through the results. Pass pagination flags or `--json` for non-interactive output.

```sh
# List audiences
workforce audiences list

# Fetch the first 10 audiences
workforce audiences list --first 10

# Page forward using a cursor
workforce audiences list --first 10 --after Y3Vyc29yOjEw

# Page backward using a cursor
workforce audiences list --last 10 --before Y3Vyc29yOjEw
```

| Flag        | Description                                   |
| ----------- | --------------------------------------------- |
| `--first`   | Number of audiences to fetch from the start   |
| `--last`    | Number of audiences to fetch from the end     |
| `--after`   | Fetch audiences after this cursor             |
| `--before`  | Fetch audiences before this cursor            |
| `--profile` | Profile to use instead of the default profile |

### `workforce audiences create`

Create an audience on the hub assigned to the default profile. The `cmsHubId` is taken from the hub assigned to the default profile, so make sure the profile has a hub set (see `workforce profiles set-hub`).

There are two ways to provide the audience:

- Pass `--file` with an audience JSON file (the shape produced by `audiences list --json` or `audiences export`).
- Pass the properties individually with `--label`, `--gender`, `--age-range-min` and `--age-range-max` (and optionally `--description`).

`--file` cannot be combined with the individual flags. When using the individual flags, omit any of the required ones to be prompted interactively; the age flags must be whole numbers. Before creating the audience you are asked to confirm; pass `--force` to skip the confirmation prompt. Supports `--json` for machine-readable output.

```sh
# Create from an audience file (e.g. produced by "list --json" or "export")
workforce audiences create --file ./audience.json

# Provide the properties individually
workforce audiences create --label "Young adults" --gender female --age-range-min 18 --age-range-max 30

# Interactive (prompts for the required properties)
workforce audiences create
```

| Flag              | Alias | Description                                                         |
| ----------------- | ----- | ------------------------------------------------------------------- |
| `--file`          | `-F`  | Path to an audience JSON file, or the raw contents (excludes below) |
| `--label`         | `-l`  | Label of the audience                                               |
| `--gender`        | `-g`  | Gender of the audience                                              |
| `--age-range-min` |       | Minimum age of the audience (whole number)                          |
| `--age-range-max` |       | Maximum age of the audience (whole number)                          |
| `--description`   | `-d`  | Description of the audience                                         |
| `--force`         |       | Skip the confirmation prompt                                        |
| `--profile`       |       | Profile to use instead of the default profile                       |

### `workforce audiences update`

Update an audience on the hub assigned to the default profile. The Amplience API has no "get audience by id" query and its update mutation requires every field, so the command fetches all audiences, matches the one with your `--id`, and merges your changes onto the existing values before sending the complete audience. Any field you do not provide keeps its current value.

Omit flags to be prompted interactively: when `--id` is omitted you are prompted for it, and when no updatable flags are provided you are prompted for each field (leave a prompt blank to leave that property unchanged). The age flags must be whole numbers.

Alternatively, pass `--file` with an audience JSON file containing an `id` plus at least one updatable property to update from a single exported audience. `--file` cannot be combined with the other flags. Before updating the audience you are asked to confirm; pass `--force` to skip the confirmation prompt.

```sh
# Update the label of an audience
workforce audiences update --id <audience-id> --label "New label"

# Update the age range
workforce audiences update --id <audience-id> --age-range-min 21 --age-range-max 35

# Update an audience interactively (prompts for the new values)
workforce audiences update --id <audience-id>

# Update an audience from a file
workforce audiences update --file ./audience.json
```

| Flag              | Alias | Description                                                                |
| ----------------- | ----- | -------------------------------------------------------------------------- |
| `--id`            | `-i`  | ID of the audience to update                                               |
| `--label`         | `-l`  | New label of the audience                                                  |
| `--gender`        | `-g`  | New gender of the audience                                                 |
| `--age-range-min` |       | New minimum age of the audience (whole number)                             |
| `--age-range-max` |       | New maximum age of the audience (whole number)                             |
| `--description`   | `-d`  | New description of the audience                                            |
| `--file`          | `-F`  | Path to an audience JSON file with the data to update (excludes the above) |
| `--force`         |       | Skip the confirmation prompt                                               |
| `--profile`       |       | Profile to use instead of the default profile                              |

### `workforce audiences delete`

Delete an audience on the hub assigned to the default profile. Omit `--id` to be prompted for it. Before deleting the audience you are asked to confirm; pass `--force` to skip the confirmation prompt.

```sh
# Delete an audience
workforce audiences delete --id <audience-id>

# Delete an audience without the confirmation prompt
workforce audiences delete --id <audience-id> --force

# Interactive (prompts for the id)
workforce audiences delete
```

| Flag        | Alias | Description                                   |
| ----------- | ----- | --------------------------------------------- |
| `--id`      | `-i`  | ID of the audience to delete                  |
| `--force`   |       | Skip the confirmation prompt                  |
| `--profile` |       | Profile to use instead of the default profile |

### `workforce audiences export`

Export all audiences on the hub assigned to the default profile. Outputs newline-delimited JSON (one audience per line) by default, or a single JSON array with `--output json`. Redirect the output to save it to a file.

```sh
# Export all audiences as newline-delimited JSON
workforce audiences export

# Export as a single JSON array
workforce audiences export --output json

# Save the export to a file
workforce audiences export > export.jsonl

# Save a JSON array export to a file
workforce audiences export --output json > export.json
```

| Flag        | Description                                   |
| ----------- | --------------------------------------------- |
| `--output`  | Output format: `ndjson` (default) or `json`   |
| `--profile` | Profile to use instead of the default profile |

### `workforce audiences import`

Import audiences into the hub assigned to the default profile from a file produced by `workforce audiences export`. The file may be either a JSON array of audiences (`--output json`) or newline-delimited JSON (`.jsonl`, the default export format). Each audience must contain `label` and `gender` string properties plus whole-number `ageRangeMin` and `ageRangeMax` properties (`description` is optional).

Audiences are matched by **label** rather than by id, because audience ids are not stable across hubs. For each audience in the file, an existing audience with the same label is **updated in place**; otherwise a new audience is **created**.

Because audiences are matched by `label`, a label must be unambiguous to be imported. An audience is **skipped** (never created or updated) when its `label` appears more than once **in the import file** or more than once **among the hub's existing audiences** — in either case there is no single audience to match against.

`--file` accepts either a path to a `.json`/`.jsonl` file or the raw file contents themselves. The value is treated as a path when it resolves to a file on disk; otherwise it is parsed directly as the file contents. Progress is reported per audience, followed by a summary of how many audiences were created, updated, skipped and failed.

Pass `--dry-run` to preview the changes without applying them. Before importing you are asked to confirm; pass `--force` to skip this confirmation. Supports `--json` for machine-readable output of the import summary.

Omit `--file` to be prompted for the path.

```sh
# Import audiences from an NDJSON export
workforce audiences import --file ./export.jsonl --log-file ./import.log

# Import audiences from a JSON array export
workforce audiences import --file ./export.json --log-file ./import.log

# Preview the changes without applying them
workforce audiences import --file ./export.jsonl --dry-run --log-file ./import.log

# Import without the confirmation prompt (for CI / scripts)
workforce audiences import --file ./export.jsonl --force --log-file ./import.log

# Machine-readable JSON summary
workforce audiences import --file ./export.jsonl --force --json --log-file ./import.log

# Interactive (prompts for the file path or contents)
workforce audiences import --log-file ./import.log
```

| Flag                     | Alias | Description                                                                                          |
| ------------------------ | ----- | ---------------------------------------------------------------------------------------------------- |
| `--file`                 | `-F`  | Path to a `.json`/`.jsonl` file, or the raw file contents, to import                                 |
| `--dry-run`              |       | Preview the changes without applying them                                                            |
| `--backup`               |       | Back up overwritten entities before importing (default: enabled)                                     |
| `--backup-dir`           |       | Directory to write the backup to, instead of the default location                                    |
| `--force`                | `-f`  | Skip the confirmation prompt                                                                         |
| `--log-file`             |       | Append the action log to this file, in addition to writing it to stderr                              |
| `--secrets-file`         |       | Path to a JSON file mapping placeholder tokens to real secret values                                 |
| `--substitutions-file`   |       | Path to a JSON file mapping arbitrary strings to their replacement values                            |
| `--substitutions-output` |       | Write the substituted (not secret-replaced) import contents to this directory (requires `--dry-run`) |
| `--profile`              |       | Profile to use instead of the default profile                                                        |

---

### `workforce webhooks`

Manage webhooks on the hub assigned to the default profile.

These commands output a human-readable table by default and support `--json` for machine-readable output. The `get`, `create` and `update` commands return every top-level property of the webhook (the hub and organization references are shown by their id in the table, with the full data available in `--json` output). The `create`, `update` and `delete` commands always ask you to confirm before making a change; pass `--force` to skip the confirmation and run non-interactively.

A webhook's `security` configuration is either `{"type": "none"}` or an HMAC configuration (`{"type": "hmac", "header": ..., "algorithm": ..., "encoding": ...}`). The HMAC `secret` is write-only — the API never returns it, so `get`/`list`/`export` omit it from their output.

### `workforce webhooks list`

List webhooks on the hub assigned to the default profile. When run interactively without pagination flags, you can page forward and backward through the results. Pass pagination flags or `--json` for non-interactive output.

```sh
# List webhooks
workforce webhooks list

# Fetch the first 10 webhooks
workforce webhooks list --first 10

# Page forward using a cursor
workforce webhooks list --first 10 --after Y3Vyc29yOjEw

# Page backward using a cursor
workforce webhooks list --last 10 --before Y3Vyc29yOjEw
```

| Flag        | Description                                   |
| ----------- | --------------------------------------------- |
| `--first`   | Number of webhooks to fetch from the start    |
| `--last`    | Number of webhooks to fetch from the end      |
| `--after`   | Fetch webhooks after this cursor              |
| `--before`  | Fetch webhooks before this cursor             |
| `--profile` | Profile to use instead of the default profile |

### `workforce webhooks get`

Get a single webhook by its id.

```sh
workforce webhooks get --id <webhook-id>

# Save the full webhook to a file
workforce webhooks get --id <webhook-id> --json > webhook.json

# Interactive (prompts for the id)
workforce webhooks get
```

| Flag        | Alias | Description                                   |
| ----------- | ----- | --------------------------------------------- |
| `--id`      | `-i`  | ID of the webhook to fetch                    |
| `--profile` |       | Profile to use instead of the default profile |

### `workforce webhooks create`

Create a webhook on the hub assigned to the default profile. The `cmsHubId` is taken from the hub assigned to the default profile, so make sure the profile has a hub set (see `workforce profiles set-hub`).

There are two ways to provide the webhook:

- Pass `--file` with a path to a JSON file (or the raw contents) that contains the `label`, `schema` and `security` properties. The webhook secret must still be provided interactively unless it is included directly in the file.
- Pass `--label`, `--schema`, `--security-type` and, for `hmac` security, `--hmac-header`, `--hmac-algorithm` and `--hmac-encoding` individually. There is no flag for the HMAC secret — it is entered via a hidden prompt (or included in `--file`), per the CLI's policy of never accepting secrets as flags.

`--file` cannot be combined with the individual flags. When using the individual flags, omit any of them to be prompted interactively. You are asked to confirm before the webhook is created; pass `--force` to skip the prompt (note that an HMAC secret can then only be supplied via `--file`, since there is no non-interactive way to answer the secret prompt).

```sh
# Create from a file containing every property
workforce webhooks create --file ./exported-webhook.json

# Create a webhook with no security
workforce webhooks create --label "Order created" --schema ./schema.json --security-type none

# Create an HMAC-secured webhook (prompts for the secret)
workforce webhooks create --label "Order created" --schema ./schema.json --security-type hmac --hmac-header X-Amplience-Signature --hmac-algorithm SHA256 --hmac-encoding HEX

# Interactive (prompts for every property)
workforce webhooks create
```

| Flag               | Alias | Description                                                                                                 |
| ------------------ | ----- | ----------------------------------------------------------------------------------------------------------- |
| `--file`           | `-F`  | Path to a JSON file (or the raw contents) containing `label`, `schema` and `security`, instead of the below |
| `--label`          | `-l`  | Label of the webhook                                                                                        |
| `--schema`         | `-s`  | Path to a JSON file (or the raw JSON) containing the webhook payload schema                                 |
| `--security-type`  |       | Type of security for the webhook: `hmac` or `none`                                                          |
| `--hmac-header`    |       | HTTP header used to send the HMAC signature                                                                 |
| `--hmac-algorithm` |       | HMAC algorithm used to sign the payload: `SHA1`, `SHA256` or `SHA512`                                       |
| `--hmac-encoding`  |       | Encoding of the HMAC digest: `BASE64` or `HEX`                                                              |
| `--force`          |       | Skip the confirmation prompt                                                                                |
| `--profile`        |       | Profile to use instead of the default profile                                                               |

### `workforce webhooks update`

Update a webhook on the hub assigned to the default profile. Only `--id` is mandatory (you are prompted for it when omitted); provide any of `--label`, `--schema`, or `--security-type` (with `--hmac-*` fields) to update just those fields.

When run interactively with only `--id` (and no update flags), you are prompted for the new label and schema (leave blank to keep the current value), then asked whether you want to change the security configuration at all. If you provide `--security-type hmac`, only the `--hmac-*` fields you pass are changed — the rest of the HMAC configuration is left as-is — and you are prompted for a new secret (leave blank to keep the current one).

Alternatively, pass `--file` with the path to a JSON file (or the raw contents) containing an `id` plus at least one updatable property. `--file` cannot be combined with the other flags. You are asked to confirm before the webhook is updated; pass `--force` to skip the prompt.

```sh
# Update just the label
workforce webhooks update --id <webhook-id> --label "New label"

# Update the schema
workforce webhooks update --id <webhook-id> --schema ./schema.json

# Change just the HMAC header, leaving the rest of the security config as-is
workforce webhooks update --id <webhook-id> --security-type hmac --hmac-header X-New-Header

# Switch to no security
workforce webhooks update --id <webhook-id> --security-type none

# Update a webhook from a JSON file
workforce webhooks update --file ./webhook.json

# Interactive (prompts for the new values)
workforce webhooks update --id <webhook-id>

# Interactive (prompts for the id and new values)
workforce webhooks update
```

| Flag               | Alias | Description                                                                                                             |
| ------------------ | ----- | ----------------------------------------------------------------------------------------------------------------------- |
| `--id`             | `-i`  | ID of the webhook to update (the only mandatory field)                                                                  |
| `--label`          | `-l`  | New label of the webhook                                                                                                |
| `--schema`         | `-s`  | Path to a JSON file (or the raw JSON) containing the new webhook payload schema                                         |
| `--security-type`  |       | New type of security for the webhook: `hmac` or `none`. For `hmac`, only the fields provided via `--hmac-*` are changed |
| `--hmac-header`    |       | New HTTP header used to send the HMAC signature                                                                         |
| `--hmac-algorithm` |       | New HMAC algorithm used to sign the payload: `SHA1`, `SHA256` or `SHA512`                                               |
| `--hmac-encoding`  |       | New encoding of the HMAC digest: `BASE64` or `HEX`                                                                      |
| `--file`           | `-F`  | Path to a JSON file with the webhook data to update (excludes the above)                                                |
| `--force`          |       | Skip the confirmation prompt                                                                                            |
| `--profile`        |       | Profile to use instead of the default profile                                                                           |

### `workforce webhooks delete`

Delete a webhook by its id. You are asked to confirm before the webhook is deleted; pass `--force` to skip the prompt. Supports `--json` for machine-readable output of the result.

```sh
# Delete a webhook (prompts for confirmation)
workforce webhooks delete --id <webhook-id>

# Delete a webhook without the confirmation prompt
workforce webhooks delete --id <webhook-id> --force

# Interactive (prompts for the id)
workforce webhooks delete
```

| Flag        | Alias | Description                                   |
| ----------- | ----- | --------------------------------------------- |
| `--id`      | `-i`  | ID of the webhook to delete                   |
| `--force`   |       | Skip the confirmation prompt                  |
| `--profile` |       | Profile to use instead of the default profile |

### `workforce webhooks export`

Export all webhooks on the hub assigned to the default profile. Outputs newline-delimited JSON (one webhook per line) by default, or a single JSON array with `--output json`. Redirect the output to save it to a file.

Since the HMAC `secret` is write-only and never returned by the API, exported HMAC webhooks have their `secret` replaced with a placeholder of the form `{{WORKFORCE_CLI:WEBHOOKS:<label>:SECRET}}` (any `:` in the label is escaped as `\:`). `workforce webhooks import` recognises this placeholder (see below), so re-importing an unmodified export is safe.

```sh
# Export all webhooks as newline-delimited JSON
workforce webhooks export

# Export all webhooks as a single JSON array
workforce webhooks export --output json

# Save the export to a file
workforce webhooks export > export.jsonl

# Save a JSON array export to a file
workforce webhooks export --output json > export.json
```

| Flag        | Description                                   |
| ----------- | --------------------------------------------- |
| `--output`  | Output format: `ndjson` (default) or `json`   |
| `--profile` | Profile to use instead of the default profile |

### `workforce webhooks import`

Import webhooks into the hub assigned to the default profile from a file produced by `workforce webhooks export`. The file may be either a JSON array of webhooks (`--output json`) or newline-delimited JSON (`.jsonl`, the default export format). Each webhook must be a JSON object containing `label` and `schema` string properties and a `security` object. Any `id` property is ignored — webhooks are matched by `label` because ids are not stable across hubs.

`--file` accepts either a path to a `.json`/`.jsonl` file or the raw file contents themselves. The value is treated as a path when it resolves to a file on disk; otherwise it is parsed directly as the file contents.

The command loops through each webhook and either creates a new webhook or, when a webhook with the same `label` already exists on the hub, updates it in place.

Because webhooks are matched by `label`, a label must be unambiguous to be imported. A webhook is **skipped** (never created or updated) when its `label` appears more than once **in the import file** or more than once **among the hub's existing webhooks** — in either case there is no single webhook to match against.

If an HMAC webhook's `secret` is still the `{{WORKFORCE_CLI:WEBHOOKS:...:SECRET}}` placeholder inserted by `export` (i.e. it was not replaced with a real secret before importing): updating an existing webhook leaves its current secret untouched, but creating a new webhook fails, since a real secret must be supplied to create one.

Progress is reported per webhook with a running percentage and the current action, followed by a summary of how many webhooks were created, updated, skipped and failed. Omit `--file` to be prompted for the path. Before importing, you are asked to confirm how many webhooks will be created and updated; pass `--force` to skip this confirmation. Pass `--dry-run` to preview the outcome without making any changes. Supports `--json` for machine-readable output of the import summary.

```sh
# Import webhooks from an NDJSON export (existing webhooks are updated in place)
workforce webhooks import --file ./export.jsonl

# Import webhooks from a JSON array export
workforce webhooks import --file ./export.json

# Preview the import without making any changes
workforce webhooks import --file ./export.jsonl --dry-run

# Import webhooks without the confirmation prompt
workforce webhooks import --file ./export.jsonl --force

# Append a detailed action log to a file
workforce webhooks import --file ./export.jsonl --log-file ./import.log

# Interactive (prompts for the file path or contents)
workforce webhooks import
```

| Flag                     | Alias | Description                                                                                          |
| ------------------------ | ----- | ---------------------------------------------------------------------------------------------------- |
| `--file`                 | `-F`  | Path to a `.json`/`.jsonl` file, or the raw file contents, to import                                 |
| `--dry-run`              |       | Preview the changes without applying them                                                            |
| `--backup`               |       | Back up overwritten entities before importing (default: enabled)                                     |
| `--backup-dir`           |       | Directory to write the backup to, instead of the default location                                    |
| `--force`                | `-f`  | Skip the confirmation prompt                                                                         |
| `--log-file`             |       | Append the action log to this file, in addition to stderr                                            |
| `--secrets-file`         |       | Path to a JSON file mapping placeholder tokens to real secret values                                 |
| `--substitutions-file`   |       | Path to a JSON file mapping arbitrary strings to their replacement values                            |
| `--substitutions-output` |       | Write the substituted (not secret-replaced) import contents to this directory (requires `--dry-run`) |

---

### `workforce exports secrets`

Work with the `{{WORKFORCE_CLI:...}}` secret placeholders left behind by export commands (see [Secret env var placeholders](#secret-env-var-placeholders)). These commands scan a `--file` (an exported `.json`/`.jsonl` file, its raw contents, or `-` for stdin) and/or a `--dependencies` directory (as written by `--dependencies-outdir` on export commands) and report every distinct placeholder found. At least one of `--file` or `--dependencies` must be provided.

### `workforce exports secrets list`

List every distinct secret placeholder present in an exported file and/or dependencies directory, as a table. Supports `--json` for machine-readable output.

```sh
# List placeholders left in an exported file
workforce exports secrets list --file ./export.json

# List placeholders left in a dependencies directory
workforce exports secrets list --dependencies ./export-dependencies

# Check both at once
workforce exports secrets list --file ./export.json --dependencies ./export-dependencies --json
```

| Flag             | Description                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------ |
| `--file`         | Path to an exported `.json`/`.jsonl` file, its raw contents, or `-` to read from stdin     |
| `--dependencies` | Path to a dependencies directory, as written by `--dependencies-outdir` on export commands |

### `workforce exports secrets generate`

Generate a stub secrets file for every placeholder found in an exported file and/or dependencies directory, ready to populate with real values and pass to an import command's `--secrets-file` (see [Automating replacements before importing](#automating-replacements-before-importing)). Each placeholder is written with an empty `to` value; fill these in before using the file to import.

```sh
# Generate a stub secrets file from an exported file
workforce exports secrets generate --file ./export.json > hubname.secrets.json

# Generate a stub secrets file from a dependencies directory
workforce exports secrets generate --dependencies ./export-dependencies > hubname.secrets.json
```

| Flag             | Description                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------ |
| `--file`         | Path to an exported `.json`/`.jsonl` file, its raw contents, or `-` to read from stdin     |
| `--dependencies` | Path to a dependencies directory, as written by `--dependencies-outdir` on export commands |

---

### `workforce plugins`

List installed plugins.

```sh
workforce plugins
```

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
