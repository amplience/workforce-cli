# `workforce flows`

Inspect content flows and their runs

- [`workforce flows create`](#workforce-flows-create)
- [`workforce flows delete`](#workforce-flows-delete)
- [`workforce flows export`](#workforce-flows-export)
- [`workforce flows get`](#workforce-flows-get)
- [`workforce flows import`](#workforce-flows-import)
- [`workforce flows list`](#workforce-flows-list)
- [`workforce flows run`](#workforce-flows-run)
- [`workforce flows runs get`](#workforce-flows-runs-get)
- [`workforce flows runs list`](#workforce-flows-runs-list)
- [`workforce flows update`](#workforce-flows-update)

## `workforce flows create`

Create a content flow for the hub assigned to the default profile

```
USAGE
  $ workforce flows create [--json] [--verbose] [--profile <value>] [-d <value> | -F <value>] [-f <value> | ]
    [--force] [-l <value> | ]

FLAGS
  -F, --file=<value>         Path to an exported flow JSON file containing the label, description and flow
  -d, --description=<value>  The description of the content flow
  -f, --flow=<value>         The flow definition as an escaped JSON string, or a path to a file containing it
  -l, --label=<value>        The label of the content flow
      --force                Skip the confirmation prompt
      --profile=<value>      Profile to use instead of the default profile
      --verbose              Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Create a content flow for the hub assigned to the default profile

EXAMPLES
  $ workforce flows create --file ./exported-flow.json

  $ workforce flows create --label "The Label" --description "The description" --flow "<escaped flow JSON string>"
```

_See code: [src/commands/flows/create/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/create/index.ts)_

## `workforce flows delete`

Delete a content flow for the hub assigned to the default profile

```
USAGE
  $ workforce flows delete [--json] [--verbose] [--profile <value>] [--force] [-i <value>]

FLAGS
  -i, --id=<value>       The id of the content flow to delete
      --force            Skip the confirmation prompt
      --profile=<value>  Profile to use instead of the default profile
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Delete a content flow for the hub assigned to the default profile

EXAMPLES
  $ workforce flows delete --id Q29udGVudEZsb3c6MzBjOTIxMGY=

  $ workforce flows delete --id Q29udGVudEZsb3c6MzBjOTIxMGY= --force
```

_See code: [src/commands/flows/delete/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/delete/index.ts)_

## `workforce flows export`

Export all content flows on the hub assigned to the default profile. Pass --with-dependencies to also export the entities each flow depends on. See docs/paradigms/import-export.md for details.

```
USAGE
  $ workforce flows export [--verbose] [--profile <value>] [--dependencies-outdir <value>] [--with-dependencies]
    [--flow-id <value>] [--output ndjson|json | --json]

FLAGS
  --dependencies-outdir=<value>  Directory to write dependencies to (required with --with-dependencies)
  --flow-id=<value>              Export a flow by ID
  --output=<option>              [default: ndjson] Output format
                                 <options: ndjson|json>
  --profile=<value>              Profile to use instead of the default profile
  --verbose                      Print the full stack trace when an unexpected error occurs
  --with-dependencies            Also export the entities each item depends on, into --dependencies-outdir

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Export all content flows on the hub assigned to the default profile. Pass --with-dependencies to also export the
  entities each flow depends on. See docs/paradigms/import-export.md for details.

EXAMPLES
  $ workforce flows export

  $ workforce flows export --output json

  $ workforce flows export > export.jsonl

  $ workforce flows export --flow-id Q29udGVudEZsb3c6MzBjOTIxMGY= > export.jsonl

  $ workforce flows export --output json > export.json

  $ workforce flows export --with-dependencies --dependencies-outdir ./deps > export.jsonl
```

_See code: [src/commands/flows/export/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/export/index.ts)_

## `workforce flows get`

Get a content flow by id for the hub assigned to the default profile

```
USAGE
  $ workforce flows get [--json] [--verbose] [--profile <value>] [-i <value>]

FLAGS
  -i, --id=<value>       The id of the content flow to fetch
      --profile=<value>  Profile to use instead of the default profile
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Get a content flow by id for the hub assigned to the default profile

EXAMPLES
  $ workforce flows get --id Q29udGVudEZsb3c6MzBjOTIxMGY=
```

_See code: [src/commands/flows/get/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/get/index.ts)_

## `workforce flows import`

Import content flows from a .json or .jsonl file into the hub assigned to the default profile. Pass --with-dependencies to also import the entities each flow depends on. See docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.

```
USAGE
  $ workforce flows import --log-file <value> [--json] [--verbose] [--profile <value>] [--backup] [--backup-dir
    <value>] [--dry-run] [-F <value>] [-f] [--secrets-file <value>] [--substitutions-file <value>]
    [--substitutions-output <value>] [--dependencies-dir <value>] [--with-dependencies]

FLAGS
  -F, --file=<value>                  Path to a .json or .jsonl file, or the raw file contents, to import
  -f, --force                         Skip the confirmation prompt
      --[no-]backup                   Back up the entities this import would overwrite, and record every applied change,
                                      before importing
      --backup-dir=<value>            Directory to write the backup to, instead of the default
                                      ~/.amplience/workforce/backups location
      --dependencies-dir=<value>      Directory to read flow dependencies from (required with --with-dependencies)
      --dry-run                       Preview the changes without applying them
      --log-file=<value>              (required) Append the action log to this file, in addition to writing it to stderr
      --profile=<value>               Profile to use instead of the default profile
      --secrets-file=<value>          Path to a JSON file mapping placeholder tokens to real secret values
      --substitutions-file=<value>    Path to a JSON file mapping arbitrary strings to their replacement values
      --substitutions-output=<value>  Write the substituted (but not secret-replaced) import contents to this directory,
                                      including any --dependencies-dir files when --with-dependencies is used. Requires
                                      --dry-run
      --verbose                       Print the full stack trace when an unexpected error occurs
      --with-dependencies             Also import the entities each flow depends on, from --dependencies-dir

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Import content flows from a .json or .jsonl file into the hub assigned to the default profile. Pass
  --with-dependencies to also import the entities each flow depends on. See docs/paradigms/import-export.md and
  docs/paradigms/substitutions.md for details.

EXAMPLES
  $ workforce flows import --file ./export.jsonl --log-file ./import.log

  $ workforce flows import --file ./export.json --log-file ./import.log

  $ workforce flows import --file ./export.jsonl --dry-run --log-file ./import.log

  $ workforce flows import --file ./flows.jsonl --with-dependencies --dependencies-dir ./deps --log-file ./import.log
```

_See code: [src/commands/flows/import/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/import/index.ts)_

## `workforce flows list`

List content flows on the hub assigned to the default profile

```
USAGE
  $ workforce flows list [--json] [--verbose] [--profile <value>] [--after <value>] [--before <value>] [--first
    <value>] [--last <value>]

FLAGS
  --after=<value>    Fetch flows after this cursor
  --before=<value>   Fetch flows before this cursor
  --first=<value>    Number of flows to fetch from the start
  --last=<value>     Number of flows to fetch from the end
  --profile=<value>  Profile to use instead of the default profile
  --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List content flows on the hub assigned to the default profile

EXAMPLES
  $ workforce flows list

  $ workforce flows list --first 10

  $ workforce flows list --first 10 --after Y3Vyc29yOjEw

  $ workforce flows list --last 10 --before Y3Vyc29yOjEw
```

_See code: [src/commands/flows/list/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/list/index.ts)_

## `workforce flows run`

Trigger a content flow run, or bulk-trigger many from a CSV, on the hub assigned to the default profile

```
USAGE
  $ workforce flows run [--json] [--verbose] [--profile <value>] [--concurrency <value>] [--flow-id <value> |
    --source <value>] [--force] [--input <value> | ] [--label <value> | ] [--output <value>] [--wait]

FLAGS
  --concurrency=<value>  [default: 5] Number of flow runs to trigger concurrently when using --source
  --flow-id=<value>      The id of a single content flow to run
  --force                Skip the confirmation prompt
  --input=<value>        The input for the flow run: literal text/JSON, a file path, or "-" for stdin
  --label=<value>        A label for the run
  --output=<value>       Path to write the results CSV to (required when using --source)
  --profile=<value>      Profile to use instead of the default profile
  --source=<value>       Path to a CSV file (or the raw contents) listing the flow ids and inputs to run in bulk
  --verbose              Print the full stack trace when an unexpected error occurs
  --[no-]wait            Wait for the run to finish and report its progress. Defaults to on when running
                         interactively, off otherwise

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Trigger a content flow run, or bulk-trigger many from a CSV, on the hub assigned to the default profile

EXAMPLES
  $ workforce flows run --flow-id <flow-id> --input '{"foo":"bar"}'

  $ workforce flows run --flow-id <flow-id> --input ./payload.json

  $ workforce flows run --source ./runs.csv --output ./results.csv

  $ workforce flows run --source ./runs.csv --output ./results.csv --concurrency 10
```

_See code: [src/commands/flows/run/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.0/src/commands/flows/run/index.ts)_

## `workforce flows runs get`

Get a content flow run by id for the hub assigned to the default profile

```
USAGE
  $ workforce flows runs get [--json] [--verbose] [--profile <value>] [-i <value>]

FLAGS
  -i, --id=<value>       The id of the content flow run to fetch
      --profile=<value>  Profile to use instead of the default profile
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Get a content flow run by id for the hub assigned to the default profile

EXAMPLES
  $ workforce flows runs get --id Q29udGVudEZsb3dSdW46MzBjOTIxMGY=
```

_See code: [src/commands/flows/runs/get/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/runs/get/index.ts)_

## `workforce flows runs list`

List runs for content flows on the hub assigned to the default profile

```
USAGE
  $ workforce flows runs list [--json] [--verbose] [--profile <value>] [--after <value>] [--before <value>] [--first
    <value>] [--last <value>]

FLAGS
  --after=<value>    Fetch runs after this cursor
  --before=<value>   Fetch runs before this cursor
  --first=<value>    Number of runs to fetch from the start
  --last=<value>     Number of runs to fetch from the end
  --profile=<value>  Profile to use instead of the default profile
  --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List runs for content flows on the hub assigned to the default profile

EXAMPLES
  $ workforce flows runs list

  $ workforce flows runs list --first 10

  $ workforce flows runs list --first 10 --after Y3Vyc29yOjEw

  $ workforce flows runs list --last 10 --before Y3Vyc29yOjEw
```

_See code: [src/commands/flows/runs/list/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/runs/list/index.ts)_

## `workforce flows update`

Update a content flow for the hub assigned to the default profile

```
USAGE
  $ workforce flows update [--json] [--verbose] [--profile <value>] [-F <value> | -i <value> | -l <value> | -d
    <value> | -f <value>] [--force]

FLAGS
  -F, --file=<value>         Path to a JSON file containing the flow data to update, instead of passing the other flags
  -d, --description=<value>  The new description of the content flow
  -f, --flow=<value>         The new flow definition as an escaped JSON string, or a path to a file containing it
  -i, --id=<value>           The id of the content flow to update
  -l, --label=<value>        The new label of the content flow
      --force                Skip the confirmation prompt
      --profile=<value>      Profile to use instead of the default profile
      --verbose              Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Update a content flow for the hub assigned to the default profile

EXAMPLES
  $ workforce flows update --id Q29udGVudEZsb3c6MzBjOTIxMGY= --label "New label"

  $ workforce flows update --id Q29udGVudEZsb3c6MzBjOTIxMGY=

  $ workforce flows update --file ./flow.json
```

_See code: [src/commands/flows/update/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/update/index.ts)_
