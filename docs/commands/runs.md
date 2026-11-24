`workforce runs`
================

Inspect and export content flow runs.

* [`workforce runs export`](#workforce-runs-export)
* [`workforce runs get`](#workforce-runs-get)
* [`workforce runs list`](#workforce-runs-list)

## `workforce runs export`

Export all content flow runs on the hub assigned to the default profile.

```
USAGE
  $ workforce runs export [--no-input] [--verbose] [-p <value>] [--flow-id <value>] [--format ndjson|json |
    --json] [--status <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile.
      --flow-id=<value>  Only include runs of the content flow with this id.
      --format=<option>  [default: ndjson] Output format.
                         <options: ndjson|json>
      --no-input         Never prompt for input; fail if required input is missing.
      --status=<value>   Only include runs with these statuses, as a comma-separated list (QUEUED, RUNNING, PAUSED,
                         COMPLETE, ABORTED, EXPIRED, FAILED). Runs are not filtered by status when omitted.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Export all content flow runs on the hub assigned to the default profile.

EXAMPLES
  $ workforce runs export > runs.jsonl

  $ workforce runs export --format json > runs.json

  $ workforce runs export --status FAILED,ABORTED > failed-runs.jsonl

  $ workforce runs export --flow-id Q29udGVudEZsb3c6MzBjOTIxMGY= --status FAILED > failed-runs.jsonl
```

_See code: [src/commands/runs/export/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/runs/export/index.ts)_

## `workforce runs get`

Get a content flow run by id on the hub assigned to the default profile.

```
USAGE
  $ workforce runs get [--json] [--no-input] [--verbose] [-p <value>] [--id <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile.
      --id=<value>       The id of the content flow run to fetch.
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Get a content flow run by id on the hub assigned to the default profile.

EXAMPLES
  $ workforce runs get --id Q29udGVudEZsb3dSdW46MzBjOTIxMGY=

  $ workforce runs get --id Q29udGVudEZsb3dSdW46MzBjOTIxMGY= --json > run.json
```

_See code: [src/commands/runs/get/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/runs/get/index.ts)_

## `workforce runs list`

List runs for content flows on the hub assigned to the default profile.

```
USAGE
  $ workforce runs list [--json] [--no-input] [--verbose] [-p <value>] [--after <value>] [--before <value>]
    [--first <value>] [--last <value>] [--flow-id <value>] [--status <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile.
      --after=<value>    Fetch runs after this cursor.
      --before=<value>   Fetch runs before this cursor.
      --first=<value>    Number of runs to fetch from the start.
      --flow-id=<value>  Only include runs of the content flow with this id.
      --last=<value>     Number of runs to fetch from the end.
      --no-input         Never prompt for input; fail if required input is missing.
      --status=<value>   Only include runs with these statuses, as a comma-separated list (QUEUED, RUNNING, PAUSED,
                         COMPLETE, ABORTED, EXPIRED, FAILED). Prompts when omitted in an interactive terminal.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List runs for content flows on the hub assigned to the default profile.

EXAMPLES
  $ workforce runs list

  $ workforce runs list --first 10

  $ workforce runs list --first 10 --after Y3Vyc29yOjEw

  $ workforce runs list --last 10 --before Y3Vyc29yOjEw

  $ workforce runs list --status FAILED,ABORTED

  $ workforce runs list --flow-id Q29udGVudEZsb3c6MzBjOTIxMGY= --status FAILED
```

_See code: [src/commands/runs/list/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/runs/list/index.ts)_
