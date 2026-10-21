`workforce webhooks`
====================

Manage webhooks that notify external systems of hub events

* [`workforce webhooks create`](#workforce-webhooks-create)
* [`workforce webhooks delete`](#workforce-webhooks-delete)
* [`workforce webhooks export`](#workforce-webhooks-export)
* [`workforce webhooks get`](#workforce-webhooks-get)
* [`workforce webhooks import`](#workforce-webhooks-import)
* [`workforce webhooks list`](#workforce-webhooks-list)
* [`workforce webhooks update`](#workforce-webhooks-update)

## `workforce webhooks create`

Create a webhook on the hub assigned to the default profile

```
USAGE
  $ workforce webhooks create [--json] [--verbose] [--profile <value>] [-F <value> | -l <value> | -s <value> |
    --security-type hmac|none | --hmac-header <value> | --hmac-algorithm SHA1|SHA256|SHA512 | --hmac-encoding
    BASE64|HEX] [--force]

FLAGS
  -F, --file=<value>             Path to a JSON file (or the raw contents) containing label, schema and security,
                                 instead of passing the other flags. The webhook secret must still be provided
                                 interactively unless included directly in the file
  -l, --label=<value>            The label of the webhook
  -s, --schema=<value>           Path to a JSON file (or the raw JSON) containing the webhook payload schema
      --force                    Skip the confirmation prompt
      --hmac-algorithm=<option>  The HMAC algorithm used to sign the webhook payload
                                 <options: SHA1|SHA256|SHA512>
      --hmac-encoding=<option>   The encoding of the HMAC digest
                                 <options: BASE64|HEX>
      --hmac-header=<value>      The HTTP header used to send the HMAC signature
      --profile=<value>          Profile to use instead of the default profile
      --security-type=<option>   The type of security for the webhook
                                 <options: hmac|none>
      --verbose                  Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Create a webhook on the hub assigned to the default profile

EXAMPLES
  $ workforce webhooks create --file ./exported-webhook.json

  $ workforce webhooks create --label "Order created" --schema ./schema.json --security-type none

  $ workforce webhooks create --label "Order created" --schema ./schema.json --security-type hmac --hmac-header X-Amplience-Signature --hmac-algorithm SHA256 --hmac-encoding HEX
```

_See code: [src/commands/webhooks/create/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/webhooks/create/index.ts)_

## `workforce webhooks delete`

Delete a webhook on the hub assigned to the default profile

```
USAGE
  $ workforce webhooks delete [--json] [--verbose] [--profile <value>] [--force] [-i <value>]

FLAGS
  -i, --id=<value>       The id of the webhook to delete
      --force            Skip the confirmation prompt
      --profile=<value>  Profile to use instead of the default profile
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Delete a webhook on the hub assigned to the default profile

EXAMPLES
  $ workforce webhooks delete --id V2ViaG9va0xpc3RlbmVyOjMwZmI=

  $ workforce webhooks delete --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --force
```

_See code: [src/commands/webhooks/delete/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/webhooks/delete/index.ts)_

## `workforce webhooks export`

Export all webhooks on the hub assigned to the default profile

```
USAGE
  $ workforce webhooks export [--verbose] [--profile <value>] [--output ndjson|json | --json]

FLAGS
  --output=<option>  [default: ndjson] Output format
                     <options: ndjson|json>
  --profile=<value>  Profile to use instead of the default profile
  --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Export all webhooks on the hub assigned to the default profile

EXAMPLES
  $ workforce webhooks export

  $ workforce webhooks export --output json

  $ workforce webhooks export > export.jsonl

  $ workforce webhooks export --output json > export.json
```

_See code: [src/commands/webhooks/export/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/webhooks/export/index.ts)_

## `workforce webhooks get`

Get a webhook by id for the hub assigned to the default profile

```
USAGE
  $ workforce webhooks get [--json] [--verbose] [--profile <value>] [-i <value>]

FLAGS
  -i, --id=<value>       The id of the webhook to fetch
      --profile=<value>  Profile to use instead of the default profile
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Get a webhook by id for the hub assigned to the default profile

EXAMPLES
  $ workforce webhooks get --id V2ViaG9va0xpc3RlbmVyOjMwZmI=

  $ workforce webhooks get --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --json > webhook.json
```

_See code: [src/commands/webhooks/get/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/webhooks/get/index.ts)_

## `workforce webhooks import`

Import webhooks from a .json or .jsonl file into the hub assigned to the default profile. See docs/paradigms/import-export.md, docs/paradigms/secrets.md and docs/paradigms/substitutions.md for details.

```
USAGE
  $ workforce webhooks import [--json] [--verbose] [--profile <value>] [--backup] [--backup-dir <value>] [--dry-run]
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
  Import webhooks from a .json or .jsonl file into the hub assigned to the default profile. See
  docs/paradigms/import-export.md, docs/paradigms/secrets.md and docs/paradigms/substitutions.md for details.

EXAMPLES
  $ workforce webhooks import --file ./export.jsonl --log-file ./import.log

  $ workforce webhooks import --file ./export.json --log-file ./import.log

  $ workforce webhooks import --file ./export.jsonl --log-file ./import.log --dry-run

  $ workforce webhooks import --file ./export.jsonl --log-file ./import.log --force
```

_See code: [src/commands/webhooks/import/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/webhooks/import/index.ts)_

## `workforce webhooks list`

List webhooks on the hub assigned to the default profile

```
USAGE
  $ workforce webhooks list [--json] [--verbose] [--profile <value>] [--after <value>] [--before <value>] [--first
    <value>] [--last <value>]

FLAGS
  --after=<value>    Fetch webhooks after this cursor
  --before=<value>   Fetch webhooks before this cursor
  --first=<value>    Number of webhooks to fetch from the start
  --last=<value>     Number of webhooks to fetch from the end
  --profile=<value>  Profile to use instead of the default profile
  --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List webhooks on the hub assigned to the default profile

EXAMPLES
  $ workforce webhooks list

  $ workforce webhooks list --first 10

  $ workforce webhooks list --first 10 --after Y3Vyc29yOjEw

  $ workforce webhooks list --last 10 --before Y3Vyc29yOjEw
```

_See code: [src/commands/webhooks/list/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/webhooks/list/index.ts)_

## `workforce webhooks update`

Update a webhook on the hub assigned to the default profile

```
USAGE
  $ workforce webhooks update [--json] [--verbose] [--profile <value>] [-F <value> | -i <value> | -l <value> | -s
    <value> | --security-type hmac|none | --hmac-header <value> | --hmac-algorithm SHA1|SHA256|SHA512 | --hmac-encoding
    BASE64|HEX] [--force]

FLAGS
  -F, --file=<value>             Path to a JSON file (or the raw contents) containing the webhook data to update,
                                 instead of passing the other flags
  -i, --id=<value>               The id of the webhook to update
  -l, --label=<value>            The new label of the webhook
  -s, --schema=<value>           Path to a JSON file (or the raw JSON) containing the new webhook payload schema
      --force                    Skip the confirmation prompt
      --hmac-algorithm=<option>  The new HMAC algorithm used to sign the webhook payload
                                 <options: SHA1|SHA256|SHA512>
      --hmac-encoding=<option>   The new encoding of the HMAC digest
                                 <options: BASE64|HEX>
      --hmac-header=<value>      The new HTTP header used to send the HMAC signature
      --profile=<value>          Profile to use instead of the default profile
      --security-type=<option>   The new type of security for the webhook. For "hmac", only the fields provided via
                                 --hmac-* are changed; the rest are left as-is
                                 <options: hmac|none>
      --verbose                  Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Update a webhook on the hub assigned to the default profile

EXAMPLES
  $ workforce webhooks update --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --label "New label"

  $ workforce webhooks update --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --schema ./schema.json

  $ workforce webhooks update --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --security-type hmac --hmac-header X-New-Header

  $ workforce webhooks update --file ./webhook.json
```

_See code: [src/commands/webhooks/update/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/webhooks/update/index.ts)_
