`workforce brands`
==================

⚠️ Brands commands are deprecated and will be removed in a future release.

* [`workforce brands create`](#workforce-brands-create)
* [`workforce brands delete`](#workforce-brands-delete)
* [`workforce brands export`](#workforce-brands-export)
* [`workforce brands import`](#workforce-brands-import)
* [`workforce brands list`](#workforce-brands-list)
* [`workforce brands update`](#workforce-brands-update)

## `workforce brands create`

Create a brand for the hub assigned to the default profile

```
USAGE
  $ workforce brands create [--json] [--no-input] [--verbose] [-p <value>] [--brand-name <value> | --file <value>]
    [-f] [--label <value> | ] [--locale en_US|en_GB|fr_FR|de_DE|es_ES|it_IT|pt_PT | ] [--tone <value> | ]

FLAGS
  -f, --force               Skip the confirmation prompt
  -p, --profile=<value>     Profile to use instead of the default profile
      --brand-name=<value>  The brand name of the brand
      --file=<value>        Path to a brand JSON file (as produced by "brands list --json" or "brands export"), or the
                            raw contents
      --label=<value>       The label of the brand
      --locale=<option>     The locale of the brand
                            <options: en_US|en_GB|fr_FR|de_DE|es_ES|it_IT|pt_PT>
      --no-input            Never prompt for input; fail if required input is missing
      --tone=<value>        The id of the tone of voice to assign
      --verbose             Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Create a brand for the hub assigned to the default profile

EXAMPLES
  $ workforce brands create --file ./brand.json

  $ workforce brands create --label "Acme Voice" --locale en_GB --brand-name "Acme"
```

_See code: [src/commands/brands/create/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/brands/create/index.ts)_

## `workforce brands delete`

Delete a brand for the hub assigned to the default profile

```
USAGE
  $ workforce brands delete [--json] [--no-input] [--verbose] [-p <value>] [-f] [--id <value>]

FLAGS
  -f, --force            Skip the confirmation prompt
  -p, --profile=<value>  Profile to use instead of the default profile
      --id=<value>       The id of the brand to delete
      --no-input         Never prompt for input; fail if required input is missing
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Delete a brand for the hub assigned to the default profile

EXAMPLES
  $ workforce brands delete --id Q29udGVudEdlbmVyYXRpb25CcmFuZFZvaWNlOjE

  $ workforce brands delete --id Q29udGVudEdlbmVyYXRpb25CcmFuZFZvaWNlOjE --force
```

_See code: [src/commands/brands/delete/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/brands/delete/index.ts)_

## `workforce brands export`

Export all brands on the hub assigned to the default profile. Pass --with-dependencies to also export the tones of voice each brand depends on. See docs/paradigms/import-export.md for details.

```
USAGE
  $ workforce brands export [--no-input] [--verbose] [-p <value>] [--dependencies-outdir <value>]
    [--with-dependencies] [--format ndjson|json | --json]

FLAGS
  -p, --profile=<value>              Profile to use instead of the default profile
      --dependencies-outdir=<value>  Directory to write dependencies to (required with --with-dependencies)
      --format=<option>              [default: ndjson] Output format
                                     <options: ndjson|json>
      --no-input                     Never prompt for input; fail if required input is missing
      --verbose                      Print the full stack trace when an unexpected error occurs
      --with-dependencies            Also export the entities each item depends on, into --dependencies-outdir

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Export all brands on the hub assigned to the default profile. Pass --with-dependencies to also export the tones of
  voice each brand depends on. See docs/paradigms/import-export.md for details.

EXAMPLES
  $ workforce brands export > brands.jsonl

  $ workforce brands export --format json > brands.json

  $ workforce brands export --with-dependencies --dependencies-outdir ./deps > brands.jsonl
```

_See code: [src/commands/brands/export/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/brands/export/index.ts)_

## `workforce brands import`

Import brands from a .json or .jsonl file into the hub assigned to the default profile. The tone of voice each brand depends on is resolved by label against the target hub; pass --with-dependencies to also create or update it there from --dependencies-dir. See docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.

```
USAGE
  $ workforce brands import [--json] [--no-input] [--verbose] [-p <value>] [--backup] [--backup-dir <value>]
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
  Import brands from a .json or .jsonl file into the hub assigned to the default profile. The tone of voice each brand
  depends on is resolved by label against the target hub; pass --with-dependencies to also create or update it there
  from --dependencies-dir. See docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.

EXAMPLES
  $ workforce brands import --file ./brands.jsonl --dependencies-dir ./deps

  $ workforce brands import --file ./brands.jsonl --dependencies-dir ./deps --dry-run

  $ workforce brands import --file ./brands.jsonl --with-dependencies --dependencies-dir ./deps --force

  $ workforce brands import --profile target-hub --file ./brands.jsonl --dependencies-dir ./deps
```

_See code: [src/commands/brands/import/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/brands/import/index.ts)_

## `workforce brands list`

List brands on the hub assigned to the default profile

```
USAGE
  $ workforce brands list [--json] [--no-input] [--verbose] [-p <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile
      --no-input         Never prompt for input; fail if required input is missing
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List brands on the hub assigned to the default profile

EXAMPLES
  $ workforce brands list

  $ workforce brands list --json
```

_See code: [src/commands/brands/list/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/brands/list/index.ts)_

## `workforce brands update`

Update a brand for the hub assigned to the default profile

```
USAGE
  $ workforce brands update [--json] [--no-input] [--verbose] [-p <value>] [--file <value> | --brand-name <value> |
    --id <value> | --label <value> | --locale en_US|en_GB|fr_FR|de_DE|es_ES|it_IT|pt_PT | --tone <value>] [-f]

FLAGS
  -f, --force               Skip the confirmation prompt
  -p, --profile=<value>     Profile to use instead of the default profile
      --brand-name=<value>  The new brand name of the brand
      --file=<value>        Path to a brand JSON file (as produced by "brands list --json" or "brands export"), or the
                            raw contents, to update from instead of the other flags
      --id=<value>          The id of the brand to update
      --label=<value>       The new label of the brand
      --locale=<option>     The new locale of the brand
                            <options: en_US|en_GB|fr_FR|de_DE|es_ES|it_IT|pt_PT>
      --no-input            Never prompt for input; fail if required input is missing
      --tone=<value>        The new tone of voice id to assign
      --verbose             Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Update a brand for the hub assigned to the default profile

EXAMPLES
  $ workforce brands update --id Q29udGVudEdlbmVyYXRpb25CcmFuZFZvaWNlOjE --label "New label"

  $ workforce brands update --id Q29udGVudEdlbmVyYXRpb25CcmFuZFZvaWNlOjE --locale en_US

  $ workforce brands update --file ./brand.json
```

_See code: [src/commands/brands/update/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/brands/update/index.ts)_
