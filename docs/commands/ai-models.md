`workforce ai-models`
=====================

Manage AI models available to content generation.

* [`workforce ai-models disable`](#workforce-ai-models-disable)
* [`workforce ai-models enable`](#workforce-ai-models-enable)
* [`workforce ai-models export`](#workforce-ai-models-export)
* [`workforce ai-models import`](#workforce-ai-models-import)
* [`workforce ai-models list`](#workforce-ai-models-list)

## `workforce ai-models disable`

Disable an AI model on the hub assigned to the default profile.

```
USAGE
  $ workforce ai-models disable [--json] [--no-input] [--verbose] [-p <value>] [-f] [--id <value>]

FLAGS
  -f, --force            Skip the confirmation prompt.
  -p, --profile=<value>  Profile to use instead of the default profile.
      --id=<value>       The id of the AI model to disable.
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Disable an AI model on the hub assigned to the default profile.

EXAMPLES
  $ workforce ai-models disable --id Q29udGVudEdlbmVyYXRpb25Nb2RlbDoxMjM=

  $ workforce ai-models disable --id Q29udGVudEdlbmVyYXRpb25Nb2RlbDoxMjM= --force
```

_See code: [src/commands/ai-models/disable/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/ai-models/disable/index.ts)_

## `workforce ai-models enable`

Enable an AI model on the hub assigned to the default profile.

```
USAGE
  $ workforce ai-models enable [--json] [--no-input] [--verbose] [-p <value>] [-f] [--id <value>]

FLAGS
  -f, --force            Skip the confirmation prompt.
  -p, --profile=<value>  Profile to use instead of the default profile.
      --id=<value>       The id of the AI model to enable.
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Enable an AI model on the hub assigned to the default profile.

EXAMPLES
  $ workforce ai-models enable --id Q29udGVudEdlbmVyYXRpb25Nb2RlbDoxMjM=

  $ workforce ai-models enable --id Q29udGVudEdlbmVyYXRpb25Nb2RlbDoxMjM= --force
```

_See code: [src/commands/ai-models/enable/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/ai-models/enable/index.ts)_

## `workforce ai-models export`

Export all AI model configurations on the hub assigned to the default profile.

```
USAGE
  $ workforce ai-models export [--no-input] [--verbose] [-p <value>] [--format ndjson|json | --json]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile.
      --format=<option>  [default: ndjson] Output format.
                         <options: ndjson|json>
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  Export all AI model configurations on the hub assigned to the default profile.

EXAMPLES
  $ workforce ai-models export > models.jsonl

  $ workforce ai-models export --format json > models.json
```

_See code: [src/commands/ai-models/export/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/ai-models/export/index.ts)_

## `workforce ai-models import`

Import AI model configurations into the hub assigned to the default profile. Only the enabled state of each model is applied; models are never created or removed.

```
USAGE
  $ workforce ai-models import [--json] [--no-input] [--verbose] [-p <value>] [--backup] [--backup-dir <value>]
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
  Import AI model configurations into the hub assigned to the default profile. Only the enabled state of each model is
  applied; models are never created or removed.

EXAMPLES
  $ workforce ai-models import --file ./models.jsonl

  $ workforce ai-models import --file ./models.jsonl --dry-run

  $ workforce ai-models import --file ./models.jsonl --force

  $ workforce ai-models import --profile target-hub --file ./models.jsonl
```

_See code: [src/commands/ai-models/import/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/ai-models/import/index.ts)_

## `workforce ai-models list`

List AI models available to the hub assigned to the default profile.

```
USAGE
  $ workforce ai-models list [--json] [--no-input] [--verbose] [-p <value>]

FLAGS
  -p, --profile=<value>  Profile to use instead of the default profile.
      --no-input         Never prompt for input; fail if required input is missing.
      --verbose          Print the full stack trace when an unexpected error occurs.

GLOBAL FLAGS
  --json  Format output as json.

DESCRIPTION
  List AI models available to the hub assigned to the default profile.

EXAMPLES
  $ workforce ai-models list

  $ workforce ai-models list --json
```

_See code: [src/commands/ai-models/list/index.ts](https://github.com/amplience/workforce-cli/blob/main/src/commands/ai-models/list/index.ts)_
