`workforce webhooks`
====================

Manage webhooks that notify external systems of hub events.

* [`workforce webhooks create`](#workforce-webhooks-create)
* [`workforce webhooks delete`](#workforce-webhooks-delete)
* [`workforce webhooks export`](#workforce-webhooks-export)
* [`workforce webhooks get`](#workforce-webhooks-get)
* [`workforce webhooks import`](#workforce-webhooks-import)
* [`workforce webhooks list`](#workforce-webhooks-list)
* [`workforce webhooks update`](#workforce-webhooks-update)

## `workforce webhooks create`

Create a webhook on the hub assigned to the default profile.

```
USAGE
  $ workforce webhooks create [--json] [--no-input] [--verbose] [-p <value>] [--file <value> | --label <value> |
    --schema <value> | --security-type hmac|none | --hmac-header <value> | --hmac-algorithm SHA1|SHA256|SHA512 |
    --hmac-encoding BASE64|HEX] [-f] [--secret-file <value>]

FLAGS
  -f, --force                    Skip the confirmation prompt.
  -p, --profile=<value>          Profile to use instead of the default profile.
      --file=<value>             Path to a webhook JSON file (as produced by "webhooks get --json" or "webhooks
                                 export"), or the raw contents. For HMAC webhooks without a real secret in the file,
                                 pass --secret-file or enter it when prompted.
      --hmac-algorithm=<option>  The HMAC algorithm used to sign the webhook payload.
                                 <options: SHA1|SHA256|SHA512>
      --hmac-encoding=<option>   The encoding of the HMAC digest.
                                 <options: BASE64|HEX>
      --hmac-header=<value>      The HTTP header used to send the HMAC signature.
      --label=<value>            The label of the webhook.
      --no-input                 Never prompt for input; fail if required input is missing.
      --schema=<value>           Path to a JSON file (or the raw JSON) containing the webhook payload schema.
      --secret-file=<value>      Path to a plain-text file containing the webhook signing secret (not JSON), or "-" to
                                 read it from stdin. With --file, overrides the secret in the file. See
                                 https://github.com/amplience/workforce-cli/blob/main/docs/user-guides/supply-secrets.md
                                 #webhook-secret-file for the format.
      --security-type=<option>   The type of security for the webhook.
                                 <options: hmac|none>
      --verbose                  Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Create a webhook on the hub assigned to the default profile.

EXAMPLES
  $ workforce webhooks create --file ./webhook.json

  $ workforce webhooks create --file ./webhook.json --secret-file ./secret.txt

  $ workforce webhooks create --label "Order created" --schema ./schema.json --security-type none

  $ workforce webhooks create --label "Order created" --schema ./schema.json --security-type hmac --hmac-header X-Amplience-Signature --hmac-algorithm SHA256 --hmac-encoding HEX --secret-file ./secret.txt
```

_See code: [src/commands/webhooks/create/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/webhooks/create/index.ts)_

## `workforce webhooks delete`

Delete a webhook on the hub assigned to the default profile.

```
USAGE
  $ workforce webhooks delete [--json] [--no-input] [--verbose] [-p <value>] [-f] [--id <value>]

FLAGS
  -f, --force            Skip the confirmation prompt.
  -p, --profile=<value>  Profile to use instead of the default profile.
      --id=<value>       The id of the webhook to delete.
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Delete a webhook on the hub assigned to the default profile.

EXAMPLES
  $ workforce webhooks delete --id V2ViaG9va0xpc3RlbmVyOjMwZmI=

  $ workforce webhooks delete --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --force
```

_See code: [src/commands/webhooks/delete/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/webhooks/delete/index.ts)_

## `workforce webhooks export`

Export all webhooks on the hub assigned to the default profile. The HMAC secret of each webhook is replaced with a placeholder.

```
USAGE
  $ workforce webhooks export [--no-input] [--verbose] [-p <value>] [--format ndjson|json | --json]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile.
      --format=<option>  [default: ndjson] Output format.
                         <options: ndjson|json>
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Export all webhooks on the hub assigned to the default profile. The HMAC secret of each webhook is replaced with a
  placeholder.

EXAMPLES
  $ workforce webhooks export > webhooks.jsonl

  $ workforce webhooks export --format json > webhooks.json
```

_See code: [src/commands/webhooks/export/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/webhooks/export/index.ts)_

## `workforce webhooks get`

Get a webhook by id on the hub assigned to the default profile.

```
USAGE
  $ workforce webhooks get [--json] [--no-input] [--verbose] [-p <value>] [--id <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile.
      --id=<value>       The id of the webhook to fetch.
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Get a webhook by id on the hub assigned to the default profile.

EXAMPLES
  $ workforce webhooks get --id V2ViaG9va0xpc3RlbmVyOjMwZmI=

  $ workforce webhooks get --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --json > webhook.json
```

_See code: [src/commands/webhooks/get/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/webhooks/get/index.ts)_

## `workforce webhooks import`

Import webhooks from a .json or .jsonl file into the hub assigned to the default profile.

```
USAGE
  $ workforce webhooks import [--json] [--no-input] [--verbose] [-p <value>] [--backup] [--backup-dir <value>]
    [--dry-run] [--file <value>] [-f] [--log-file <value>] [--secrets-file <value>] [--substitutions-file <value>]
    [--substitutions-output <value>]

FLAGS
  -f, --force                         Skip the confirmation prompt.
  -p, --profile=<value>               Profile to use instead of the default profile.
      --[no-]backup                   Back up the entities this import would overwrite, and record every applied change,
                                      before importing.
      --backup-dir=<value>            Directory to write the backup to, instead of the default
                                      ~/.amplience/workforce/backups location.
      --dry-run                       Preview the changes without applying them.
      --file=<value>                  Path to a .json or .jsonl file, or the raw file contents, to import.
      --log-file=<value>              Append the action log to this file, in addition to writing it to stderr (defaults
                                      to ~/.amplience/workforce/logs/<profile-name>/<command-name>.log).
      --no-input                      Never prompt for input; fail if required input is missing.
      --secrets-file=<value>          Path to a JSON file mapping placeholder tokens to real secret values. See https://
                                      github.com/amplience/workforce-cli/blob/main/docs/user-guides/supply-secrets.md
                                      for the format.
      --substitutions-file=<value>    Path to a JSON file mapping arbitrary strings to replacement values. See
                                      https://github.com/amplience/workforce-cli/blob/main/docs/user-guides/change-value
                                      s-on-import.md for the format.
      --substitutions-output=<value>  Write the substituted (but not secret-replaced) import contents to this directory,
                                      including any --dependencies-dir files when --with-dependencies is used. Requires
                                      --dry-run.
      --verbose                       Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Import webhooks from a .json or .jsonl file into the hub assigned to the default profile.

EXAMPLES
  $ workforce webhooks import --file ./webhooks.jsonl

  $ workforce webhooks import --file ./webhooks.jsonl --dry-run

  $ workforce webhooks import --file ./webhooks.jsonl --secrets-file ./secrets.json

  $ workforce webhooks import --file ./webhooks.jsonl --force

  $ workforce webhooks import --profile target-hub --file ./webhooks.jsonl
```

_See code: [src/commands/webhooks/import/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/webhooks/import/index.ts)_

## `workforce webhooks list`

List webhooks on the hub assigned to the default profile.

```
USAGE
  $ workforce webhooks list [--json] [--no-input] [--verbose] [-p <value>] [--after <value>] [--before <value>]
    [--first <value>] [--last <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile.
      --after=<value>    Fetch webhooks after this cursor.
      --before=<value>   Fetch webhooks before this cursor.
      --first=<value>    Number of webhooks to fetch from the start.
      --last=<value>     Number of webhooks to fetch from the end.
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List webhooks on the hub assigned to the default profile.

EXAMPLES
  $ workforce webhooks list

  $ workforce webhooks list --first 10

  $ workforce webhooks list --first 10 --after Y3Vyc29yOjEw

  $ workforce webhooks list --last 10 --before Y3Vyc29yOjEw
```

_See code: [src/commands/webhooks/list/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/webhooks/list/index.ts)_

## `workforce webhooks update`

Update a webhook on the hub assigned to the default profile.

```
USAGE
  $ workforce webhooks update [--json] [--no-input] [--verbose] [-p <value>] [--file <value> | --id <value> | --label
    <value> | --schema <value> | --security-type hmac|none | --hmac-header <value> | --hmac-algorithm SHA1|SHA256|SHA512
    | --hmac-encoding BASE64|HEX | --secret-file <value>] [-f]

FLAGS
  -f, --force                    Skip the confirmation prompt.
  -p, --profile=<value>          Profile to use instead of the default profile.
      --file=<value>             Path to a webhook JSON file (as produced by "webhooks get --json" or "webhooks
                                 export"), or the raw contents, to update from instead of the other flags. A placeholder
                                 secret from an export leaves the current secret unchanged.
      --hmac-algorithm=<option>  The new HMAC algorithm used to sign the webhook payload.
                                 <options: SHA1|SHA256|SHA512>
      --hmac-encoding=<option>   The new encoding of the HMAC digest.
                                 <options: BASE64|HEX>
      --hmac-header=<value>      The new HTTP header used to send the HMAC signature.
      --id=<value>               The id of the webhook to update.
      --label=<value>            The new label of the webhook.
      --no-input                 Never prompt for input; fail if required input is missing.
      --schema=<value>           Path to a JSON file (or the raw JSON) containing the new webhook payload schema.
      --secret-file=<value>      Path to a plain-text file containing the webhook signing secret (not JSON), or "-" to
                                 read it from stdin. See https://github.com/amplience/workforce-cli/blob/main/docs/user-
                                 guides/supply-secrets.md#webhook-secret-file for the format.
      --security-type=<option>   The new type of security for the webhook. For "hmac", only the fields provided via
                                 --hmac-* are changed; the rest are left as-is.
                                 <options: hmac|none>
      --verbose                  Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Update a webhook on the hub assigned to the default profile.

EXAMPLES
  $ workforce webhooks update --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --label "New label"

  $ workforce webhooks update --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --schema ./schema.json

  $ workforce webhooks update --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --security-type hmac --hmac-header X-New-Header

  $ workforce webhooks update --id V2ViaG9va0xpc3RlbmVyOjMwZmI= --security-type hmac --secret-file ./secret.txt

  $ workforce webhooks update --file ./webhook.json
```

_See code: [src/commands/webhooks/update/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/webhooks/update/index.ts)_
