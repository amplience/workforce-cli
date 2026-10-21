`workforce audiences`
=====================

Manage content generation audiences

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
  $ workforce audiences create [--json] [--verbose] [--profile <value>] [--age-range-max <value> | -F <value>]
    [--age-range-min <value> | ] [-d <value> | ] [--force] [-g <value> | ] [-l <value> | ]

FLAGS
  -F, --file=<value>           Path to an audience JSON file (as produced by "audiences list --json" or "audiences
                               export"), or the raw contents
  -d, --description=<value>    The description of the audience
  -g, --gender=<value>         The gender of the audience
  -l, --label=<value>          The label of the audience
      --age-range-max=<value>  The maximum age of the audience
      --age-range-min=<value>  The minimum age of the audience
      --force                  Skip the confirmation prompt
      --profile=<value>        Profile to use instead of the default profile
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
  $ workforce audiences delete [--json] [--verbose] [--profile <value>] [--force] [-i <value>]

FLAGS
  -i, --id=<value>       The id of the audience to delete
      --force            Skip the confirmation prompt
      --profile=<value>  Profile to use instead of the default profile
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
  $ workforce audiences export [--verbose] [--profile <value>] [--output ndjson|json | --json]

FLAGS
  --output=<option>  [default: ndjson] Output format
                     <options: ndjson|json>
  --profile=<value>  Profile to use instead of the default profile
  --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Export all audiences on the hub assigned to the default profile

EXAMPLES
  $ workforce audiences export

  $ workforce audiences export --output json

  $ workforce audiences export > export.jsonl

  $ workforce audiences export --output json > export.json
```

_See code: [src/commands/audiences/export/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/audiences/export/index.ts)_

## `workforce audiences import`

Import audiences from a .json or .jsonl file into the hub assigned to the default profile. See docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.

```
USAGE
  $ workforce audiences import [--json] [--verbose] [--profile <value>] [--backup] [--backup-dir <value>] [--dry-run]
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
  Import audiences from a .json or .jsonl file into the hub assigned to the default profile. See
  docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.

EXAMPLES
  $ workforce audiences import --file ./export.jsonl

  $ workforce audiences import --file ./export.jsonl --dry-run

  $ workforce audiences import --file ./export.jsonl --force

  $ workforce audiences import --file ./export.jsonl --log-file ./import.log 2> import.log
```

_See code: [src/commands/audiences/import/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/audiences/import/index.ts)_

## `workforce audiences list`

List audiences on the hub assigned to the default profile

```
USAGE
  $ workforce audiences list [--json] [--verbose] [--profile <value>] [--after <value>] [--before <value>] [--first
    <value>] [--last <value>]

FLAGS
  --after=<value>    Fetch audiences after this cursor
  --before=<value>   Fetch audiences before this cursor
  --first=<value>    Number of audiences to fetch from the start
  --last=<value>     Number of audiences to fetch from the end
  --profile=<value>  Profile to use instead of the default profile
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
  $ workforce audiences update [--json] [--verbose] [--profile <value>] [-F <value> | --age-range-max <value> |
    --age-range-min <value> | -d <value> | -g <value> | -i <value> | -l <value>] [--force]

FLAGS
  -F, --file=<value>           Path to an audience JSON file (or the raw contents) containing the audience data to
                               update, instead of passing the other flags
  -d, --description=<value>    The new description of the audience
  -g, --gender=<value>         The new gender of the audience
  -i, --id=<value>             The id of the audience to update
  -l, --label=<value>          The new label of the audience
      --age-range-max=<value>  The new maximum age of the audience
      --age-range-min=<value>  The new minimum age of the audience
      --force                  Skip the confirmation prompt
      --profile=<value>        Profile to use instead of the default profile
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
