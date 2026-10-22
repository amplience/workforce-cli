# `workforce custom-templates`

Manage custom templates (content generation brief templates)

- [`workforce custom-templates create`](#workforce-custom-templates-create)
- [`workforce custom-templates delete`](#workforce-custom-templates-delete)
- [`workforce custom-templates export`](#workforce-custom-templates-export)
- [`workforce custom-templates get`](#workforce-custom-templates-get)
- [`workforce custom-templates import`](#workforce-custom-templates-import)
- [`workforce custom-templates list`](#workforce-custom-templates-list)
- [`workforce custom-templates update`](#workforce-custom-templates-update)

## `workforce custom-templates create`

Create a custom template for the hub assigned to the default profile

```
USAGE
  $ workforce custom-templates create [--json] [--verbose] [--profile <value>] [-c <value> | -F <value>] [-m <value> | ] [-d
    <value> | ] [--force] [--image-url <value> | ] [-n <value> | ] [-l <value> | ]

FLAGS
  -F, --file=<value>              Path to a custom template JSON file (as produced by "custom-templates get --json" or
                                  "custom-templates export"), or the raw contents
  -c, --category=<value>          The category of the template
  -d, --description=<value>       The description of the template
  -l, --label=<value>             The label of the template
  -m, --default-model-id=<value>  The id of the default model to use
  -n, --instructions=<value>      The instructions for the template
      --force                     Skip the confirmation prompt
      --image-url=<value>         The image URL of the template
      --profile=<value>           Profile to use instead of the default profile
      --verbose                   Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Create a custom template for the hub assigned to the default profile

EXAMPLES
  $ workforce custom-templates create --file ./template.json

  $ workforce custom-templates create --label "My Template" --description "A template" --category "General Purpose" --instructions "Write copy" --default-model-id <model-id>
```

_See code: [src/commands/custom-templates/create/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/custom-templates/create/index.ts)_

## `workforce custom-templates delete`

Delete a custom template for the hub assigned to the default profile

```
USAGE
  $ workforce custom-templates delete [--json] [--verbose] [--profile <value>] [--force] [-i <value>]

FLAGS
  -i, --id=<value>       The id of the custom template to delete
      --force            Skip the confirmation prompt
      --profile=<value>  Profile to use instead of the default profile
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Delete a custom template for the hub assigned to the default profile

EXAMPLES
  $ workforce custom-templates delete --id Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOjUwMzY5Mjc3

  $ workforce custom-templates delete --id Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOjUwMzY5Mjc3 --force
```

_See code: [src/commands/custom-templates/delete/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/custom-templates/delete/index.ts)_

## `workforce custom-templates export`

Export all custom templates on the hub assigned to the default profile. Pass --with-dependencies to also export the AI models each template depends on. See docs/paradigms/import-export.md for details.

```
USAGE
  $ workforce custom-templates export [--verbose] [--profile <value>] [--dependencies-outdir <value>] [--with-dependencies]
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
  Export all custom templates on the hub assigned to the default profile. Pass --with-dependencies to also
  export the AI models each template depends on. See docs/paradigms/import-export.md for details.

EXAMPLES
  $ workforce custom-templates export

  $ workforce custom-templates export --output json

  $ workforce custom-templates export > export.jsonl

  $ workforce custom-templates export --with-dependencies --dependencies-outdir ./deps > export.jsonl
```

_See code: [src/commands/custom-templates/export/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/custom-templates/export/index.ts)_

## `workforce custom-templates get`

Get a custom template by id for the hub assigned to the default profile

```
USAGE
  $ workforce custom-templates get [--json] [--verbose] [--profile <value>] [-i <value>]

FLAGS
  -i, --id=<value>       The id of the custom template to fetch
      --profile=<value>  Profile to use instead of the default profile
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Get a custom template by id for the hub assigned to the default profile

EXAMPLES
  $ workforce custom-templates get --id Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOjVhZTc4YjQ1

  $ workforce custom-templates get --id Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOjVhZTc4YjQ1 --json > template.json
```

_See code: [src/commands/custom-templates/get/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/custom-templates/get/index.ts)_

## `workforce custom-templates import`

Import custom templates from a .json or .jsonl file into the hub assigned to the default profile. AI model dependencies are resolved by label against the target hub; pass --with-dependencies to also create or update them from --dependencies-dir. See docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.

```
USAGE
  $ workforce custom-templates import [--json] [--verbose] [--profile <value>] [--backup] [--backup-dir <value>] [--dry-run]
    [-F <value>] [-f] [--log-file <value>] [--secrets-file <value>] [--substitutions-file <value>]
    [--substitutions-output <value>] [--allow-unresolved-dependencies] [--dependencies-dir <value>]
    [--with-dependencies]

FLAGS
  -F, --file=<value>                  Path to a .json or .jsonl file, or the raw file contents, to import
  -f, --force                         Skip the confirmation prompt
      --allow-unresolved-dependencies Import even when some dependency references could not be resolved to the target
                                       hub, leaving them as an unresolved placeholder
      --[no-]backup                   Back up the entities this import would overwrite, and record every applied change,
                                      before importing
      --backup-dir=<value>            Directory to write the backup to, instead of the default
                                      ~/.amplience/workforce/backups location
      --dependencies-dir=<value>      Directory to read dependencies from (required)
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
      --with-dependencies             Also create or update each dependency in the target hub, from --dependencies-dir

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Import custom templates from a .json or .jsonl file into the hub assigned to the default profile. AI model
  dependencies are resolved by label against the target hub; pass --with-dependencies to also create or update them
  from --dependencies-dir. See docs/paradigms/import-export.md and docs/paradigms/substitutions.md for details.

EXAMPLES
  $ workforce custom-templates import --file ./templates.jsonl --dependencies-dir ./deps

  $ workforce custom-templates import --file ./templates.jsonl --dependencies-dir ./deps --dry-run

  $ workforce custom-templates import --file ./templates.jsonl --with-dependencies --dependencies-dir ./deps --force

  $ workforce custom-templates import --profile target-hub --file ./templates.jsonl --dependencies-dir ./deps
```

_See code: [src/commands/custom-templates/import/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/custom-templates/import/index.ts)_

## `workforce custom-templates list`

List custom templates on the hub assigned to the default profile

```
USAGE
  $ workforce custom-templates list [--json] [--verbose] [--profile <value>]

FLAGS
  --profile=<value>  Profile to use instead of the default profile
  --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List custom templates on the hub assigned to the default profile

EXAMPLES
  $ workforce custom-templates list

  $ workforce custom-templates list --json
```

_See code: [src/commands/custom-templates/list/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/custom-templates/list/index.ts)_

## `workforce custom-templates update`

Update a custom template for the hub assigned to the default profile

```
USAGE
  $ workforce custom-templates update [--json] [--verbose] [--profile <value>] [-F <value> | -c <value> | -m <value> | -d
    <value> | -i <value> | --image-url <value> | -n <value> | -l <value>] [--force]

FLAGS
  -F, --file=<value>              Path to a custom template JSON file (as produced by "custom-templates get --json" or
                                  "custom-templates export"), or the raw contents, to update from instead of the other
                                  flags
  -c, --category=<value>          The new category of the template
  -d, --description=<value>       The new description of the template
  -i, --id=<value>                The id of the custom template to update
  -l, --label=<value>             The new label of the template
  -m, --default-model-id=<value>  The new default model id of the template
  -n, --instructions=<value>      The new instructions for the template
      --force                     Skip the confirmation prompt
      --image-url=<value>         The new image URL of the template
      --profile=<value>           Profile to use instead of the default profile
      --verbose                   Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Update a custom template for the hub assigned to the default profile

EXAMPLES
  $ workforce custom-templates update --id Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOjVhZTc4YjQ1 --label "New label"

  $ workforce custom-templates update --file ./template.json
```

_See code: [src/commands/custom-templates/update/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/custom-templates/update/index.ts)_
