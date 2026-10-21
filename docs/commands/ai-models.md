`workforce ai-models`
=====================

Manage AI models available to content generation

* [`workforce ai-models disable`](#workforce-ai-models-disable)
* [`workforce ai-models enable`](#workforce-ai-models-enable)
* [`workforce ai-models export`](#workforce-ai-models-export)
* [`workforce ai-models import`](#workforce-ai-models-import)
* [`workforce ai-models list`](#workforce-ai-models-list)

## `workforce ai-models disable`

Disable an AI model on the hub assigned to the default profile

```
USAGE
  $ workforce ai-models disable [--json] [--verbose] [--profile <value>] [--force] [-i <value>]

FLAGS
  -i, --id=<value>       The id of the AI model to disable
      --force            Skip the confirmation prompt
      --profile=<value>  Profile to use instead of the default profile
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Disable an AI model on the hub assigned to the default profile

EXAMPLES
  $ workforce ai-models disable --id Q29udGVudEdlbmVyYXRpb25Nb2RlbDoxMjM=

  $ workforce ai-models disable --id Q29udGVudEdlbmVyYXRpb25Nb2RlbDoxMjM= --force
```

_See code: [src/commands/ai-models/disable/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/ai-models/disable/index.ts)_

## `workforce ai-models enable`

Enable an AI model on the hub assigned to the default profile

```
USAGE
  $ workforce ai-models enable [--json] [--verbose] [--profile <value>] [--force] [-i <value>]

FLAGS
  -i, --id=<value>       The id of the AI model to enable
      --force            Skip the confirmation prompt
      --profile=<value>  Profile to use instead of the default profile
      --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Enable an AI model on the hub assigned to the default profile

EXAMPLES
  $ workforce ai-models enable --id Q29udGVudEdlbmVyYXRpb25Nb2RlbDoxMjM=

  $ workforce ai-models enable --id Q29udGVudEdlbmVyYXRpb25Nb2RlbDoxMjM= --force
```

_See code: [src/commands/ai-models/enable/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/ai-models/enable/index.ts)_

## `workforce ai-models export`

Export all AI model configurations on the hub assigned to the default profile

```
USAGE
  $ workforce ai-models export [--verbose] [--profile <value>] [--output ndjson|json | --json]

FLAGS
  --output=<option>  [default: ndjson] Output format
                     <options: ndjson|json>
  --profile=<value>  Profile to use instead of the default profile
  --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Export all AI model configurations on the hub assigned to the default profile

EXAMPLES
  $ workforce ai-models export

  $ workforce ai-models export --output json

  $ workforce ai-models export > models.jsonl

  $ workforce ai-models export --output json > models.json
```

_See code: [src/commands/ai-models/export/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/ai-models/export/index.ts)_

## `workforce ai-models import`

Import AI model configurations into the hub assigned to the default profile. Only the enabled state of each model is applied; models are never created or removed. See docs/paradigms/import-export.md for details.

```
USAGE
  $ workforce ai-models import [--json] [--verbose] [--profile <value>] [--backup] [--backup-dir <value>] [--dry-run]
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
  Import AI model configurations into the hub assigned to the default profile. Only the enabled state of each model is
  applied; models are never created or removed. See docs/paradigms/import-export.md for details.

EXAMPLES
  $ workforce ai-models import --file ./models.jsonl

  $ workforce ai-models import --file ./models.json

  $ workforce ai-models import --file ./models.jsonl --dry-run

  $ workforce ai-models import --file ./models.jsonl --force

  $ workforce ai-models import --file ./models.jsonl --log-file ./import.log 2> import.log
```

_See code: [src/commands/ai-models/import/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/ai-models/import/index.ts)_

## `workforce ai-models list`

List AI models available to the hub assigned to the default profile

```
USAGE
  $ workforce ai-models list [--json] [--verbose] [--profile <value>]

FLAGS
  --profile=<value>  Profile to use instead of the default profile
  --verbose          Print the full stack trace when an unexpected error occurs

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List AI models available to the hub assigned to the default profile

EXAMPLES
  $ workforce ai-models list

  $ workforce ai-models list --json
```

_See code: [src/commands/ai-models/list/index.ts](https://github.com/amplience/workforce-cli/blob/v0.0.1-internal-uat0/src/commands/ai-models/list/index.ts)_
