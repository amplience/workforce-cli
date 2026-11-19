`workforce flows`
=================

Manage content flows, inspect their runs and start runs through webhooks

* [`workforce flows create`](#workforce-flows-create)
* [`workforce flows delete`](#workforce-flows-delete)
* [`workforce flows disable`](#workforce-flows-disable)
* [`workforce flows duplicate`](#workforce-flows-duplicate)
* [`workforce flows enable`](#workforce-flows-enable)
* [`workforce flows export`](#workforce-flows-export)
* [`workforce flows get`](#workforce-flows-get)
* [`workforce flows import`](#workforce-flows-import)
* [`workforce flows list`](#workforce-flows-list)
* [`workforce flows runs export`](#workforce-flows-runs-export)
* [`workforce flows runs get`](#workforce-flows-runs-get)
* [`workforce flows runs list`](#workforce-flows-runs-list)
* [`workforce flows trigger webhooks`](#workforce-flows-trigger-webhooks)
* [`workforce flows update`](#workforce-flows-update)

## `workforce flows create`

Create a content flow for the hub assigned to the default profile

```
USAGE
  $ workforce flows create [--json] [--no-input] [--verbose] [-p <value>] [--description <value> | --file <value>]
    [--flow <value> | ] [-f] [--label <value> | ]

FLAGS
  -f, --force                Skip the confirmation prompt
  -p, --profile=<value>      Profile to use instead of the default profile
      --description=<value>  The description of the content flow
      --file=<value>         Path to a content flow JSON file (as produced by "flows get --json" or "flows export"), or
                             the raw contents
      --flow=<value>         The flow definition as an escaped JSON string, or a path to a file containing it
      --label=<value>        The label of the content flow
      --no-input             Never prompt for input; fail if required input is missing
      --verbose              Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Create a content flow for the hub assigned to the default profile

EXAMPLES
  $ workforce flows create --file ./flow.json

  $ workforce flows create --label "Product descriptions" --description "Generate product descriptions" --flow "<escaped flow JSON string>"
```

_See code: [src/commands/flows/create/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/create/index.ts)_

## `workforce flows delete`

Delete a content flow for the hub assigned to the default profile. An enabled flow is disabled before it is deleted.

```
USAGE
  $ workforce flows delete [--json] [--no-input] [--verbose] [-p <value>] [-f] [--id <value>]

FLAGS
  -f, --force            Skip the confirmation prompt
  -p, --profile=<value>  Profile to use instead of the default profile
      --id=<value>       The id of the content flow to delete
      --no-input         Never prompt for input; fail if required input is missing
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Delete a content flow for the hub assigned to the default profile. An enabled flow is disabled before it is deleted.

EXAMPLES
  $ workforce flows delete --id Q29udGVudEZsb3c6MzBjOTIxMGY=

  $ workforce flows delete --id Q29udGVudEZsb3c6MzBjOTIxMGY= --force
```

_See code: [src/commands/flows/delete/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/delete/index.ts)_

## `workforce flows disable`

Disable a content flow for the hub assigned to the default profile

```
USAGE
  $ workforce flows disable [--json] [--no-input] [--verbose] [-p <value>] [-f] [--id <value>]

FLAGS
  -f, --force            Skip the confirmation prompt
  -p, --profile=<value>  Profile to use instead of the default profile
      --id=<value>       The id of the content flow to disable
      --no-input         Never prompt for input; fail if required input is missing
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Disable a content flow for the hub assigned to the default profile

EXAMPLES
  $ workforce flows disable --id Q29udGVudEZsb3c6MzBjOTIxMGY=

  $ workforce flows disable --id Q29udGVudEZsb3c6MzBjOTIxMGY= --force
```

_See code: [src/commands/flows/disable/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/disable/index.ts)_

## `workforce flows duplicate`

Duplicate a content flow within the hub assigned to the default profile

```
USAGE
  $ workforce flows duplicate [--json] [--no-input] [--verbose] [-p <value>] [--description <value>] [-f] [--id
    <value>] [--label <value>]

FLAGS
  -f, --force                Skip the confirmation prompt
  -p, --profile=<value>      Profile to use instead of the default profile
      --description=<value>  The description of the new content flow (defaults to the original description)
      --id=<value>           The id of the content flow to duplicate
      --label=<value>        The label of the new content flow
      --no-input             Never prompt for input; fail if required input is missing
      --verbose              Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Duplicate a content flow within the hub assigned to the default profile

EXAMPLES
  $ workforce flows duplicate --id Q29udGVudEZsb3c6MzBjOTIxMGY=

  $ workforce flows duplicate --id Q29udGVudEZsb3c6MzBjOTIxMGY= --label "Product descriptions (copy)" --description "Generate product descriptions" --force
```

_See code: [src/commands/flows/duplicate/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/duplicate/index.ts)_

## `workforce flows enable`

Enable a content flow for the hub assigned to the default profile

```
USAGE
  $ workforce flows enable [--json] [--no-input] [--verbose] [-p <value>] [-f] [--id <value>]

FLAGS
  -f, --force            Skip the confirmation prompt
  -p, --profile=<value>  Profile to use instead of the default profile
      --id=<value>       The id of the content flow to enable
      --no-input         Never prompt for input; fail if required input is missing
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Enable a content flow for the hub assigned to the default profile

EXAMPLES
  $ workforce flows enable --id Q29udGVudEZsb3c6MzBjOTIxMGY=

  $ workforce flows enable --id Q29udGVudEZsb3c6MzBjOTIxMGY= --force
```

_See code: [src/commands/flows/enable/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/enable/index.ts)_

## `workforce flows export`

Export all content flows on the hub assigned to the default profile. Pass --with-dependencies to also export the entities each flow depends on. See docs/paradigms/import-export.md for details.

```
USAGE
  $ workforce flows export [--no-input] [--verbose] [-p <value>] [--dependencies-outdir <value>]
    [--with-dependencies] [--flow-id <value>] [--format ndjson|json | --json]

FLAGS
  -p, --profile=<value>              Profile to use instead of the default profile
      --dependencies-outdir=<value>  Directory to write dependencies to (required with --with-dependencies)
      --flow-id=<value>              Only export the content flow with this id
      --format=<option>              [default: ndjson] Output format
                                     <options: ndjson|json>
      --no-input                     Never prompt for input; fail if required input is missing
      --verbose                      Print the full stack trace when an unexpected error occurs
      --with-dependencies            Also export the entities each item depends on, into --dependencies-outdir

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Export all content flows on the hub assigned to the default profile. Pass --with-dependencies to also export the
  entities each flow depends on. See docs/paradigms/import-export.md for details.

EXAMPLES
  $ workforce flows export > flows.jsonl

  $ workforce flows export --flow-id Q29udGVudEZsb3c6MzBjOTIxMGY= > flows.jsonl

  $ workforce flows export --format json > flows.json

  $ workforce flows export --with-dependencies --dependencies-outdir ./deps > flows.jsonl
```

_See code: [src/commands/flows/export/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/export/index.ts)_

## `workforce flows get`

Get a content flow by id for the hub assigned to the default profile

```
USAGE
  $ workforce flows get [--json] [--no-input] [--verbose] [-p <value>] [--id <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile
      --id=<value>       The id of the content flow to fetch
      --no-input         Never prompt for input; fail if required input is missing
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Get a content flow by id for the hub assigned to the default profile

EXAMPLES
  $ workforce flows get --id Q29udGVudEZsb3c6MzBjOTIxMGY=

  $ workforce flows get --id Q29udGVudEZsb3c6MzBjOTIxMGY= --json > flow.json
```

_See code: [src/commands/flows/get/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/get/index.ts)_

## `workforce flows import`

Import content flows from a .json or .jsonl file into the hub assigned to the default profile. Dependency references (e.g. brands, extensions) are resolved by label against the target hub; pass --with-dependencies to also create or update them there from --dependencies-dir. See docs/paradigms/import-export.md, docs/paradigms/secrets.md and docs/paradigms/substitutions.md for details.

```
USAGE
  $ workforce flows import [--json] [--no-input] [--verbose] [-p <value>] [--backup] [--backup-dir <value>]
    [--dry-run] [--file <value>] [-f] [--log-file <value>] [--secrets-file <value>] [--substitutions-file <value>]
    [--substitutions-output <value>] [--dependencies-dir <value>] [--with-dependencies]

FLAGS
  -f, --force                         Skip the confirmation prompt
  -p, --profile=<value>               Profile to use instead of the default profile
      --[no-]backup                   Back up the entities this import would overwrite, and record every applied change,
                                      before importing
      --backup-dir=<value>            Directory to write the backup to, instead of the default
                                      ~/.amplience/workforce/backups location
      --dependencies-dir=<value>      Directory to read dependencies from (required)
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
      --with-dependencies             Also create or update each dependency in the target hub, from --dependencies-dir

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Import content flows from a .json or .jsonl file into the hub assigned to the default profile. Dependency references
  (e.g. brands, extensions) are resolved by label against the target hub; pass --with-dependencies to also create or
  update them there from --dependencies-dir. See docs/paradigms/import-export.md, docs/paradigms/secrets.md and
  docs/paradigms/substitutions.md for details.

EXAMPLES
  $ workforce flows import --file ./flows.jsonl --dependencies-dir ./deps

  $ workforce flows import --file ./flows.jsonl --dependencies-dir ./deps --dry-run

  $ workforce flows import --file ./flows.jsonl --dependencies-dir ./deps --secrets-file ./secrets.json

  $ workforce flows import --file ./flows.jsonl --with-dependencies --dependencies-dir ./deps --force

  $ workforce flows import --profile target-hub --file ./flows.jsonl --dependencies-dir ./deps
```

_See code: [src/commands/flows/import/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/import/index.ts)_

## `workforce flows list`

List content flows on the hub assigned to the default profile

```
USAGE
  $ workforce flows list [--json] [--no-input] [--verbose] [-p <value>] [--after <value>] [--before <value>]
    [--first <value>] [--last <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile
      --after=<value>    Fetch flows after this cursor
      --before=<value>   Fetch flows before this cursor
      --first=<value>    Number of flows to fetch from the start
      --last=<value>     Number of flows to fetch from the end
      --no-input         Never prompt for input; fail if required input is missing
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

## `workforce flows runs export`

Export all content flow runs on the hub assigned to the default profile

```
USAGE
  $ workforce flows runs export [--no-input] [--verbose] [-p <value>] [--flow-id <value>] [--format ndjson|json |
    --json] [--status <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile
      --flow-id=<value>  Only include runs of the content flow with this id
      --format=<option>  [default: ndjson] Output format
                         <options: ndjson|json>
      --no-input         Never prompt for input; fail if required input is missing
      --status=<value>   Only include runs with these statuses, as a comma-separated list (QUEUED, RUNNING, PAUSED,
                         COMPLETE, ABORTED, EXPIRED, FAILED). Runs are not filtered by status when omitted
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Export all content flow runs on the hub assigned to the default profile

EXAMPLES
  $ workforce flows runs export > runs.jsonl

  $ workforce flows runs export --format json > runs.json

  $ workforce flows runs export --status FAILED,ABORTED > failed-runs.jsonl

  $ workforce flows runs export --flow-id Q29udGVudEZsb3c6MzBjOTIxMGY= --status FAILED > failed-runs.jsonl
```

_See code: [src/commands/flows/runs/export/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/runs/export/index.ts)_

## `workforce flows runs get`

Get a content flow run by id for the hub assigned to the default profile

```
USAGE
  $ workforce flows runs get [--json] [--no-input] [--verbose] [-p <value>] [--id <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile
      --id=<value>       The id of the content flow run to fetch
      --no-input         Never prompt for input; fail if required input is missing
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Get a content flow run by id for the hub assigned to the default profile

EXAMPLES
  $ workforce flows runs get --id Q29udGVudEZsb3dSdW46MzBjOTIxMGY=

  $ workforce flows runs get --id Q29udGVudEZsb3dSdW46MzBjOTIxMGY= --json > run.json
```

_See code: [src/commands/flows/runs/get/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/runs/get/index.ts)_

## `workforce flows runs list`

List runs for content flows on the hub assigned to the default profile

```
USAGE
  $ workforce flows runs list [--json] [--no-input] [--verbose] [-p <value>] [--after <value>] [--before <value>]
    [--first <value>] [--last <value>] [--flow-id <value>] [--status <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile
      --after=<value>    Fetch runs after this cursor
      --before=<value>   Fetch runs before this cursor
      --first=<value>    Number of runs to fetch from the start
      --flow-id=<value>  Only include runs of the content flow with this id
      --last=<value>     Number of runs to fetch from the end
      --no-input         Never prompt for input; fail if required input is missing
      --status=<value>   Only include runs with these statuses, as a comma-separated list (QUEUED, RUNNING, PAUSED,
                         COMPLETE, ABORTED, EXPIRED, FAILED). Prompts when omitted in an interactive terminal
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

  $ workforce flows runs list --status FAILED,ABORTED

  $ workforce flows runs list --flow-id Q29udGVudEZsb3c6MzBjOTIxMGY= --status FAILED
```

_See code: [src/commands/flows/runs/list/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/runs/list/index.ts)_

## `workforce flows trigger webhooks`

Send each record of a .jsonl file, or each .json file in a folder, to a saved webhook that starts a flow run. A unique "amp:flow-cli:id" is added to every payload and used to find the flow run each webhook starts. Requests are sent one at a time, kept within the saved hourly limit for the webhook, and back off when the webhook responds with 429. No more webhooks are sent while the maximum number of runs started by this command are still active. Not suitable for flows with human reviews. A record of the progress of each payload is kept in the state directory, so a run that is interrupted can be resumed by running the same command again. Pass --collect-output to also write the output of completed runs, with the correlation id and the line or file each came from, to the run directory, in the shape of the input: output.jsonl for a .jsonl file, an output folder with a file per payload file for a folder of .json files. Your own files are never changed or moved. See docs/user-guides/trigger-flows-in-bulk.md for details.

```
USAGE
  $ workforce flows trigger webhooks [--no-input] [--verbose] [-p <value>] [--collect-output <value>...] [--dry-run]
    [--log-file <value>] [--match-timeout <value>] [--max-concurrency <value>] [--name <value>] [--payloads <value>]
    [--restart | --resume] [--state-dir <value>]

FLAGS
  -p, --profile=<value>            Profile to use instead of the default profile
      --collect-output=<value>...  Collect the output of completed runs: the last of the final 5 events of a run whose
                                   input is named this (inMessages.in.name, the name set on the flow action) is
                                   collected, if its output is JSON. The output is written to the run directory in the
                                   shape of the input: a .jsonl file gives output.jsonl, a folder of .json files gives
                                   an output folder with a file of the same name for each. Can be passed more than once.
      --dry-run                    Do everything except send the webhooks: check the webhook and payloads and show what
                                   would be sent. Run state is not changed.
      --log-file=<value>           Append the action log to this file, in addition to writing it to stderr
      --match-timeout=<value>      [default: 10] Minutes to wait for a sent webhook to start a run before counting the
                                   payload as failed
      --max-concurrency=<value>    [default: 10] Maximum number of runs started by this command that may be active at
                                   once
      --name=<value>               Name of a saved webhook (see "profiles webhooks add") or its id
      --no-input                   Never prompt for input; fail if required input is missing
      --payloads=<value>           Path to a .jsonl file, or a folder of .json files, whose contents are sent as webhook
                                   payloads
      --restart                    Do not resume a previous run of these payloads: archive it and send everything again
                                   from the start
      --resume                     Resume a previous run of these payloads without asking, sending only what is left
      --state-dir=<value>          Directory to keep run state in, instead of the default ~/.amplience/workforce. Holds
                                   the in-progress, completed and failed payloads and a state file for each one.
      --verbose                    Print the full stack trace when an unexpected error occurs

DESCRIPTION
  Send each record of a .jsonl file, or each .json file in a folder, to a saved webhook that starts a flow run. A unique
  "amp:flow-cli:id" is added to every payload and used to find the flow run each webhook starts. Requests are sent one
  at a time, kept within the saved hourly limit for the webhook, and back off when the webhook responds with 429. No
  more webhooks are sent while the maximum number of runs started by this command are still active. Not suitable for
  flows with human reviews. A record of the progress of each payload is kept in the state directory, so a run that is
  interrupted can be resumed by running the same command again. Pass --collect-output to also write the output of
  completed runs, with the correlation id and the line or file each came from, to the run directory, in the shape of the
  input: output.jsonl for a .jsonl file, an output folder with a file per payload file for a folder of .json files. Your
  own files are never changed or moved. See docs/user-guides/trigger-flows-in-bulk.md for details.

EXAMPLES
  $ workforce flows trigger webhooks --name orders --payloads ./payloads.jsonl

  $ workforce flows trigger webhooks --name orders --payloads ./payloads

  $ workforce flows trigger webhooks --name orders --payloads ./payloads.jsonl --max-concurrency 3 --match-timeout 5

  $ workforce flows trigger webhooks --name orders --payloads ./payloads.jsonl --resume

  $ workforce flows trigger webhooks --name orders --payloads ./payloads.jsonl --restart

  $ workforce flows trigger webhooks --name orders --payloads ./payloads.jsonl --log-file ./trigger.log

  $ workforce flows trigger webhooks --name orders --payloads ./payloads.jsonl --dry-run

  $ workforce flows trigger webhooks --name orders --payloads ./payloads.jsonl --collect-output "Product description"
```

_See code: [src/commands/flows/trigger/webhooks/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/flows/trigger/webhooks/index.ts)_

## `workforce flows update`

Update a content flow for the hub assigned to the default profile

```
USAGE
  $ workforce flows update [--json] [--no-input] [--verbose] [-p <value>] [--file <value> | --id <value> | --label
    <value> | --description <value> | --flow <value>] [-f]

FLAGS
  -f, --force                Skip the confirmation prompt
  -p, --profile=<value>      Profile to use instead of the default profile
      --description=<value>  The new description of the content flow
      --file=<value>         Path to a content flow JSON file (as produced by "flows get --json" or "flows export"), or
                             the raw contents, to update from instead of the other flags
      --flow=<value>         The new flow definition as an escaped JSON string, or a path to a file containing it
      --id=<value>           The id of the content flow to update
      --label=<value>        The new label of the content flow
      --no-input             Never prompt for input; fail if required input is missing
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
