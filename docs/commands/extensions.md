# `workforce extensions`

Manage extensions that can be used in content flows

- [`workforce extensions create`](#workforce-extensions-create)
- [`workforce extensions delete`](#workforce-extensions-delete)
- [`workforce extensions export`](#workforce-extensions-export)
- [`workforce extensions get`](#workforce-extensions-get)
- [`workforce extensions import`](#workforce-extensions-import)
- [`workforce extensions instances create`](#workforce-extensions-instances-create)
- [`workforce extensions instances delete`](#workforce-extensions-instances-delete)
- [`workforce extensions instances export`](#workforce-extensions-instances-export)
- [`workforce extensions instances get`](#workforce-extensions-instances-get)
- [`workforce extensions instances import`](#workforce-extensions-instances-import)
- [`workforce extensions instances list`](#workforce-extensions-instances-list)
- [`workforce extensions instances update`](#workforce-extensions-instances-update)
- [`workforce extensions list`](#workforce-extensions-list)
- [`workforce extensions releases create`](#workforce-extensions-releases-create)
- [`workforce extensions releases delete`](#workforce-extensions-releases-delete)
- [`workforce extensions releases export`](#workforce-extensions-releases-export)
- [`workforce extensions releases get`](#workforce-extensions-releases-get)
- [`workforce extensions releases import`](#workforce-extensions-releases-import)
- [`workforce extensions releases list`](#workforce-extensions-releases-list)
- [`workforce extensions releases update`](#workforce-extensions-releases-update)
- [`workforce extensions update`](#workforce-extensions-update)

## `workforce extensions create`

Create an extension for the hub assigned to the default profile

```
USAGE
  $ workforce extensions create [--json] [--verbose] [--profile <value>] [-d <value> | -F <value>] [--force] [-c
    <value> | ] [-l <value> | ] [-u <value> | ]

FLAGS
  -F, --file=<value>         Path to an exported extension JSON file (or the raw contents) containing the label,
                             description, url and icon
  -c, --icon=<value>         The icon URL of the extension
  -d, --description=<value>  The description of the extension
  -l, --label=<value>        The label of the extension
  -u, --url=<value>          The URL of the extension
      --force                Skip the confirmation prompt
      --profile=<value>      Profile to use instead of the default profile
      --verbose              Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Create an extension for the hub assigned to the default profile

EXAMPLES
  $ workforce extensions create --file ./exported-extension.json

  $ workforce extensions create --label "The Label" --description "The description" --url "https://example.com" --icon "https://example.com/icon.png"
```

_See code: [src/commands/extensions/create/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/create/index.ts)_

## `workforce extensions delete`

Delete an extension for the hub assigned to the default profile

```
USAGE
  $ workforce extensions delete [--json] [--verbose] [--profile <value>] [--force] [-i <value>]

FLAGS
  -i, --id=<value>       The id of the extension to delete
      --force            Skip the confirmation prompt
      --profile=<value>  Profile to use instead of the default profile
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Delete an extension for the hub assigned to the default profile

EXAMPLES
  $ workforce extensions delete --id RXh0ZW5zaW9uOjMwYzkyMTBm

  $ workforce extensions delete --id RXh0ZW5zaW9uOjMwYzkyMTBm --force
```

_See code: [src/commands/extensions/delete/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/delete/index.ts)_

## `workforce extensions export`

Export all extensions on the hub assigned to the default profile

```
USAGE
  $ workforce extensions export [--verbose] [--profile <value>] [--output ndjson|json | --json]

FLAGS
  --output=<option>  [default: ndjson] Output format
                     <options: ndjson|json>
  --profile=<value>  Profile to use instead of the default profile
  --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Export all extensions on the hub assigned to the default profile

EXAMPLES
  $ workforce extensions export

  $ workforce extensions export --output json

  $ workforce extensions export > export.jsonl

  $ workforce extensions export --output json > export.json
```

_See code: [src/commands/extensions/export/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/export/index.ts)_

## `workforce extensions get`

Get an extension by id for the hub assigned to the default profile

```
USAGE
  $ workforce extensions get [--json] [--verbose] [--profile <value>] [-i <value>]

FLAGS
  -i, --id=<value>       The id of the extension to fetch
      --profile=<value>  Profile to use instead of the default profile
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Get an extension by id for the hub assigned to the default profile

EXAMPLES
  $ workforce extensions get --id RXh0ZW5zaW9uOjMwYzkyMTBm

  $ workforce extensions get --id RXh0ZW5zaW9uOjMwYzkyMTBm --json > extension.json
```

_See code: [src/commands/extensions/get/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/get/index.ts)_

## `workforce extensions import`

Import extensions from a .json or .jsonl file into the hub assigned to the default profile. See docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.

```
USAGE
  $ workforce extensions import [--json] [--verbose] [--profile <value>] [--backup] [--backup-dir <value>] [--dry-run]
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
  Import extensions from a .json or .jsonl file into the hub assigned to the default profile. See
  docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.

EXAMPLES
  $ workforce extensions import --file ./export.jsonl --log-file ./import.log

  $ workforce extensions import --file ./export.jsonl --log-file ./import.log --dry-run

  $ workforce extensions import --file ./export.jsonl --log-file ./import.log --force

  $ workforce extensions import --file ./export.jsonl --log-file ./import.log 2> import.log
```

_See code: [src/commands/extensions/import/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/import/index.ts)_

## `workforce extensions instances create`

Create an extension instance for the hub assigned to the default profile

```
USAGE
  $ workforce extensions instances create [--json] [--verbose] [--profile <value>] [-d <value> | -F <value>] [-v <value> | ] [-e
    <value> | ] [-r <value> | ] [--force] [-l <value> | ]

FLAGS
  -F, --file=<value>                  Path to an exported instance JSON file (or the raw contents) containing
                                      extensionId, label, env and optionally description and extensionReleaseId
  -d, --description=<value>           The description of the instance
  -e, --extension-id=<value>          The id of the extension to create the instance for
  -l, --label=<value>                 The label of the instance
  -r, --extension-release-id=<value>  The id of the extension release to pin the instance to
  -v, --env=<value>                   Path to a JSON file (or the raw JSON) containing the env configuration for the
                                      instance
      --force                         Skip the confirmation prompt
      --profile=<value>               Profile to use instead of the default profile
      --verbose                       Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Create an extension instance for the hub assigned to the default profile

EXAMPLES
  $ workforce extensions instances create --file ./exported-instance.json

  $ workforce extensions instances create --extension-id RXh0ZW5zaW9uOjMwZmI= --label "My instance" --env ./env.json

  $ workforce extensions instances create --extension-id RXh0ZW5zaW9uOjMwZmI= --label "My instance" --env '{"key":"value"}' --extension-release-id RXh0ZW5zaW9uUmVsZWFzZTozMGZi
```

_See code: [src/commands/extensions/instances/create/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/instances/create/index.ts)_

## `workforce extensions instances delete`

Delete an extension instance for the hub assigned to the default profile

```
USAGE
  $ workforce extensions instances delete [--json] [--verbose] [--profile <value>] [--force] [-i <value>]

FLAGS
  -i, --id=<value>       The id of the extension instance to delete
      --force            Skip the confirmation prompt
      --profile=<value>  Profile to use instead of the default profile
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Delete an extension instance for the hub assigned to the default profile

EXAMPLES
  $ workforce extensions instances delete --id RXh0ZW5zaW9uSW5zdGFuY2U6MzBmYg==

  $ workforce extensions instances delete --id RXh0ZW5zaW9uSW5zdGFuY2U6MzBmYg== --force
```

_See code: [src/commands/extensions/instances/delete/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/instances/delete/index.ts)_

## `workforce extensions instances export`

Export all installed extension instances on the hub assigned to the default profile. Pass --with-dependencies to also export the extensions and releases each instance depends on. Write-only env vars are replaced with placeholders — see docs/paradigms/secrets.md.

```
USAGE
  $ workforce extensions instances export [--verbose] [--profile <value>] [--dependencies-outdir <value>] [--with-dependencies]
    [--output ndjson|json | --json]

FLAGS
  --dependencies-outdir=<value>  Directory to write dependencies to (required with --with-dependencies)
  --output=<option>              [default: ndjson] Output format
                                 <options: ndjson|json>
  --profile=<value>              Profile to use instead of the default profile
  --verbose                      Print the full stack trace when an unexpected error occurs
  --with-dependencies            Also export the entities each item depends on, into --dependencies-outdir

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Export all installed extension instances on the hub assigned to the default profile. Pass --with-dependencies to also
  export the extensions and releases each instance depends on. Write-only env vars are replaced with placeholders — see
  docs/paradigms/secrets.md.

EXAMPLES
  $ workforce extensions instances export

  $ workforce extensions instances export --output json

  $ workforce extensions instances export > export.jsonl

  $ workforce extensions instances export --with-dependencies --dependencies-outdir ./deps > export.jsonl
```

_See code: [src/commands/extensions/instances/export/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/instances/export/index.ts)_

## `workforce extensions instances get`

Get an extension instance by id for the hub assigned to the default profile

```
USAGE
  $ workforce extensions instances get [--json] [--verbose] [--profile <value>] [-i <value>]

FLAGS
  -i, --id=<value>       The id of the extension instance to fetch
      --profile=<value>  Profile to use instead of the default profile
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Get an extension instance by id for the hub assigned to the default profile

EXAMPLES
  $ workforce extensions instances get --id RXh0ZW5zaW9uSW5zdGFuY2U6MzBmYg==

  $ workforce extensions instances get --id RXh0ZW5zaW9uSW5zdGFuY2U6MzBmYg== --json > instance.json
```

_See code: [src/commands/extensions/instances/get/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/instances/get/index.ts)_

## `workforce extensions instances import`

Import extension instances from a .json or .jsonl file into the hub assigned to the default profile. Each instance's extension and release are resolved by label against the target hub; pass --with-dependencies to also create or update them there from --dependencies-dir. See docs/paradigms/import-export.md, docs/paradigms/secrets.md and docs/paradigms/substitutions.md for details.

```
USAGE
  $ workforce extensions instances import [--json] [--verbose] [--profile <value>] [--backup] [--backup-dir <value>]
    [--dry-run] [-F <value>] [-f] [--log-file <value>] [--secrets-file <value>] [--substitutions-file <value>]
    [--substitutions-output <value>] [--allow-unresolved-dependencies] [--dependencies-dir <value>]
    [--with-dependencies]

FLAGS
  -F, --file=<value>                   Path to a .json or .jsonl file, or the raw file contents, to import
  -f, --force                          Skip the confirmation prompt
      --allow-unresolved-dependencies  Import even when some dependency references could not be resolved to the target
                                       hub, leaving them as an unresolved placeholder
      --[no-]backup                    Back up the entities this import would overwrite, and record every applied
                                       change, before importing
      --backup-dir=<value>             Directory to write the backup to, instead of the default
                                       ~/.amplience/workforce/backups location
      --dependencies-dir=<value>       Directory to read dependencies from (required)
      --dry-run                        Preview the changes without applying them
      --log-file=<value>               Append the action log to this file, in addition to writing it to stderr
                                       (defaults to ~/.amplience/workforce/logs/<profile-name>/<command-name>.log)
      --profile=<value>                Profile to use instead of the default profile
      --secrets-file=<value>           Path to a JSON file mapping placeholder tokens to real secret values
      --substitutions-file=<value>     Path to a JSON file mapping arbitrary strings to their replacement values
      --substitutions-output=<value>   Write the substituted (but not secret-replaced) import contents to this
                                       directory, including any --dependencies-dir files when --with-dependencies is
                                       used. Requires --dry-run
      --verbose                        Print the full stack trace when an unexpected error occurs
      --with-dependencies              Also create or update each dependency in the target hub, from --dependencies-dir

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Import extension instances from a .json or .jsonl file into the hub assigned to the default profile. Each instance's
  extension and release are resolved by label against the target hub; pass --with-dependencies to also create or update
  them there from --dependencies-dir. See docs/paradigms/import-export.md, docs/paradigms/secrets.md and
  docs/paradigms/substitutions.md for details.

EXAMPLES
  $ workforce extensions instances import --file ./export.jsonl --dependencies-dir ./deps

  $ workforce extensions instances import --file ./export.jsonl --dependencies-dir ./deps --dry-run

  $ workforce extensions instances import --file ./export.jsonl --with-dependencies --dependencies-dir ./deps

  $ workforce extensions instances import --file ./export.jsonl --dependencies-dir ./deps --log-file ./import.log 2> import.log
```

_See code: [src/commands/extensions/instances/import/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/instances/import/index.ts)_

## `workforce extensions instances list`

List extension instances on the hub assigned to the default profile

```
USAGE
  $ workforce extensions instances list [--json] [--verbose] [--profile <value>]

FLAGS
  --profile=<value>  Profile to use instead of the default profile
  --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List extension instances on the hub assigned to the default profile

EXAMPLES
  $ workforce extensions instances list
```

_See code: [src/commands/extensions/instances/list/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/instances/list/index.ts)_

## `workforce extensions instances update`

Update an extension instance for the hub assigned to the default profile

```
USAGE
  $ workforce extensions instances update [--json] [--verbose] [--profile <value>] [-F <value> | -d <value> | -v <value> | -r
    <value> | -i <value> | -l <value>] [--force]

FLAGS
  -F, --file=<value>                  Path to a JSON file (or the raw contents) containing the instance data to update,
                                      instead of passing the other flags
  -d, --description=<value>           The new description of the instance
  -i, --id=<value>                    The id of the extension instance to update
  -l, --label=<value>                 The new label of the instance
  -r, --extension-release-id=<value>  The id of the extension release to pin the instance to
  -v, --env=<value>                   Path to a JSON file (or the raw JSON) containing the new env configuration for the
                                      instance
      --force                         Skip the confirmation prompt
      --profile=<value>               Profile to use instead of the default profile
      --verbose                       Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Update an extension instance for the hub assigned to the default profile

EXAMPLES
  $ workforce extensions instances update --id RXh0ZW5zaW9uSW5zdGFuY2U6MzBmYg== --label "New label"

  $ workforce extensions instances update --id RXh0ZW5zaW9uSW5zdGFuY2U6MzBmYg== --env ./env.json

  $ workforce extensions instances update --id RXh0ZW5zaW9uSW5zdGFuY2U6MzBmYg== --extension-release-id RXh0ZW5zaW9uUmVsZWFzZTozMGZi

  $ workforce extensions instances update --file ./instance.json
```

_See code: [src/commands/extensions/instances/update/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/instances/update/index.ts)_

## `workforce extensions list`

List extensions on the hub assigned to the default profile

```
USAGE
  $ workforce extensions list [--json] [--verbose] [--profile <value>] [--after <value>] [--before <value>] [--first
    <value>] [--last <value>]

FLAGS
  --after=<value>    Fetch extensions after this cursor
  --before=<value>   Fetch extensions before this cursor
  --first=<value>    Number of extensions to fetch from the start
  --last=<value>     Number of extensions to fetch from the end
  --profile=<value>  Profile to use instead of the default profile
  --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List extensions on the hub assigned to the default profile

EXAMPLES
  $ workforce extensions list

  $ workforce extensions list --first 10

  $ workforce extensions list --first 10 --after Y3Vyc29yOjEw

  $ workforce extensions list --last 10 --before Y3Vyc29yOjEw
```

_See code: [src/commands/extensions/list/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/list/index.ts)_

## `workforce extensions releases create`

Create an extension release for the hub assigned to the default profile

```
USAGE
  $ workforce extensions releases create [--json] [--verbose] [--profile <value>] [--draft | -F <value>] [-e <value> | ]
    [--force] [-l <value> | ] [--latest | ] [-n <value> | ] [-s <value> | ]

FLAGS
  -F, --file=<value>           Path to an exported release JSON file (or the raw contents) containing extensionId,
                               label, sourceFiles and optionally releaseNotes, draft and latest
  -e, --extension-id=<value>   The id of the extension to create the release for
  -l, --label=<value>          The label of the release (e.g. a version number)
  -n, --release-notes=<value>  Release notes for the release
  -s, --source-files=<value>   Path to a JSON file (or the raw JSON) containing an array of {path, content} source files
      --[no-]draft             Whether the release is a draft (defaults to true). Use --no-draft to publish on creation
      --force                  Skip the confirmation prompt
      --[no-]latest            Whether to mark the release as latest (defaults to false)
      --profile=<value>        Profile to use instead of the default profile
      --verbose                Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Create an extension release for the hub assigned to the default profile

EXAMPLES
  $ workforce extensions releases create --file ./exported-release.json

  $ workforce extensions releases create --extension-id RXh0ZW5zaW9uOjMwZmI= --label "1.0.0" --source-files ./source-files.json

  $ workforce extensions releases create --extension-id RXh0ZW5zaW9uOjMwZmI= --label "1.0.0" --source-files ./source-files.json --no-draft --latest
```

_See code: [src/commands/extensions/releases/create/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/releases/create/index.ts)_

## `workforce extensions releases delete`

Delete an extension release for the hub assigned to the default profile

```
USAGE
  $ workforce extensions releases delete [--json] [--verbose] [--profile <value>] [--force] [-i <value>]

FLAGS
  -i, --id=<value>       The id of the extension release to delete
      --force            Skip the confirmation prompt
      --profile=<value>  Profile to use instead of the default profile
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Delete an extension release for the hub assigned to the default profile

EXAMPLES
  $ workforce extensions releases delete --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi

  $ workforce extensions releases delete --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi --force
```

_See code: [src/commands/extensions/releases/delete/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/releases/delete/index.ts)_

## `workforce extensions releases export`

Export every release of every extension on the hub assigned to the default profile. Pass --with-dependencies to also export the extensions each release belongs to — required to import into a different hub, since releases are matched by (extension, label).

```
USAGE
  $ workforce extensions releases export [--verbose] [--profile <value>] [--dependencies-outdir <value>] [--with-dependencies]
    [--output ndjson|json | --json]

FLAGS
  --dependencies-outdir=<value>  Directory to write dependencies to (required with --with-dependencies)
  --output=<option>              [default: ndjson] Output format
                                 <options: ndjson|json>
  --profile=<value>              Profile to use instead of the default profile
  --verbose                      Print the full stack trace when an unexpected error occurs
  --with-dependencies            Also export the entities each item depends on, into --dependencies-outdir

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Export every release of every extension on the hub assigned to the default profile. Pass --with-dependencies to also
  export the extensions each release belongs to — required to import into a different hub, since releases are matched by
  (extension, label).

EXAMPLES
  $ workforce extensions releases export

  $ workforce extensions releases export --output json

  $ workforce extensions releases export > export.jsonl

  $ workforce extensions releases export --with-dependencies --dependencies-outdir ./deps > export.jsonl
```

_See code: [src/commands/extensions/releases/export/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/releases/export/index.ts)_

## `workforce extensions releases get`

Get an extension release by id for the hub assigned to the default profile

```
USAGE
  $ workforce extensions releases get [--json] [--verbose] [--profile <value>] [-i <value>]

FLAGS
  -i, --id=<value>       The id of the extension release to fetch
      --profile=<value>  Profile to use instead of the default profile
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Get an extension release by id for the hub assigned to the default profile

EXAMPLES
  $ workforce extensions releases get --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi

  $ workforce extensions releases get --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi --json > release.json
```

_See code: [src/commands/extensions/releases/get/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/releases/get/index.ts)_

## `workforce extensions releases import`

Import extension releases from a .json or .jsonl file into the hub assigned to the default profile. Releases are matched by (extension, label); the extension each release belongs to is resolved by label against the target hub, and pass --with-dependencies to also create or update it there from --dependencies-dir. See docs/paradigms/import-export.md, docs/paradigms/secrets.md and docs/paradigms/substitutions.md for details.

```
USAGE
  $ workforce extensions releases import [--json] [--verbose] [--profile <value>] [--backup] [--backup-dir <value>]
    [--dry-run] [-F <value>] [-f] [--log-file <value>] [--secrets-file <value>] [--substitutions-file <value>]
    [--substitutions-output <value>] [--allow-unresolved-dependencies] [--dependencies-dir <value>]
    [--with-dependencies]

FLAGS
  -F, --file=<value>                   Path to a .json or .jsonl file, or the raw file contents, to import
  -f, --force                          Skip the confirmation prompt
      --allow-unresolved-dependencies  Import even when some dependency references could not be resolved to the target
                                       hub, leaving them as an unresolved placeholder
      --[no-]backup                    Back up the entities this import would overwrite, and record every applied
                                       change, before importing
      --backup-dir=<value>             Directory to write the backup to, instead of the default
                                       ~/.amplience/workforce/backups location
      --dependencies-dir=<value>       Directory to read dependencies from (required)
      --dry-run                        Preview the changes without applying them
      --log-file=<value>               Append the action log to this file, in addition to writing it to stderr
                                       (defaults to ~/.amplience/workforce/logs/<profile-name>/<command-name>.log)
      --profile=<value>                Profile to use instead of the default profile
      --secrets-file=<value>           Path to a JSON file mapping placeholder tokens to real secret values
      --substitutions-file=<value>     Path to a JSON file mapping arbitrary strings to their replacement values
      --substitutions-output=<value>   Write the substituted (but not secret-replaced) import contents to this
                                       directory, including any --dependencies-dir files when --with-dependencies is
                                       used. Requires --dry-run
      --verbose                        Print the full stack trace when an unexpected error occurs
      --with-dependencies              Also create or update each dependency in the target hub, from --dependencies-dir

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Import extension releases from a .json or .jsonl file into the hub assigned to the default profile. Releases are
  matched by (extension, label); the extension each release belongs to is resolved by label against the target hub, and
  pass --with-dependencies to also create or update it there from --dependencies-dir. See
  docs/paradigms/import-export.md, docs/paradigms/secrets.md and docs/paradigms/substitutions.md for details.

EXAMPLES
  $ workforce extensions releases import --file ./export.jsonl --dependencies-dir ./deps

  $ workforce extensions releases import --file ./export.jsonl --dependencies-dir ./deps --dry-run

  $ workforce extensions releases import --file ./export.jsonl --with-dependencies --dependencies-dir ./deps

  $ workforce extensions releases import --file ./export.jsonl --dependencies-dir ./deps --log-file ./import.log 2> import.log
```

_See code: [src/commands/extensions/releases/import/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/releases/import/index.ts)_

## `workforce extensions releases list`

List releases for an extension on the hub assigned to the default profile

```
USAGE
  $ workforce extensions releases list [--json] [--verbose] [--profile <value>] [--after <value>] [--before <value>] [--first
    <value>] [--last <value>] [-e <value>]

FLAGS
  -e, --extension-id=<value>  The id of the extension to list releases for
      --after=<value>         Fetch releases after this cursor
      --before=<value>        Fetch releases before this cursor
      --first=<value>         Number of releases to fetch from the start
      --last=<value>          Number of releases to fetch from the end
      --profile=<value>       Profile to use instead of the default profile
      --verbose               Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List releases for an extension on the hub assigned to the default profile

EXAMPLES
  $ workforce extensions releases list --extension-id RXh0ZW5zaW9uOjMwZmI=

  $ workforce extensions releases list --extension-id RXh0ZW5zaW9uOjMwZmI= --first 10

  $ workforce extensions releases list --extension-id RXh0ZW5zaW9uOjMwZmI= --first 10 --after Y3Vyc29yOjEw

  $ workforce extensions releases list --extension-id RXh0ZW5zaW9uOjMwZmI= --last 10 --before Y3Vyc29yOjEw
```

_See code: [src/commands/extensions/releases/list/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/releases/list/index.ts)_

## `workforce extensions releases update`

Update an extension release for the hub assigned to the default profile

```
USAGE
  $ workforce extensions releases update [--json] [--verbose] [--profile <value>] [-F <value> | --deprecated | --draft | -i
    <value> | -l <value> | --latest | -n <value> | -s <value>] [--force]

FLAGS
  -F, --file=<value>           Path to a JSON file (or the raw contents) containing the release data to update, instead
                               of passing the other flags
  -i, --id=<value>             The id of the extension release to update
  -l, --label=<value>          The new label of the release
  -n, --release-notes=<value>  The new release notes for the release
  -s, --source-files=<value>   Path to a JSON file (or the raw JSON) containing an array of {path, content} source files
      --[no-]deprecated        Whether the release is archived. Use --deprecated to archive it
      --[no-]draft             Whether the release is a draft. Use --no-draft to publish it
      --force                  Skip the confirmation prompt
      --[no-]latest            Whether the release is the latest. Use --latest to mark it as latest
      --profile=<value>        Profile to use instead of the default profile
      --verbose                Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Update an extension release for the hub assigned to the default profile

EXAMPLES
  $ workforce extensions releases update --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi --label "1.0.1"

  $ workforce extensions releases update --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi --no-draft

  $ workforce extensions releases update --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi --latest

  $ workforce extensions releases update --id RXh0ZW5zaW9uUmVsZWFzZTozMGZi --deprecated

  $ workforce extensions releases update --file ./release.json
```

_See code: [src/commands/extensions/releases/update/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/releases/update/index.ts)_

## `workforce extensions update`

Update an extension for the hub assigned to the default profile

```
USAGE
  $ workforce extensions update [--json] [--verbose] [--profile <value>] [-F <value> | -d <value> | -c <value> | -i
    <value> | -l <value> | -u <value> | --visibility PRIVATE|PUBLIC|UNLISTED] [--force]

FLAGS
  -F, --file=<value>         Path to a JSON file (or the raw contents) containing the extension data to update, instead
                             of passing the other flags
  -c, --icon=<value>         The new icon URL of the extension
  -d, --description=<value>  The new description of the extension
  -i, --id=<value>           The id of the extension to update
  -l, --label=<value>        The new label of the extension
  -u, --url=<value>          The new URL of the extension
      --force                Skip the confirmation prompt
      --profile=<value>      Profile to use instead of the default profile
      --verbose              Print the full stack trace when an unexpected error occurs
      --visibility=<option>  The new visibility of the extension
                             <options: PRIVATE|PUBLIC|UNLISTED>

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Update an extension for the hub assigned to the default profile

EXAMPLES
  $ workforce extensions update --id RXh0ZW5zaW9uOjMwYzkyMTBm --label "New label"

  $ workforce extensions update --id RXh0ZW5zaW9uOjMwYzkyMTBm --visibility PUBLIC

  $ workforce extensions update --file ./extension.json
```

_See code: [src/commands/extensions/update/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/extensions/update/index.ts)_
