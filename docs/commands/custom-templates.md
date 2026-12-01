`workforce custom-templates`
============================

Manage custom templates (content generation brief templates).

* [`workforce custom-templates create`](#workforce-custom-templates-create)
* [`workforce custom-templates delete`](#workforce-custom-templates-delete)
* [`workforce custom-templates export`](#workforce-custom-templates-export)
* [`workforce custom-templates get`](#workforce-custom-templates-get)
* [`workforce custom-templates import`](#workforce-custom-templates-import)
* [`workforce custom-templates list`](#workforce-custom-templates-list)
* [`workforce custom-templates update`](#workforce-custom-templates-update)

## `workforce custom-templates create`

Create a custom template on the hub assigned to the default profile.

```
USAGE
  $ workforce custom-templates create [--json] [--no-input] [--verbose] [-p <value>] [--category <value> | --file <value>]
    [--default-model-id <value> | ] [--description <value> | ] [-f] [--image-url <value> | ] [--instructions <value> | ]
    [--label <value> | ]

FLAGS
  -f, --force                     Skip the confirmation prompt.
  -p, --profile=<value>           Profile to use instead of the default profile.
      --category=<value>          The category of the template.
      --default-model-id=<value>  The id of the default model to use.
      --description=<value>       The description of the template.
      --file=<value>              Path to a custom template JSON file (as produced by "custom-templates get --json" or
                                  "custom-templates export"), or the raw contents.
      --image-url=<value>         The image URL of the template.
      --instructions=<value>      The instructions for the template.
      --label=<value>             The label of the template.
      --no-input                  Never prompt for input; fail if required input is missing.
      --verbose                   Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Create a custom template on the hub assigned to the default profile.

EXAMPLES
  $ workforce custom-templates create --file ./template.json

  $ workforce custom-templates create --label "My Template" --description "A template" --category "General Purpose" --instructions "Write copy" --default-model-id Q29udGVudEdlbmVyYXRpb25Nb2RlbDoxMjM=
```

_See code: [src/commands/custom-templates/create/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/custom-templates/create/index.ts)_

## `workforce custom-templates delete`

Delete a custom template on the hub assigned to the default profile.

```
USAGE
  $ workforce custom-templates delete [--json] [--no-input] [--verbose] [-p <value>] [-f] [--id <value>]

FLAGS
  -f, --force            Skip the confirmation prompt.
  -p, --profile=<value>  Profile to use instead of the default profile.
      --id=<value>       The id of the custom template to delete.
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Delete a custom template on the hub assigned to the default profile.

EXAMPLES
  $ workforce custom-templates delete --id Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOjUwMzY5Mjc3

  $ workforce custom-templates delete --id Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOjUwMzY5Mjc3 --force
```

_See code: [src/commands/custom-templates/delete/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/custom-templates/delete/index.ts)_

## `workforce custom-templates export`

Export all custom templates on the hub assigned to the default profile. Pass --with-dependencies to also export the AI models each template depends on.

```
USAGE
  $ workforce custom-templates export [--no-input] [--verbose] [-p <value>] [--dependencies-outdir <value>]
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
  Export all custom templates on the hub assigned to the default profile. Pass --with-dependencies to also export the AI
  models each template depends on.

EXAMPLES
  $ workforce custom-templates export > templates.jsonl

  $ workforce custom-templates export --format json > templates.json

  $ workforce custom-templates export --with-dependencies --dependencies-outdir ./deps > templates.jsonl
```

_See code: [src/commands/custom-templates/export/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/custom-templates/export/index.ts)_

## `workforce custom-templates get`

Get a custom template by id on the hub assigned to the default profile.

```
USAGE
  $ workforce custom-templates get [--json] [--no-input] [--verbose] [-p <value>] [--id <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile.
      --id=<value>       The id of the custom template to fetch.
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Get a custom template by id on the hub assigned to the default profile.

EXAMPLES
  $ workforce custom-templates get --id Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOjVhZTc4YjQ1

  $ workforce custom-templates get --id Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOjVhZTc4YjQ1 --json > template.json
```

_See code: [src/commands/custom-templates/get/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/custom-templates/get/index.ts)_

## `workforce custom-templates import`

Import custom templates from a .json or .jsonl file into the hub assigned to the default profile. AI model dependencies are resolved by their global id against the target hub; pass --with-dependencies to also create or update them there from --dependencies-dir.

```
USAGE
  $ workforce custom-templates import [--json] [--no-input] [--verbose] [-p <value>] [--backup] [--backup-dir <value>]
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
  Import custom templates from a .json or .jsonl file into the hub assigned to the default profile. AI model
  dependencies are resolved by their global id against the target hub; pass --with-dependencies to also create or update
  them there from --dependencies-dir.

EXAMPLES
  $ workforce custom-templates import --file ./templates.jsonl --dependencies-dir ./deps

  $ workforce custom-templates import --file ./templates.jsonl --dependencies-dir ./deps --dry-run

  $ workforce custom-templates import --file ./templates.jsonl --with-dependencies --dependencies-dir ./deps --force

  $ workforce custom-templates import --profile target-hub --file ./templates.jsonl --dependencies-dir ./deps
```

_See code: [src/commands/custom-templates/import/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/custom-templates/import/index.ts)_

## `workforce custom-templates list`

List custom templates on the hub assigned to the default profile.

```
USAGE
  $ workforce custom-templates list [--json] [--no-input] [--verbose] [-p <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile.
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List custom templates on the hub assigned to the default profile.

EXAMPLES
  $ workforce custom-templates list

  $ workforce custom-templates list --json
```

_See code: [src/commands/custom-templates/list/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/custom-templates/list/index.ts)_

## `workforce custom-templates update`

Update a custom template on the hub assigned to the default profile.

```
USAGE
  $ workforce custom-templates update [--json] [--no-input] [--verbose] [-p <value>] [--file <value> | --category <value> |
    --default-model-id <value> | --description <value> | --id <value> | --image-url <value> | --instructions <value> |
    --label <value>] [-f]

FLAGS
  -f, --force                     Skip the confirmation prompt.
  -p, --profile=<value>           Profile to use instead of the default profile.
      --category=<value>          The new category of the template.
      --default-model-id=<value>  The new default model id of the template.
      --description=<value>       The new description of the template.
      --file=<value>              Path to a custom template JSON file (as produced by "custom-templates get --json" or
                                  "custom-templates export"), or the raw contents, to update from instead of the other
                                  flags.
      --id=<value>                The id of the custom template to update.
      --image-url=<value>         The new image URL of the template.
      --instructions=<value>      The new instructions for the template.
      --label=<value>             The new label of the template.
      --no-input                  Never prompt for input; fail if required input is missing.
      --verbose                   Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Update a custom template on the hub assigned to the default profile.

EXAMPLES
  $ workforce custom-templates update --id Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOjVhZTc4YjQ1 --label "New label"

  $ workforce custom-templates update --file ./template.json
```

_See code: [src/commands/custom-templates/update/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/custom-templates/update/index.ts)_
