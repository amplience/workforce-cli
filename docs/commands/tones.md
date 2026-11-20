`workforce tones`
=================

⚠️ Tones commands are deprecated and will be removed in a future release.

* [`workforce tones create`](#workforce-tones-create)
* [`workforce tones delete`](#workforce-tones-delete)
* [`workforce tones export`](#workforce-tones-export)
* [`workforce tones import`](#workforce-tones-import)
* [`workforce tones list`](#workforce-tones-list)
* [`workforce tones update`](#workforce-tones-update)

## `workforce tones create`

Create a tone of voice for the hub assigned to the default profile

```
USAGE
  $ workforce tones create [--json] [--no-input] [--verbose] [-p <value>] [--description <value> | --file <value>]
    [-f] [--label <value> | ]

FLAGS
  -f, --force                Skip the confirmation prompt
  -p, --profile=<value>      Profile to use instead of the default profile
      --description=<value>  The description of the tone of voice
      --file=<value>         Path to a tone of voice JSON file (as produced by "tones list --json" or "tones export"),
                             or the raw contents
      --label=<value>        The label of the tone of voice
      --no-input             Never prompt for input; fail if required input is missing
      --verbose              Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Create a tone of voice for the hub assigned to the default profile

EXAMPLES
  $ workforce tones create --file ./tone.json

  $ workforce tones create --label "Friendly" --description "Warm, upbeat and conversational"
```

_See code: [src/commands/tones/create/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/tones/create/index.ts)_

## `workforce tones delete`

Delete a tone of voice for the hub assigned to the default profile

```
USAGE
  $ workforce tones delete [--json] [--no-input] [--verbose] [-p <value>] [-f] [--id <value>]

FLAGS
  -f, --force            Skip the confirmation prompt
  -p, --profile=<value>  Profile to use instead of the default profile
      --id=<value>       The id of the tone of voice to delete
      --no-input         Never prompt for input; fail if required input is missing
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Delete a tone of voice for the hub assigned to the default profile

EXAMPLES
  $ workforce tones delete --id Q29udGVudEdlbmVyYXRpb25Ub25lOjMwZmI=

  $ workforce tones delete --id Q29udGVudEdlbmVyYXRpb25Ub25lOjMwZmI= --force
```

_See code: [src/commands/tones/delete/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/tones/delete/index.ts)_

## `workforce tones export`

Export all tones of voice on the hub assigned to the default profile

```
USAGE
  $ workforce tones export [--no-input] [--verbose] [-p <value>] [--format ndjson|json | --json]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile
      --format=<option>  [default: ndjson] Output format
                         <options: ndjson|json>
      --no-input         Never prompt for input; fail if required input is missing
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Export all tones of voice on the hub assigned to the default profile

EXAMPLES
  $ workforce tones export > tones.jsonl

  $ workforce tones export --format json > tones.json
```

_See code: [src/commands/tones/export/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/tones/export/index.ts)_

## `workforce tones import`

Import tones of voice from a .json or .jsonl file into the hub assigned to the default profile. See docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.

```
USAGE
  $ workforce tones import [--json] [--no-input] [--verbose] [-p <value>] [--backup] [--backup-dir <value>]
    [--dry-run] [--file <value>] [-f] [--log-file <value>] [--secrets-file <value>] [--substitutions-file <value>]
    [--substitutions-output <value>]

FLAGS
  -f, --force                         Skip the confirmation prompt
  -p, --profile=<value>               Profile to use instead of the default profile
      --[no-]backup                   Back up the entities this import would overwrite, and record every applied change,
                                      before importing
      --backup-dir=<value>            Directory to write the backup to, instead of the default
                                      ~/.amplience/workforce/backups location
      --dry-run                       Preview the changes without applying them
      --file=<value>                  Path to a .json or .jsonl file, or the raw file contents, to import
      --log-file=<value>              Append the action log to this file, in addition to writing it to stderr (defaults
                                      to ~/.amplience/workforce/logs/<profile-name>/<command-name>.log)
      --no-input                      Never prompt for input; fail if required input is missing
      --secrets-file=<value>          Path to a JSON file mapping placeholder tokens to real secret values
      --substitutions-file=<value>    Path to a JSON file mapping arbitrary strings to their replacement values
      --substitutions-output=<value>  Write the substituted (but not secret-replaced) import contents to this directory,
                                      including any --dependencies-dir files when --with-dependencies is used. Requires
                                      --dry-run
      --verbose                       Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Import tones of voice from a .json or .jsonl file into the hub assigned to the default profile. See
  docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.

EXAMPLES
  $ workforce tones import --file ./tones.jsonl

  $ workforce tones import --file ./tones.jsonl --dry-run

  $ workforce tones import --file ./tones.jsonl --force

  $ workforce tones import --profile target-hub --file ./tones.jsonl
```

_See code: [src/commands/tones/import/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/tones/import/index.ts)_

## `workforce tones list`

List tones of voice on the hub assigned to the default profile

```
USAGE
  $ workforce tones list [--json] [--no-input] [--verbose] [-p <value>] [--after <value>] [--before <value>]
    [--first <value>] [--last <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile
      --after=<value>    Fetch tones after this cursor
      --before=<value>   Fetch tones before this cursor
      --first=<value>    Number of tones to fetch from the start
      --last=<value>     Number of tones to fetch from the end
      --no-input         Never prompt for input; fail if required input is missing
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List tones of voice on the hub assigned to the default profile

EXAMPLES
  $ workforce tones list

  $ workforce tones list --first 10

  $ workforce tones list --first 10 --after Y3Vyc29yOjEw

  $ workforce tones list --last 10 --before Y3Vyc29yOjEw
```

_See code: [src/commands/tones/list/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/tones/list/index.ts)_

## `workforce tones update`

Update a tone of voice for the hub assigned to the default profile

```
USAGE
  $ workforce tones update [--json] [--no-input] [--verbose] [-p <value>] [--file <value> | --description <value>
    | --id <value> | --label <value>] [-f]

FLAGS
  -f, --force                Skip the confirmation prompt
  -p, --profile=<value>      Profile to use instead of the default profile
      --description=<value>  The new description of the tone of voice
      --file=<value>         Path to a tone of voice JSON file (as produced by "tones list --json" or "tones export"),
                             or the raw contents, to update from instead of the other flags
      --id=<value>           The id of the tone of voice to update
      --label=<value>        The new label of the tone of voice
      --no-input             Never prompt for input; fail if required input is missing
      --verbose              Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Update a tone of voice for the hub assigned to the default profile

EXAMPLES
  $ workforce tones update --id Q29udGVudEdlbmVyYXRpb25Ub25lOjMwZmI= --label "New label" --description "New description"

  $ workforce tones update --file ./tone.json
```

_See code: [src/commands/tones/update/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/tones/update/index.ts)_
