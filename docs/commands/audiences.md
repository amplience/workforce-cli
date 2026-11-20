`workforce audiences`
=====================

⚠️ Audiences commands are deprecated and will be removed in a future release.

* [`workforce audiences create`](#workforce-audiences-create)
* [`workforce audiences delete`](#workforce-audiences-delete)
* [`workforce audiences export`](#workforce-audiences-export)
* [`workforce audiences import`](#workforce-audiences-import)
* [`workforce audiences list`](#workforce-audiences-list)
* [`workforce audiences update`](#workforce-audiences-update)

## `workforce audiences create`

Create an audience for the hub assigned to the default profile

```
USAGE
  $ workforce audiences create [--json] [--no-input] [--verbose] [-p <value>] [--age-range-max <value> | --file
    <value>] [--age-range-min <value> | ] [--description <value> | ] [-f] [--gender <value> | ] [--label <value> | ]

FLAGS
  -f, --force                  Skip the confirmation prompt
  -p, --profile=<value>        Profile to use instead of the default profile
      --age-range-max=<value>  The maximum age of the audience
      --age-range-min=<value>  The minimum age of the audience
      --description=<value>    The description of the audience
      --file=<value>           Path to an audience JSON file (as produced by "audiences list --json" or "audiences
                               export"), or the raw contents
      --gender=<value>         The gender of the audience
      --label=<value>          The label of the audience
      --no-input               Never prompt for input; fail if required input is missing
      --verbose                Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Create an audience for the hub assigned to the default profile

EXAMPLES
  $ workforce audiences create --file ./audience.json

  $ workforce audiences create --label "Young adults" --age-range-min 18 --age-range-max 30 --gender female
```

_See code: [src/commands/audiences/create/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/audiences/create/index.ts)_

## `workforce audiences delete`

Delete an audience for the hub assigned to the default profile

```
USAGE
  $ workforce audiences delete [--json] [--no-input] [--verbose] [-p <value>] [-f] [--id <value>]

FLAGS
  -f, --force            Skip the confirmation prompt
  -p, --profile=<value>  Profile to use instead of the default profile
      --id=<value>       The id of the audience to delete
      --no-input         Never prompt for input; fail if required input is missing
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Delete an audience for the hub assigned to the default profile

EXAMPLES
  $ workforce audiences delete --id Q29udGVudEdlbmVyYXRpb25BdWRpZW5jZTox

  $ workforce audiences delete --id Q29udGVudEdlbmVyYXRpb25BdWRpZW5jZTox --force
```

_See code: [src/commands/audiences/delete/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/audiences/delete/index.ts)_

## `workforce audiences export`

Export all audiences on the hub assigned to the default profile

```
USAGE
  $ workforce audiences export [--no-input] [--verbose] [-p <value>] [--format ndjson|json | --json]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile
      --format=<option>  [default: ndjson] Output format
                         <options: ndjson|json>
      --no-input         Never prompt for input; fail if required input is missing
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Export all audiences on the hub assigned to the default profile

EXAMPLES
  $ workforce audiences export > audiences.jsonl

  $ workforce audiences export --format json > audiences.json
```

_See code: [src/commands/audiences/export/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/audiences/export/index.ts)_

## `workforce audiences import`

Import audiences from a .json or .jsonl file into the hub assigned to the default profile. See docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.

```
USAGE
  $ workforce audiences import [--json] [--no-input] [--verbose] [-p <value>] [--backup] [--backup-dir <value>]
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
  Import audiences from a .json or .jsonl file into the hub assigned to the default profile. See
  docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.

EXAMPLES
  $ workforce audiences import --file ./audiences.jsonl

  $ workforce audiences import --file ./audiences.jsonl --dry-run

  $ workforce audiences import --file ./audiences.jsonl --force

  $ workforce audiences import --profile target-hub --file ./audiences.jsonl
```

_See code: [src/commands/audiences/import/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/audiences/import/index.ts)_

## `workforce audiences list`

List audiences on the hub assigned to the default profile

```
USAGE
  $ workforce audiences list [--json] [--no-input] [--verbose] [-p <value>] [--after <value>] [--before <value>]
    [--first <value>] [--last <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile
      --after=<value>    Fetch audiences after this cursor
      --before=<value>   Fetch audiences before this cursor
      --first=<value>    Number of audiences to fetch from the start
      --last=<value>     Number of audiences to fetch from the end
      --no-input         Never prompt for input; fail if required input is missing
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List audiences on the hub assigned to the default profile

EXAMPLES
  $ workforce audiences list

  $ workforce audiences list --first 10

  $ workforce audiences list --first 10 --after Y3Vyc29yOjEw

  $ workforce audiences list --last 10 --before Y3Vyc29yOjEw
```

_See code: [src/commands/audiences/list/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/audiences/list/index.ts)_

## `workforce audiences update`

Update an audience for the hub assigned to the default profile

```
USAGE
  $ workforce audiences update [--json] [--no-input] [--verbose] [-p <value>] [--file <value> | --age-range-max
    <value> | --age-range-min <value> | --description <value> | --gender <value> | --id <value> | --label <value>] [-f]

FLAGS
  -f, --force                  Skip the confirmation prompt
  -p, --profile=<value>        Profile to use instead of the default profile
      --age-range-max=<value>  The new maximum age of the audience
      --age-range-min=<value>  The new minimum age of the audience
      --description=<value>    The new description of the audience
      --file=<value>           Path to an audience JSON file (as produced by "audiences list --json" or "audiences
                               export"), or the raw contents, to update from instead of the other flags
      --gender=<value>         The new gender of the audience
      --id=<value>             The id of the audience to update
      --label=<value>          The new label of the audience
      --no-input               Never prompt for input; fail if required input is missing
      --verbose                Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Update an audience for the hub assigned to the default profile

EXAMPLES
  $ workforce audiences update --id Q29udGVudEdlbmVyYXRpb25BdWRpZW5jZTox --label "New label"

  $ workforce audiences update --id Q29udGVudEdlbmVyYXRpb25BdWRpZW5jZTox --age-range-min 21 --age-range-max 35

  $ workforce audiences update --file ./audience.json
```

_See code: [src/commands/audiences/update/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/audiences/update/index.ts)_
