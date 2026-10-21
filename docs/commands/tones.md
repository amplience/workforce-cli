`workforce tones`
=================

Manage tones of voice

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
  $ workforce tones create [--json] [--verbose] [--profile <value>] [-d <value> | -F <value>] [--force] [-l
    <value> | ]

FLAGS
  -F, --file=<value>         Path to an exported tone JSON file (or the raw contents) containing the label and
                             description
  -d, --description=<value>  The description of the tone of voice
  -l, --label=<value>        The label of the tone of voice
      --force                Skip the confirmation prompt
      --profile=<value>      Profile to use instead of the default profile
      --verbose              Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Create a tone of voice for the hub assigned to the default profile

EXAMPLES
  $ workforce tones create --file ./exported-tone.json

  $ workforce tones create --label "The Label" --description "The description"
```

_See code: [src/commands/tones/create/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/tones/create/index.ts)_

## `workforce tones delete`

Delete a tone of voice for the hub assigned to the default profile

```
USAGE
  $ workforce tones delete [--json] [--verbose] [--profile <value>] [--force] [-i <value>]

FLAGS
  -i, --id=<value>       The id of the tone of voice to delete
      --force            Skip the confirmation prompt
      --profile=<value>  Profile to use instead of the default profile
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
  $ workforce tones export [--verbose] [--profile <value>] [--output ndjson|json | --json]

FLAGS
  --output=<option>  [default: ndjson] Output format
                     <options: ndjson|json>
  --profile=<value>  Profile to use instead of the default profile
  --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Export all tones of voice on the hub assigned to the default profile

EXAMPLES
  $ workforce tones export

  $ workforce tones export --output json

  $ workforce tones export > export.jsonl

  $ workforce tones export --output json > export.json
```

_See code: [src/commands/tones/export/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/tones/export/index.ts)_

## `workforce tones import`

Import tones of voice from a .json or .jsonl file into the hub assigned to the default profile. See docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.

```
USAGE
  $ workforce tones import [--json] [--verbose] [--profile <value>] [--backup] [--backup-dir <value>] [--dry-run]
    [-F <value>] [-f] [--log-file <value>] [--secrets-file <value>] [--substitutions-file <value>]
    [--substitutions-output <value>]

FLAGS
  -F, --file=<value>                  Path to a .json or .jsonl file, or the raw file contents, to import
  -f, --force                         Skip the confirmation prompt
      --[no-]backup                   Back up the entities this import would overwrite, and record every applied change,
                                      before importing
      --backup-dir=<value>            Directory to write the backup to, instead of the default
                                      ~/.amplience/workforce/backups location
      --dry-run                       Preview the changes without applying them
      --log-file=<value>              Append the action log to this file, in addition to writing it to stderr (defaults
                                      to ~/.amplience/workforce/logs/<profile-name>/<command-name>.log)
      --profile=<value>               Profile to use instead of the default profile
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
  $ workforce tones import --file ./export.jsonl

  $ workforce tones import --file ./export.json

  $ workforce tones import --file ./export.jsonl --dry-run

  $ workforce tones import --file ./export.jsonl --force

  $ workforce tones import --file ./export.jsonl --log-file ./import.log 2> import.log
```

_See code: [src/commands/tones/import/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/tones/import/index.ts)_

## `workforce tones list`

List tones of voice on the hub assigned to the default profile

```
USAGE
  $ workforce tones list [--json] [--verbose] [--profile <value>] [--after <value>] [--before <value>] [--first
    <value>] [--last <value>]

FLAGS
  --after=<value>    Fetch tones after this cursor
  --before=<value>   Fetch tones before this cursor
  --first=<value>    Number of tones to fetch from the start
  --last=<value>     Number of tones to fetch from the end
  --profile=<value>  Profile to use instead of the default profile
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
  $ workforce tones update [--json] [--verbose] [--profile <value>] [-F <value> | -d <value> | -i <value> | -l
    <value>] [--force]

FLAGS
  -F, --file=<value>         Path to a JSON file (or the raw contents) containing the tone data to update, instead of
                             passing the other flags
  -d, --description=<value>  The new description of the tone of voice
  -i, --id=<value>           The id of the tone of voice to update
  -l, --label=<value>        The new label of the tone of voice
      --force                Skip the confirmation prompt
      --profile=<value>      Profile to use instead of the default profile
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
