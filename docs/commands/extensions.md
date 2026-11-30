`workforce extensions`
======================

Manage extensions that can be used in content flows.

* [`workforce extensions create`](#workforce-extensions-create)
* [`workforce extensions delete`](#workforce-extensions-delete)
* [`workforce extensions export`](#workforce-extensions-export)
* [`workforce extensions get`](#workforce-extensions-get)
* [`workforce extensions import`](#workforce-extensions-import)
* [`workforce extensions instances create`](#workforce-extensions-instances-create)
* [`workforce extensions instances delete`](#workforce-extensions-instances-delete)
* [`workforce extensions instances export`](#workforce-extensions-instances-export)
* [`workforce extensions instances get`](#workforce-extensions-instances-get)
* [`workforce extensions instances import`](#workforce-extensions-instances-import)
* [`workforce extensions instances list`](#workforce-extensions-instances-list)
* [`workforce extensions instances update`](#workforce-extensions-instances-update)
* [`workforce extensions list`](#workforce-extensions-list)
* [`workforce extensions releases create`](#workforce-extensions-releases-create)
* [`workforce extensions releases delete`](#workforce-extensions-releases-delete)
* [`workforce extensions releases export`](#workforce-extensions-releases-export)
* [`workforce extensions releases get`](#workforce-extensions-releases-get)
* [`workforce extensions releases import`](#workforce-extensions-releases-import)
* [`workforce extensions releases list`](#workforce-extensions-releases-list)
* [`workforce extensions releases update`](#workforce-extensions-releases-update)
* [`workforce extensions update`](#workforce-extensions-update)

## `workforce extensions create`

Create an extension on the hub assigned to the default profile.

```
USAGE
  $ workforce extensions create [--json] [--no-input] [--verbose] [-p <value>] [--description <value> | --file <value>]
    [-f] [--icon <value> | ] [--label <value> | ] [--url <value> | ]

FLAGS
  -f, --force                Skip the confirmation prompt.
  -p, --profile=<value>      Profile to use instead of the default profile.
      --description=<value>  The description of the extension.
      --file=<value>         Path to an extension JSON file (as produced by "extensions get --json" or "extensions
                             export"), or the raw contents.
      --icon=<value>         The icon URL of the extension.
      --label=<value>        The label of the extension.
      --no-input             Never prompt for input; fail if required input is missing.
      --url=<value>          The URL of the extension.
      --verbose              Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Create an extension on the hub assigned to the default profile.

EXAMPLES
  $ workforce extensions create --file ./extension.json

  $ workforce extensions create --label "Product lookup" --description "Look up products in the catalogue" --url "https://example.com" --icon "https://example.com/icon.png"
```

_See code: [src/commands/extensions/create/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/create/index.ts)_

## `workforce extensions delete`

Delete an extension on the hub assigned to the default profile.

```
USAGE
  $ workforce extensions delete [--json] [--no-input] [--verbose] [-p <value>] [-f] [--id <value>]

FLAGS
  -f, --force            Skip the confirmation prompt.
  -p, --profile=<value>  Profile to use instead of the default profile.
      --id=<value>       The id of the extension to delete.
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Delete an extension on the hub assigned to the default profile.

EXAMPLES
  $ workforce extensions delete --id RXh0ZW5zaW9uOjMwYzkyMTBm

  $ workforce extensions delete --id RXh0ZW5zaW9uOjMwYzkyMTBm --force
```

_See code: [src/commands/extensions/delete/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/delete/index.ts)_

## `workforce extensions export`

Export all extensions on the hub assigned to the default profile.

```
USAGE
  $ workforce extensions export [--no-input] [--verbose] [-p <value>] [--format ndjson|json | --json]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile.
      --format=<option>  [default: ndjson] Output format.
                         <options: ndjson|json>
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Export all extensions on the hub assigned to the default profile.

EXAMPLES
  $ workforce extensions export > extensions.jsonl

  $ workforce extensions export --format json > extensions.json
```

_See code: [src/commands/extensions/export/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/export/index.ts)_

## `workforce extensions get`

Get an extension by id on the hub assigned to the default profile.

```
USAGE
  $ workforce extensions get [--json] [--no-input] [--verbose] [-p <value>] [--id <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile.
      --id=<value>       The id of the extension to fetch.
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Get an extension by id on the hub assigned to the default profile.

EXAMPLES
  $ workforce extensions get --id RXh0ZW5zaW9uOjMwYzkyMTBm

  $ workforce extensions get --id RXh0ZW5zaW9uOjMwYzkyMTBm --json > extension.json
```

_See code: [src/commands/extensions/get/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/get/index.ts)_

## `workforce extensions import`

Import extensions from a .json or .jsonl file into the hub assigned to the default profile.

```
USAGE
  $ workforce extensions import [--json] [--no-input] [--verbose] [-p <value>] [--backup] [--backup-dir <value>]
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
  Import extensions from a .json or .jsonl file into the hub assigned to the default profile.

EXAMPLES
  $ workforce extensions import --file ./extensions.jsonl

  $ workforce extensions import --file ./extensions.jsonl --dry-run

  $ workforce extensions import --file ./extensions.jsonl --force

  $ workforce extensions import --profile target-hub --file ./extensions.jsonl
```

_See code: [src/commands/extensions/import/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/import/index.ts)_

## `workforce extensions instances create`

Create an extension instance on the hub assigned to the default profile.

```
USAGE
  $ workforce extensions instances create [--json] [--no-input] [--verbose] [-p <value>] [--description <value> | --file <value>]
    [--env <value> | ] [--extension-id <value> | ] [--extension-release-id <value> | ] [-f] [--label <value> | ]

FLAGS
  -f, --force                         Skip the confirmation prompt.
  -p, --profile=<value>               Profile to use instead of the default profile.
      --description=<value>           The description of the instance.
      --env=<value>                   Path to a JSON file (or the raw JSON) containing the env configuration for the
                                      instance.
      --extension-id=<value>          The id of the extension to create the instance for.
      --extension-release-id=<value>  The id of the extension release to pin the instance to.
      --file=<value>                  Path to an instance JSON file (as produced by "extensions instances get --json" or
                                      "extensions instances export"), or the raw contents.
      --label=<value>                 The label of the instance.
      --no-input                      Never prompt for input; fail if required input is missing.
      --verbose                       Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Create an extension instance on the hub assigned to the default profile.

EXAMPLES
  $ workforce extensions instances create --file ./instance.json

  $ workforce extensions instances create --extension-id RXh0ZW5zaW9uOjMwYzkyMTBm --label "My instance" --env ./env.json

  $ workforce extensions instances create --extension-id RXh0ZW5zaW9uOjMwYzkyMTBm --label "My instance" --env '{"key":"value"}' --extension-release-id RXh0ZW5zaW9uUmVsZWFzZTozMGZi
```

_See code: [src/commands/extensions/instances/create/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/instances/create/index.ts)_

## `workforce extensions instances delete`

Delete an extension instance on the hub assigned to the default profile.

```
USAGE
  $ workforce extensions instances delete [--json] [--no-input] [--verbose] [-p <value>] [-f] [--id <value>]

FLAGS
  -f, --force            Skip the confirmation prompt.
  -p, --profile=<value>  Profile to use instead of the default profile.
      --id=<value>       The id of the extension instance to delete.
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Delete an extension instance on the hub assigned to the default profile.

EXAMPLES
  $ workforce extensions instances delete --id RXh0ZW5zaW9uSW5zdGFuY2U6MzBmYg==

  $ workforce extensions instances delete --id RXh0ZW5zaW9uSW5zdGFuY2U6MzBmYg== --force
```

_See code: [src/commands/extensions/instances/delete/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/instances/delete/index.ts)_

## `workforce extensions instances export`

Export all extension instances on the hub assigned to the default profile. Pass --with-dependencies to also export the extensions and releases each instance depends on. Write-only env vars are replaced with placeholders.

```
USAGE
  $ workforce extensions instances export [--no-input] [--verbose] [-p <value>] [--dependencies-outdir <value>]
    [--with-dependencies] [--format ndjson|json | --json]

FLAGS
  -p, --profile=<value>              Profile to use instead of the default profile.
      --dependencies-outdir=<value>  Directory to write dependencies to (required with --with-dependencies).
      --format=<option>              [default: ndjson] Output format.
                                     <options: ndjson|json>
      --no-input                     Never prompt for input; fail if required input is missing.
      --verbose                      Print the full stack trace when an unexpected error occurs.
      --with-dependencies            Also export the entities each item depends on, into --dependencies-outdir.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Export all extension instances on the hub assigned to the default profile. Pass --with-dependencies to also export the
  extensions and releases each instance depends on. Write-only env vars are replaced with placeholders.

EXAMPLES
  $ workforce extensions instances export > instances.jsonl

  $ workforce extensions instances export --format json > instances.json

  $ workforce extensions instances export --with-dependencies --dependencies-outdir ./deps > instances.jsonl
```

_See code: [src/commands/extensions/instances/export/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/instances/export/index.ts)_

## `workforce extensions instances get`

Get an extension instance by id on the hub assigned to the default profile.

```
USAGE
  $ workforce extensions instances get [--json] [--no-input] [--verbose] [-p <value>] [--id <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile.
      --id=<value>       The id of the extension instance to fetch.
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Get an extension instance by id on the hub assigned to the default profile.

EXAMPLES
  $ workforce extensions instances get --id RXh0ZW5zaW9uSW5zdGFuY2U6MzBmYg==

  $ workforce extensions instances get --id RXh0ZW5zaW9uSW5zdGFuY2U6MzBmYg== --json > instance.json
```

_See code: [src/commands/extensions/instances/get/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/instances/get/index.ts)_

## `workforce extensions instances import`

Import extension instances from a .json or .jsonl file into the hub assigned to the default profile. Each instance's extension and release are resolved by label against the target hub; pass --with-dependencies to also create or update them there from --dependencies-dir.

```
USAGE
  $ workforce extensions instances import [--json] [--no-input] [--verbose] [-p <value>] [--backup] [--backup-dir <value>]
    [--dry-run] [--file <value>] [-f] [--log-file <value>] [--secrets-file <value>] [--substitutions-file <value>]
    [--substitutions-output <value>] [--dependencies-dir <value>] [--with-dependencies]

FLAGS
  -f, --force                         Skip the confirmation prompt.
  -p, --profile=<value>               Profile to use instead of the default profile.
      --[no-]backup                   Back up the entities this import would overwrite, and record every applied change,
                                      before importing.
      --backup-dir=<value>            Directory to write the backup to, instead of the default
                                      ~/.amplience/workforce/backups location.
      --dependencies-dir=<value>      Directory to read dependencies from (required).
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
      --with-dependencies             Also create or update each dependency in the target hub, from --dependencies-dir.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Import extension instances from a .json or .jsonl file into the hub assigned to the default profile. Each instance's
  extension and release are resolved by label against the target hub; pass --with-dependencies to also create or update
  them there from --dependencies-dir.

EXAMPLES
  $ workforce extensions instances import --file ./instances.jsonl --dependencies-dir ./deps

  $ workforce extensions instances import --file ./instances.jsonl --dependencies-dir ./deps --dry-run

  $ workforce extensions instances import --file ./instances.jsonl --dependencies-dir ./deps --secrets-file ./secrets.json

  $ workforce extensions instances import --file ./instances.jsonl --with-dependencies --dependencies-dir ./deps --force

  $ workforce extensions instances import --profile target-hub --file ./instances.jsonl --dependencies-dir ./deps
```

_See code: [src/commands/extensions/instances/import/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/instances/import/index.ts)_

## `workforce extensions instances list`

List extension instances on the hub assigned to the default profile.

```
USAGE
  $ workforce extensions instances list [--json] [--no-input] [--verbose] [-p <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile.
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List extension instances on the hub assigned to the default profile.

EXAMPLES
  $ workforce extensions instances list

  $ workforce extensions instances list --json
```

_See code: [src/commands/extensions/instances/list/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/instances/list/index.ts)_

## `workforce extensions instances update`

Update an extension instance on the hub assigned to the default profile.

```
USAGE
  $ workforce extensions instances update [--json] [--no-input] [--verbose] [-p <value>] [--file <value> | --description <value>
    | --env <value> | --extension-release-id <value> | --id <value> | --label <value>] [-f]

FLAGS
  -f, --force                         Skip the confirmation prompt.
  -p, --profile=<value>               Profile to use instead of the default profile.
      --description=<value>           The new description of the instance.
      --env=<value>                   Path to a JSON file (or the raw JSON) containing the new env configuration for the
                                      instance.
      --extension-release-id=<value>  The id of the extension release to pin the instance to.
      --file=<value>                  Path to an instance JSON file (as produced by "extensions instances get --json" or
                                      "extensions instances export"), or the raw contents, to update from instead of the
                                      other flags.
      --id=<value>                    The id of the extension instance to update.
      --label=<value>                 The new label of the instance.
      --no-input                      Never prompt for input; fail if required input is missing.
      --verbose                       Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Update an extension instance on the hub assigned to the default profile.

EXAMPLES
  $ workforce extensions instances update --id RXh0ZW5zaW9uSW5zdGFuY2U6MzBmYg== --label "New label"

  $ workforce extensions instances update --id RXh0ZW5zaW9uSW5zdGFuY2U6MzBmYg== --env ./env.json

  $ workforce extensions instances update --id RXh0ZW5zaW9uSW5zdGFuY2U6MzBmYg== --extension-release-id RXh0ZW5zaW9uUmVsZWFzZTozMGZi

  $ workforce extensions instances update --file ./instance.json
```

_See code: [src/commands/extensions/instances/update/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/instances/update/index.ts)_

## `workforce extensions list`

List extensions on the hub assigned to the default profile.

```
USAGE
  $ workforce extensions list [--json] [--no-input] [--verbose] [-p <value>] [--after <value>] [--before <value>]
    [--first <value>] [--last <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile.
      --after=<value>    Fetch extensions after this cursor.
      --before=<value>   Fetch extensions before this cursor.
      --first=<value>    Number of extensions to fetch from the start.
      --last=<value>     Number of extensions to fetch from the end.
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List extensions on the hub assigned to the default profile.

EXAMPLES
  $ workforce extensions list

  $ workforce extensions list --first 10

  $ workforce extensions list --first 10 --after Y3Vyc29yOjEw

  $ workforce extensions list --last 10 --before Y3Vyc29yOjEw
```

_See code: [src/commands/extensions/list/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/list/index.ts)_

## `workforce extensions releases create`

Create an extension release on the hub assigned to the default profile.

```
USAGE
  $ workforce extensions releases create [--json] [--no-input] [--verbose] [-p <value>] [--draft | --file <value>]
    [--extension-id <value> | ] [-f] [--label <value> | ] [--latest | ] [--release-notes <value> | ] [--source-files
    <value> | ]

FLAGS
  -f, --force                  Skip the confirmation prompt.
  -p, --profile=<value>        Profile to use instead of the default profile.
      --[no-]draft             Whether the release is a draft (defaults to true). Use --no-draft to publish on creation.
      --extension-id=<value>   The id of the extension to create the release for.
      --file=<value>           Path to a release JSON file (as produced by "extensions releases get --json" or
                               "extensions releases export"), or the raw contents.
      --label=<value>          The label of the release (e.g. a version number).
      --[no-]latest            Whether to mark the release as latest (defaults to false).
      --no-input               Never prompt for input; fail if required input is missing.
      --release-notes=<value>  Release notes for the release.
      --source-files=<value>   Path to a JSON file (or the raw JSON) containing an array of {path, content} source
                               files.
      --verbose                Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Create an extension release on the hub assigned to the default profile.

EXAMPLES
  $ workforce extensions releases create --file ./release.json

  $ workforce extensions releases create --extension-id RXh0ZW5zaW9uOjMwYzkyMTBm --label "1.0.0" --source-files ./source-files.json

  $ workforce extensions releases create --extension-id RXh0ZW5zaW9uOjMwYzkyMTBm --label "1.0.0" --source-files ./source-files.json --no-draft --latest
```

_See code: [src/commands/extensions/releases/create/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/releases/create/index.ts)_

## `workforce extensions releases delete`

Delete an extension release on the hub assigned to the default profile.

```
USAGE
  $ workforce extensions releases delete [--json] [--no-input] [--verbose] [-p <value>] [-f] [--id <value>]

FLAGS
  -f, --force            Skip the confirmation prompt.
  -p, --profile=<value>  Profile to use instead of the default profile.
      --id=<value>       The id of the extension release to delete.
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Delete an extension release on the hub assigned to the default profile.

EXAMPLES
  $ workforce extensions releases delete --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi

  $ workforce extensions releases delete --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi --force
```

_See code: [src/commands/extensions/releases/delete/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/releases/delete/index.ts)_

## `workforce extensions releases export`

Export all extension releases on the hub assigned to the default profile. Pass --with-dependencies to also export the extensions each release belongs to — required to import into a different hub, since releases are matched by (extension, label).

```
USAGE
  $ workforce extensions releases export [--no-input] [--verbose] [-p <value>] [--dependencies-outdir <value>]
    [--with-dependencies] [--format ndjson|json | --json]

FLAGS
  -p, --profile=<value>              Profile to use instead of the default profile.
      --dependencies-outdir=<value>  Directory to write dependencies to (required with --with-dependencies).
      --format=<option>              [default: ndjson] Output format.
                                     <options: ndjson|json>
      --no-input                     Never prompt for input; fail if required input is missing.
      --verbose                      Print the full stack trace when an unexpected error occurs.
      --with-dependencies            Also export the entities each item depends on, into --dependencies-outdir.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Export all extension releases on the hub assigned to the default profile. Pass --with-dependencies to also export the
  extensions each release belongs to — required to import into a different hub, since releases are matched by
  (extension, label).

EXAMPLES
  $ workforce extensions releases export > releases.jsonl

  $ workforce extensions releases export --format json > releases.json

  $ workforce extensions releases export --with-dependencies --dependencies-outdir ./deps > releases.jsonl
```

_See code: [src/commands/extensions/releases/export/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/releases/export/index.ts)_

## `workforce extensions releases get`

Get an extension release by id on the hub assigned to the default profile.

```
USAGE
  $ workforce extensions releases get [--json] [--no-input] [--verbose] [-p <value>] [--id <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile.
      --id=<value>       The id of the extension release to fetch.
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Get an extension release by id on the hub assigned to the default profile.

EXAMPLES
  $ workforce extensions releases get --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi

  $ workforce extensions releases get --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi --json > release.json
```

_See code: [src/commands/extensions/releases/get/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/releases/get/index.ts)_

## `workforce extensions releases import`

Import extension releases from a .json or .jsonl file into the hub assigned to the default profile. Releases are matched by (extension, label); the extension each release belongs to is resolved by label against the target hub; pass --with-dependencies to also create or update it there from --dependencies-dir.

```
USAGE
  $ workforce extensions releases import [--json] [--no-input] [--verbose] [-p <value>] [--backup] [--backup-dir <value>]
    [--dry-run] [--file <value>] [-f] [--log-file <value>] [--secrets-file <value>] [--substitutions-file <value>]
    [--substitutions-output <value>] [--dependencies-dir <value>] [--with-dependencies]

FLAGS
  -f, --force                         Skip the confirmation prompt.
  -p, --profile=<value>               Profile to use instead of the default profile.
      --[no-]backup                   Back up the entities this import would overwrite, and record every applied change,
                                      before importing.
      --backup-dir=<value>            Directory to write the backup to, instead of the default
                                      ~/.amplience/workforce/backups location.
      --dependencies-dir=<value>      Directory to read dependencies from (required).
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
      --with-dependencies             Also create or update each dependency in the target hub, from --dependencies-dir.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Import extension releases from a .json or .jsonl file into the hub assigned to the default profile. Releases are
  matched by (extension, label); the extension each release belongs to is resolved by label against the target hub; pass
  --with-dependencies to also create or update it there from --dependencies-dir.

EXAMPLES
  $ workforce extensions releases import --file ./releases.jsonl --dependencies-dir ./deps

  $ workforce extensions releases import --file ./releases.jsonl --dependencies-dir ./deps --dry-run

  $ workforce extensions releases import --file ./releases.jsonl --with-dependencies --dependencies-dir ./deps --force

  $ workforce extensions releases import --profile target-hub --file ./releases.jsonl --dependencies-dir ./deps
```

_See code: [src/commands/extensions/releases/import/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/releases/import/index.ts)_

## `workforce extensions releases list`

List releases for an extension on the hub assigned to the default profile.

```
USAGE
  $ workforce extensions releases list [--json] [--no-input] [--verbose] [-p <value>] [--after <value>] [--before <value>]
    [--first <value>] [--last <value>] [--extension-id <value>]

FLAGS
  -p, --profile=<value>       Profile to use instead of the default profile.
      --after=<value>         Fetch releases after this cursor.
      --before=<value>        Fetch releases before this cursor.
      --extension-id=<value>  The id of the extension to list releases for.
      --first=<value>         Number of releases to fetch from the start.
      --last=<value>          Number of releases to fetch from the end.
      --no-input              Never prompt for input; fail if required input is missing.
      --verbose               Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List releases for an extension on the hub assigned to the default profile.

EXAMPLES
  $ workforce extensions releases list --extension-id RXh0ZW5zaW9uOjMwYzkyMTBm

  $ workforce extensions releases list --extension-id RXh0ZW5zaW9uOjMwYzkyMTBm --first 10

  $ workforce extensions releases list --extension-id RXh0ZW5zaW9uOjMwYzkyMTBm --first 10 --after Y3Vyc29yOjEw

  $ workforce extensions releases list --extension-id RXh0ZW5zaW9uOjMwYzkyMTBm --last 10 --before Y3Vyc29yOjEw
```

_See code: [src/commands/extensions/releases/list/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/releases/list/index.ts)_

## `workforce extensions releases update`

Update an extension release on the hub assigned to the default profile.

```
USAGE
  $ workforce extensions releases update [--json] [--no-input] [--verbose] [-p <value>] [--file <value> | --deprecated | --draft
    | --id <value> | --label <value> | --latest | --release-notes <value> | --source-files <value>] [-f]

FLAGS
  -f, --force                  Skip the confirmation prompt.
  -p, --profile=<value>        Profile to use instead of the default profile.
      --[no-]deprecated        Whether the release is archived. Use --deprecated to archive it.
      --[no-]draft             Whether the release is a draft. Use --no-draft to publish it.
      --file=<value>           Path to a release JSON file (as produced by "extensions releases get --json" or
                               "extensions releases export"), or the raw contents, to update from instead of the other
                               flags.
      --id=<value>             The id of the extension release to update.
      --label=<value>          The new label of the release.
      --[no-]latest            Whether the release is the latest. Use --latest to mark it as latest.
      --no-input               Never prompt for input; fail if required input is missing.
      --release-notes=<value>  The new release notes for the release.
      --source-files=<value>   Path to a JSON file (or the raw JSON) containing an array of {path, content} source
                               files.
      --verbose                Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Update an extension release on the hub assigned to the default profile.

EXAMPLES
  $ workforce extensions releases update --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi --label "1.0.1"

  $ workforce extensions releases update --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi --no-draft

  $ workforce extensions releases update --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi --latest

  $ workforce extensions releases update --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi --deprecated

  $ workforce extensions releases update --file ./release.json
```

_See code: [src/commands/extensions/releases/update/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/releases/update/index.ts)_

## `workforce extensions update`

Update an extension on the hub assigned to the default profile.

```
USAGE
  $ workforce extensions update [--json] [--no-input] [--verbose] [-p <value>] [--file <value> | --description <value>
    | --icon <value> | --id <value> | --label <value> | --url <value> | --visibility PRIVATE|PUBLIC|UNLISTED] [-f]

FLAGS
  -f, --force                Skip the confirmation prompt.
  -p, --profile=<value>      Profile to use instead of the default profile.
      --description=<value>  The new description of the extension.
      --file=<value>         Path to an extension JSON file (as produced by "extensions get --json" or "extensions
                             export"), or the raw contents, to update from instead of the other flags.
      --icon=<value>         The new icon URL of the extension.
      --id=<value>           The id of the extension to update.
      --label=<value>        The new label of the extension.
      --no-input             Never prompt for input; fail if required input is missing.
      --url=<value>          The new URL of the extension.
      --verbose              Print the full stack trace when an unexpected error occurs.
      --visibility=<option>  The new visibility of the extension.
                             <options: PRIVATE|PUBLIC|UNLISTED>

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Update an extension on the hub assigned to the default profile.

EXAMPLES
  $ workforce extensions update --id RXh0ZW5zaW9uOjMwYzkyMTBm --label "New label"

  $ workforce extensions update --id RXh0ZW5zaW9uOjMwYzkyMTBm --visibility PUBLIC

  $ workforce extensions update --file ./extension.json
```

_See code: [src/commands/extensions/update/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/extensions/update/index.ts)_
